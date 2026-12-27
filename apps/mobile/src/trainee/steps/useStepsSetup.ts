import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import { useAuth } from "../../auth/AuthProvider";
import {
  loadHealthStepsProvider,
  stepsSyncController,
  useStepsSyncStatus,
  type HealthStepsProvider,
  type StepsSyncResult,
} from "../../lib/health";
import { securePermissionMemory } from "../../lib/health/syncController";
import { reportError } from "../../lib/reportError";

export type StepsSetupPlatform = "ios" | "android" | "other";

export type StepsSetupState =
  | { kind: "checking" }
  /** Web, Expo Go, a build without the native module, or a device with no health store. */
  | { kind: "unavailable" }
  /** Android: Health Connect is missing or needs an update. */
  | { kind: "install"; reason: "not_installed" | "needs_update" }
  /** Available, not connected yet. `denied` is true only when the platform says so (Android). */
  | { kind: "connect"; denied: boolean }
  /**
   * iOS: access was asked for, but Apple Health returned no steps. iOS shows
   * its prompt only once, so asking to connect again would do nothing.
   */
  | { kind: "no_steps" }
  | { kind: "connected" };

export type StepsSetupModel = {
  platform: StepsSetupPlatform;
  state: StepsSetupState;
  busy: boolean;
  /** Short fixed text after a connect attempt that did not finish; null otherwise. */
  notice: string | null;
  install: () => void;
  connect: () => void;
};

export const HEALTH_CONNECT_STORE_URL = "market://details?id=com.google.android.apps.healthdata";
export const HEALTH_CONNECT_WEB_URL =
  "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata";

export function platformOf(provider: HealthStepsProvider | null): StepsSetupPlatform {
  if (!provider) return "other";
  return provider.source === "apple_health" ? "ios" : "android";
}

/** Fixed text for a user-triggered connect that ended without steps. Never repeats API or native error text. */
export function noticeForResult(result: StepsSyncResult, platform: StepsSetupPlatform): string | null {
  switch (result.kind) {
    case "synced":
    case "unavailable":
    case "not_installed":
    case "needs_update":
      return null;
    case "denied":
      // The screen's own denied line is already showing (state.denied).
      return null;
    case "not_requested":
      return "Steps access was not given. Try again when you're ready.";
    case "no_data":
      // iOS: the screen's own "no steps" text is already showing.
      return platform === "ios"
        ? null
        : "No steps yet. They'll show once your phone has counted some.";
    case "ended":
      return "Your coaching has ended, so steps can't be saved.";
    case "error":
      return "Something went wrong. Try again.";
  }
}

/**
 * State of the steps setup screens (Z9-10). All native access goes through
 * `lib/health` (Z9-9); the sync controller does the asking and saving.
 */
export function useStepsSetup(): StepsSetupModel {
  const { api, me } = useAuth();
  const userId = me?.userId;
  const timeZone = me?.timezone ?? "UTC";
  const snapshot = useStepsSyncStatus();
  const [provider, setProvider] = useState<HealthStepsProvider | null>(null);
  const [state, setState] = useState<StepsSetupState>({ kind: "checking" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const loaded = await loadHealthStepsProvider();
      const availability = await loaded.availability();
      let next: StepsSetupState;
      if (availability === "unavailable") {
        next = { kind: "unavailable" };
      } else if (availability !== "available") {
        next = { kind: "install", reason: availability };
      } else {
        const asked = await securePermissionMemory.wasAsked();
        const permission = await loaded.permission(asked);
        const syncedNow = stepsSyncController.getSnapshot().status.kind === "synced";
        // HealthKit hides read denial, so "connected" there means steps arrived,
        // now or on an earlier launch (persisted flag, D-MFX1-8). Asked and
        // no steps is its own state: the prompt will not come up again.
        // Only "requested" counts: after a reinstall the Keychain flag can outlive
        // the grant, and HealthKit then reports "not_requested".
        const wasConnected = permission === "requested" && (await stepsSyncController.isConnected());
        next =
          permission === "granted" || (permission === "requested" && syncedNow) || wasConnected
            ? { kind: "connected" }
            : permission === "requested"
            ? { kind: "no_steps" }
            : { kind: "connect", denied: permission === "denied" };
      }
      if (!mounted.current) return;
      setProvider(loaded);
      setState(next);
    } catch (err) {
      reportError("steps.setup.check", err);
      if (!mounted.current) return;
      setNotice("Something went wrong. Try again.");
      setState({ kind: "unavailable" });
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    // After the Play Store or Health Connect, the app returns to the foreground.
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, [refresh]);

  // A sync that ends while the screen is open may have changed the answer.
  const { status } = snapshot;
  useEffect(() => {
    if (status.kind !== "idle" && status.kind !== "syncing") void refresh();
  }, [refresh, status]);

  const install = useCallback(() => {
    void (async () => {
      try {
        await Linking.openURL(HEALTH_CONNECT_STORE_URL);
      } catch {
        // No market handler: fall back to the store's web page.
        try {
          await Linking.openURL(HEALTH_CONNECT_WEB_URL);
        } catch (err) {
          reportError("steps.setup.install", err);
          if (mounted.current) setNotice("Couldn't open Play Store. Try again.");
        }
      }
    })();
  }, []);

  const connect = useCallback(() => {
    if (busy || !userId) return;
    setBusy(true);
    setNotice(null);
    void (async () => {
      const result = await stepsSyncController.sync({ userId, api, timeZone, trigger: "user" });
      if (!mounted.current) return;
      setNotice(noticeForResult(result, platformOf(provider)));
      setBusy(false);
      await refresh();
    })();
  }, [api, userId, timeZone, busy, provider, refresh]);

  // "No steps" waits for the phone's answer: not while the launch sync reads.
  const platform = platformOf(provider);
  const effective: StepsSetupState =
    state.kind === "no_steps" && !busy && status.kind === "syncing"
      ? { kind: "checking" }
      : state;

  return { platform, state: effective, busy, notice, install, connect };
}
