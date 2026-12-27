/**
 * App-wide state for the steps sync: one run at a time, once per app start
 * (and per signed-in trainee) and again each time the app comes to the foreground, with a status the
 * Steps chip and the setup screens (Z9-10) can subscribe to.
 */
import { stepsLocalDateSchema } from "@fitbud/contracts";
import { reportError } from "../reportError";
import { secureGet, secureSet } from "../secureSessionStore";
import { loadHealthStepsProvider } from "./provider";
import {
  runStepsSync,
  type PermissionMemory,
  type StepsDayWriter,
  type StepsSyncResult,
  type StepsSyncTrigger,
} from "./stepsSync";
import type { HealthStepsProvider } from "./types";

export type StepsSyncStatus =
  | { kind: "idle" }
  | { kind: "syncing" }
  | StepsSyncResult;

export type StepsSyncSnapshot = {
  status: StepsSyncStatus;
  /** When the last successful sync read the totals; changes after each save, so the chip can refetch. */
  syncedAt: string | null;
};

export type StepsSyncRequest = {
  /** The signed-in trainee: whose last synced date the run reads and moves. */
  userId: string;
  api: StepsDayWriter;
  timeZone: string;
  trigger: StepsSyncTrigger;
};

/** Which runs may show the permission prompt; a higher one is not answered by a lower one. */
const PROMPT_RANK: Record<StepsSyncTrigger, number> = { quiet: 0, auto: 1, user: 2 };

/**
 * Survives app restarts: set once the store returned steps, cleared on a
 * definite denial or when the store returns nothing at all (D-MFX1-8).
 */
export type ConnectedMemory = {
  isConnected(): Promise<boolean>;
  setConnected(connected: boolean): Promise<void>;
};

/**
 * Survives app restarts and sign-out: per user, the local date of the last
 * sync that found steps and saved every day it read (D-MFX1-27).
 */
export type LastSyncedDates = {
  get(userId: string): Promise<string | null>;
  set(userId: string, localDate: string): Promise<void>;
};

export type StepsSyncDeps = {
  loadProvider: () => Promise<HealthStepsProvider>;
  memory: PermissionMemory;
  /** Defaults to a flag that lasts only this process. */
  connected?: ConnectedMemory;
  /** Defaults to dates that last only this process. */
  lastSynced?: LastSyncedDates;
  now: () => Date;
};

const ASKED_KEY = "fitbud.steps.permissionAsked";
const CONNECTED_KEY = "fitbud.steps.connected";
const lastSyncedKey = (userId: string) => `fitbud.steps.lastSynced.${userId}`;

/** Keychain / keystore flag that Steps was connected on this install. */
export const secureConnectedMemory: ConnectedMemory = {
  async isConnected() {
    try {
      return (await secureGet(CONNECTED_KEY)) === "1";
    } catch {
      return false;
    }
  },
  async setConnected(connected) {
    try {
      await secureSet(CONNECTED_KEY, connected ? "1" : "0");
    } catch (err) {
      reportError("steps.connected.save", err);
    }
  },
};

/** Keychain / keystore date per user; an unreadable one means the full history is read. */
export const secureLastSyncedDates: LastSyncedDates = {
  async get(userId) {
    try {
      const stored = stepsLocalDateSchema.safeParse(await secureGet(lastSyncedKey(userId)));
      return stored.success ? stored.data : null;
    } catch {
      return null;
    }
  },
  async set(userId, localDate) {
    try {
      await secureSet(lastSyncedKey(userId), localDate);
    } catch (err) {
      reportError("steps.lastSynced.save", err);
    }
  },
};

/** Keychain / keystore flag; native only (the web provider never asks). */
export const securePermissionMemory: PermissionMemory = {
  async wasAsked() {
    try {
      return (await secureGet(ASKED_KEY)) === "1";
    } catch {
      // An unreadable flag counts as "asked": never prompt twice by accident.
      return true;
    }
  },
  async markAsked() {
    await secureSet(ASKED_KEY, "1");
  },
};

export function createStepsSyncController(deps: StepsSyncDeps) {
  let snapshot: StepsSyncSnapshot = { status: { kind: "idle" }, syncedAt: null };
  const listeners = new Set<() => void>();
  let inFlight: { run: Promise<StepsSyncResult>; rank: number; userId: string } | null = null;
  const launched = new Set<string>();
  let processConnected = false;
  const connected: ConnectedMemory = deps.connected ?? {
    isConnected: async () => processConnected,
    setConnected: async (value) => {
      processConnected = value;
    },
  };
  const processDates = new Map<string, string>();
  const lastSynced: LastSyncedDates = deps.lastSynced ?? {
    get: async (userId) => processDates.get(userId) ?? null,
    set: async (userId, localDate) => {
      processDates.set(userId, localDate);
    },
  };

  function set(next: StepsSyncSnapshot): void {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  /**
   * Runs a sync; a call while one is running joins it instead of starting
   * another. A run that may ask for access waits for one that may not, then
   * runs, so tapping Connect always gets the prompt. So does a run for another
   * trainee, whose days and last synced date are their own.
   */
  function sync(request: StepsSyncRequest): Promise<StepsSyncResult> {
    const rank = PROMPT_RANK[request.trigger];
    const { userId } = request;
    if (inFlight) {
      return inFlight.userId === userId && inFlight.rank >= rank
        ? inFlight.run
        : inFlight.run.then(() => sync(request));
    }
    set({ ...snapshot, status: { kind: "syncing" } });
    const run = (async () => {
      try {
        let provider: HealthStepsProvider;
        try {
          provider = await deps.loadProvider();
        } catch (err) {
          reportError("steps.sync.load", err);
          const failed: StepsSyncResult = { kind: "error", code: "STEPS-NATIVE" };
          set({ status: failed, syncedAt: snapshot.syncedAt });
          return failed;
        }
        const result = await runStepsSync({
          provider,
          api: request.api,
          timeZone: request.timeZone,
          now: deps.now,
          memory: deps.memory,
          lastSynced: {
            get: () => lastSynced.get(userId),
            set: (localDate) => lastSynced.set(userId, localDate),
          },
          trigger: request.trigger,
          onStepsRead: () => connected.setConnected(true),
        });
        // HealthKit hides a denial: a read without one step is what it looks like.
        if (result.kind === "synced") await connected.setConnected(true);
        else if (result.kind === "denied" || result.kind === "no_data") {
          await connected.setConnected(false);
        }
        set({
          status: result,
          syncedAt: result.kind === "synced" ? result.syncedAt : snapshot.syncedAt,
        });
        return result;
      } finally {
        inFlight = null;
      }
    })();
    inFlight = { run, rank, userId };
    return run;
  }

  return {
    sync,
    /**
     * The app-start sync: runs once per launch for each signed-in trainee, and
     * once more if asking for access becomes allowed after a quiet run.
     */
    syncOnLaunch(request: StepsSyncRequest): Promise<StepsSyncResult> | null {
      const key = `${request.userId}:${request.trigger}`;
      if (launched.has(key)) return null;
      launched.add(key);
      return sync(request);
    },
    getSnapshot: (): StepsSyncSnapshot => snapshot,
    /** True when the store returned steps on an earlier launch (or this one) and nothing denied since. */
    isConnected: (): Promise<boolean> => connected.isConnected(),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type StepsSyncController = ReturnType<typeof createStepsSyncController>;

/** True when an AppState change brings the app to the foreground. */
export function cameToForeground(previous: string | null | undefined, next: string): boolean {
  return next === "active" && previous !== "active";
}

/** The app's one controller. */
export const stepsSyncController = createStepsSyncController({
  loadProvider: loadHealthStepsProvider,
  memory: securePermissionMemory,
  connected: secureConnectedMemory,
  lastSynced: secureLastSyncedDates,
  now: () => new Date(),
});
