import { afterEach, describe, expect, it } from "vitest";
import { setErrorReporter } from "../reportError";
import { cameToForeground, createStepsSyncController } from "./syncController";
import { loadHealthStepsProvider } from "./provider";
import { createStepsServer, fakeProvider, memoryFlag } from "./testSupport";

const NOW = new Date("2026-11-11T08:00:00.000Z");

function controllerWith(script: Parameters<typeof fakeProvider>[0]) {
  const fake = fakeProvider(script);
  const server = createStepsServer();
  let loads = 0;
  const controller = createStepsSyncController({
    loadProvider: async () => {
      loads += 1;
      return fake.provider;
    },
    memory: memoryFlag(),
    now: () => NOW,
  });
  return { controller, fake, server, loads: () => loads };
}

afterEach(() => {
  setErrorReporter(null);
});

describe("steps sync controller", () => {
  it("a provider that fails to load is reported as STEPS-NATIVE, and the next sync loads again", async () => {
    const reports: string[] = [];
    setErrorReporter((where) => reports.push(where));
    const fake = fakeProvider({ permission: () => "granted", totals: { "2026-11-11": 700 } });
    const server = createStepsServer();
    let loads = 0;
    const controller = createStepsSyncController({
      loadProvider: async () => {
        loads += 1;
        if (loads === 1) throw new Error("native module failed to load");
        return fake.provider;
      },
      memory: memoryFlag(),
      now: () => NOW,
    });

    expect(await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" })).toEqual({
      kind: "error",
      code: "STEPS-NATIVE",
    });
    expect(controller.getSnapshot()).toEqual({ status: { kind: "error", code: "STEPS-NATIVE" }, syncedAt: null });
    expect(reports).toEqual(["steps.sync.load"]);

    expect(await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" })).toMatchObject({ kind: "synced" });
    expect(loads).toBe(2);
  });

  it("keeps the connected flag: set by a synced result, cleared by a denied one", async () => {
    let stored = false;
    let permission: "granted" | "denied" = "granted";
    const fake = fakeProvider({ source: "apple_health", permission: () => permission, totals: { "2026-11-11": 700 } });
    const server = createStepsServer();
    const controller = createStepsSyncController({
      loadProvider: async () => fake.provider,
      memory: memoryFlag(),
      connected: {
        isConnected: async () => stored,
        setConnected: async (v) => {
          stored = v;
        },
      },
      now: () => NOW,
    });
    expect(await controller.isConnected()).toBe(false);
    await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    expect(stored).toBe(true);
    expect(await controller.isConnected()).toBe(true);
    permission = "denied";
    await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    expect(stored).toBe(false);
    expect(await controller.isConnected()).toBe(false);
  });

  it("steps read but not uploaded still count as connected; a read with none clears it", async () => {
    let stored = false;
    let totals: Record<string, number> = { "2026-11-11": 700 };
    const fake = fakeProvider({ source: "apple_health", permission: () => "requested" });
    fake.provider.readDailyTotals = async (windows) =>
      windows.map((w) => ({ localDate: w.localDate, steps: totals[w.localDate] ?? null }));
    const server = createStepsServer({ failDates: ["2026-11-11"] });
    const controller = createStepsSyncController({
      loadProvider: async () => fake.provider,
      memory: memoryFlag(),
      connected: {
        isConnected: async () => stored,
        setConnected: async (v) => {
          stored = v;
        },
      },
      now: () => NOW,
    });
    setErrorReporter(() => {});
    const request = { userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" as const };
    expect(await controller.sync(request)).toEqual({ kind: "error", code: "STEPS-SAVE" });
    expect(stored).toBe(true);
    // Access turned off in the Health app: HealthKit just returns nothing.
    totals = {};
    expect(await controller.sync(request)).toEqual({ kind: "no_data" });
    expect(stored).toBe(false);
  });

  it("runs the app-start sync once per launch", async () => {
    const { controller, server, fake } = controllerWith({ permission: () => "granted", totals: { "2026-11-11": 700 } });
    const request = { userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "quiet" as const };
    const first = controller.syncOnLaunch(request);
    expect(first).not.toBeNull();
    await first;
    expect(controller.syncOnLaunch(request)).toBeNull();
    expect(fake.calls.reads).toHaveLength(1);
    // Another trainee signs in on this phone: their steps are sent too.
    await controller.syncOnLaunch({ ...request, userId: "trainee-2" });
    expect(fake.calls.reads).toHaveLength(2);
  });

  it("tapping Connect during a quiet run still gets the prompt", async () => {
    const { controller, server, fake } = controllerWith({
      source: "apple_health",
      permission: () => "not_requested",
      afterPrompt: "requested",
      totals: { "2026-11-11": 700 },
    });
    const request = { userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata" };
    const quiet = controller.sync({ ...request, trigger: "quiet" });
    const tapped = controller.sync({ ...request, trigger: "user" });
    expect(await quiet).toEqual({ kind: "not_requested" });
    expect(fake.calls.prompts).toBe(0);
    expect(await tapped).toMatchObject({ kind: "synced" });
    expect(fake.calls.prompts).toBe(1);
  });

  it("joins a running sync instead of starting a second one", async () => {
    const { controller, server, fake } = controllerWith({ permission: () => "granted", totals: { "2026-11-11": 700 } });
    const a = controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    const b = controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    expect(b).toBe(a);
    await a;
    expect(fake.calls.reads).toHaveLength(1);
    await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    expect(fake.calls.reads).toHaveLength(2);
  });

  it("two trainees on one phone don't share a date, and one never joins the other's run", async () => {
    const { controller, server, fake } = controllerWith({ permission: () => "granted", totals: { "2026-11-11": 700 } });
    const request = { api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" as const };
    const first = controller.sync({ ...request, userId: "trainee-1" });
    const second = controller.sync({ ...request, userId: "trainee-2" });
    await Promise.all([first, second]);
    await controller.sync({ ...request, userId: "trainee-1" });
    await controller.sync({ ...request, userId: "trainee-2" });
    expect(fake.calls.reads.map((windows) => windows.length)).toEqual([30, 30, 7, 7]);
  });

  it("publishes syncing, then the result, and keeps the last syncedAt after a later failure", async () => {
    const { controller, server, fake } = controllerWith({ permission: () => "granted", totals: { "2026-11-11": 700 } });
    const seen: string[] = [];
    const unsubscribe = controller.subscribe(() => seen.push(controller.getSnapshot().status.kind));
    expect(controller.getSnapshot()).toEqual({ status: { kind: "idle" }, syncedAt: null });

    await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    expect(controller.getSnapshot()).toEqual({
      status: { kind: "synced", syncedAt: NOW.toISOString(), savedDays: 1 },
      syncedAt: NOW.toISOString(),
    });

    fake.provider.availability = async () => "unavailable";
    await controller.sync({ userId: "trainee-1", api: server.api, timeZone: "Asia/Kolkata", trigger: "auto" });
    expect(controller.getSnapshot()).toEqual({ status: { kind: "unavailable" }, syncedAt: NOW.toISOString() });
    expect(seen).toEqual(["syncing", "synced", "syncing", "unavailable"]);
    unsubscribe();
  });

  it("only a change into the active state counts as coming to the foreground", () => {
    expect(cameToForeground("background", "active")).toBe(true);
    expect(cameToForeground("inactive", "active")).toBe(true);
    expect(cameToForeground("active", "active")).toBe(false);
    expect(cameToForeground("active", "background")).toBe(false);
  });

  it("web and tests get the unavailable provider, which never prompts or reads", async () => {
    const provider = await loadHealthStepsProvider();
    expect(await provider.availability()).toBe("unavailable");
  });
});
