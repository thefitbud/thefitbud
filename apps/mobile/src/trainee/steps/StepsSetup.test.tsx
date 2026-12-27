/**
 * Steps setup screens (Z9-10). The health provider is scripted with Z9-9's
 * `fakeProvider`; the sync controller, its permission rules and the
 * `/me/steps/days` contract stand-in are the real ones.
 */
import { cleanup } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Linking } from "react-native";
import { createStepsSyncController, type ConnectedMemory } from "../../lib/health/syncController";
import { createStepsServer, fakeProvider, memoryFlag } from "../../lib/health/testSupport";
import { act, fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";

const NOW = new Date("2026-11-11T08:00:00.000Z");
const hoisted = vi.hoisted(() => ({
  current: null as null | { provider: unknown; controller: unknown },
  api: null as unknown,
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => mockAuth({ api: hoisted.api, me: { userId: "trainee-1", timezone: "Asia/Kolkata" } }),
}));

vi.mock("../../lib/health", async () => {
  const actual = await vi.importActual<typeof import("../../lib/health")>("../../lib/health");
  const { useSyncExternalStore } = await import("react");
  return {
    ...actual,
    loadHealthStepsProvider: async () => hoisted.current!.provider,
    stepsSyncController: new Proxy({}, { get: (_t, k) => (hoisted.current!.controller as never)[k] }),
    useStepsSyncStatus: () => {
      const c = hoisted.current!.controller as ReturnType<typeof createStepsSyncController>;
      return useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
    },
  };
});

import { StepsSetupScreen, devPreview } from "./StepsSetupScreen";
import { noticeForResult } from "./useStepsSetup";

function setup(script: Parameters<typeof fakeProvider>[0], connected?: ConnectedMemory) {
  const fake = fakeProvider(script);
  const server = createStepsServer();
  hoisted.api = server.api;
  hoisted.current = {
    provider: fake.provider,
    controller: createStepsSyncController({
      loadProvider: async () => fake.provider,
      memory: memoryFlag(),
      connected,
      now: () => NOW,
    }),
  };
  return { fake, server };
}

function renderScreen() {
  const onBack = vi.fn();
  render(<StepsSetupScreen coachName="Rahul" onBack={onBack} />);
  return onBack;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("steps setup", () => {
  it("iOS: shows the Apple Health card and Connect asks for permission, then shows Connected", async () => {
    const { fake, server } = setup({
      source: "apple_health",
      permission: () => "not_requested",
      afterPrompt: "requested",
      totals: { "2026-11-11": 4200 },
    });
    renderScreen();
    await screen.findByText("See your steps on Today");
    expect(screen.getByText(/FitBud reads your daily step count from Apple Health/).textContent).toBe(
      "FitBud reads your daily step count from Apple Health and shares the daily total with Rahul.",
    );
    expect(screen.queryByText(/stay on your phone/)).toBeNull();
    expect(screen.getAllByText("Not connected").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(screen.getAllByText("Connected").length).toBeGreaterThan(0));
    expect(fake.calls.prompts).toBe(1);
    expect(server.requests.map((r) => r.localDate)).toContain("2026-11-11");
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  });

  it.each([
    ["iOS", "apple_health", "requested", "Connect"],
    ["Android", "health_connect", "granted", "Open Health Connect"],
  ] as const)("%s: connecting for the first time reads and sends the last 30 days", async (_name, source, afterPrompt, button) => {
    const { fake, server } = setup({
      source,
      permission: () => "not_requested",
      afterPrompt,
      totals: { "2026-10-12": 1, "2026-10-13": 5100, "2026-11-11": 4200 },
    });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(screen.getAllByText("Connected").length).toBeGreaterThan(0));
    expect(fake.calls.reads.map((windows) => windows.length)).toEqual([30]);
    expect(server.requests.map((r) => r.localDate)).toEqual(["2026-11-11", "2026-10-13"]);
    // The date belongs to the signed-in trainee: their background sync carries on from it.
    const c = hoisted.current!.controller as ReturnType<typeof createStepsSyncController>;
    await act(async () => {
      await c.sync({ userId: "trainee-1", api: hoisted.api as never, timeZone: "Asia/Kolkata", trigger: "quiet" });
    });
    expect(fake.calls.reads[1]).toHaveLength(7);
  });

  it("iOS: no steps after the prompt says so with the way to turn them on, never claims Connected or asks to connect again", async () => {
    setup({ source: "apple_health", permission: () => "not_requested", afterPrompt: "requested", totals: {} });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }));
    await screen.findByText(/In the Health app, tap your picture/);
    expect(screen.queryByText("Connected")).toBeNull();
    // iOS shows its prompt once, so another "Connect" would do nothing.
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
    screen.getByRole("button", { name: "Check again" });
  });

  it("Android: a missing Health Connect shows the install screen and opens the Play Store listing", async () => {
    setup({ availability: "not_installed" });
    const open = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
    renderScreen();
    await screen.findByText("Install Health Connect");
    fireEvent.click(screen.getByRole("button", { name: "Install Health Connect from Play Store" }));
    expect(open).toHaveBeenCalledWith("market://details?id=com.google.android.apps.healthdata");
  });

  it("Android: an outdated Health Connect asks for an update", async () => {
    setup({ availability: "needs_update" });
    renderScreen();
    await screen.findByText("Update Health Connect");
  });

  it("Android: Open Health Connect requests steps access and then shows steps connected", async () => {
    const { fake } = setup({ permission: () => "not_requested", afterPrompt: "granted", totals: { "2026-11-11": 900 } });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Open Health Connect" }));
    await waitFor(() => expect(screen.getAllByText("Connected").length).toBeGreaterThan(0));
    expect(fake.calls.prompts).toBe(1);
  });

  it("Android: a denial is shown as fixed text, not as an error", async () => {
    setup({ permission: () => "not_requested", afterPrompt: "denied" });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Open Health Connect" }));
    await screen.findAllByText(/Steps access is off/);
    expect(screen.getAllByText(/Steps access is off/)).toHaveLength(1);
    expect(screen.queryByText("Connected")).toBeNull();
  });

  it("iOS: turns Connected when a sync finishes after the check, without a refresh", async () => {
    setup({ source: "apple_health", permission: () => "requested", totals: { "2026-11-11": 3100 } });
    renderScreen();
    await screen.findByRole("button", { name: "Check again" });
    expect(screen.queryByText("Connected")).toBeNull();
    await act(async () => {
      const c = hoisted.current!.controller as ReturnType<typeof createStepsSyncController>;
      await c.sync({ userId: "trainee-1", api: hoisted.api as never, timeZone: "Asia/Kolkata", trigger: "auto" });
    });
    await waitFor(() => expect(screen.getAllByText("Connected").length).toBeGreaterThan(0));
  });

  it("iOS: stays Connected after a relaunch (fresh controller) once a sync saved steps", async () => {
    let stored = false;
    const connected: ConnectedMemory = {
      isConnected: async () => stored,
      setConnected: async (v) => {
        stored = v;
      },
    };
    const script = { source: "apple_health" as const, permission: (): "requested" => "requested", totals: { "2026-11-11": 3100 } };
    setup(script, connected);
    renderScreen();
    await screen.findByRole("button", { name: "Check again" });
    await act(async () => {
      const c = hoisted.current!.controller as ReturnType<typeof createStepsSyncController>;
      await c.sync({ userId: "trainee-1", api: hoisted.api as never, timeZone: "Asia/Kolkata", trigger: "auto" });
    });
    expect(stored).toBe(true);
    cleanup();
    // Relaunch: new controller, snapshot idle, syncedAt null; only the flag remains.
    setup(script, connected);
    renderScreen();
    await waitFor(() => expect(screen.getAllByText("Connected").length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  });

  it("iOS: opened while the launch sync is still reading, it checks instead of asking to connect", async () => {
    const { fake } = setup({ source: "apple_health", permission: () => "requested", totals: { "2026-11-11": 3100 } });
    const read = fake.provider.readDailyTotals;
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fake.provider.readDailyTotals = async (windows) => {
      await gate;
      return read(windows);
    };
    const c = hoisted.current!.controller as ReturnType<typeof createStepsSyncController>;
    const launch = c.syncOnLaunch({ userId: "trainee-1", api: hoisted.api as never, timeZone: "Asia/Kolkata", trigger: "quiet" });
    renderScreen();
    await act(async () => {
      for (let n = 0; n < 20; n += 1) await Promise.resolve();
    });
    expect(screen.getByLabelText("Checking steps setup")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
    await act(async () => {
      release();
      await launch;
    });
    await waitFor(() => expect(screen.getAllByText("Connected").length).toBeGreaterThan(0));
  });

  it("iOS: a stale flag with not_requested (reinstall) shows Connect, not Connected", async () => {
    const connected: ConnectedMemory = {
      isConnected: async () => true,
      setConnected: async () => {},
    };
    setup({ source: "apple_health", permission: () => "not_requested" }, connected);
    renderScreen();
    await screen.findByRole("button", { name: "Connect" });
    expect(screen.queryByText("Connected")).toBeNull();
  });

  it("iOS: a denied result clears the flag and shows Connect", async () => {
    let stored = true;
    const connected: ConnectedMemory = {
      isConnected: async () => stored,
      setConnected: async (v) => {
        stored = v;
      },
    };
    setup({ source: "apple_health", permission: () => "denied" }, connected);
    renderScreen();
    await screen.findByRole("button", { name: "Connect" });
    expect(screen.queryByText("Connected")).toBeNull();
    const c = hoisted.current!.controller as ReturnType<typeof createStepsSyncController>;
    await act(async () => {
      await c.sync({ userId: "trainee-1", api: hoisted.api as never, timeZone: "Asia/Kolkata", trigger: "auto" });
    });
    expect(stored).toBe(false);
  });

  it("while checking, shows a neutral loading state with no Health Connect copy", () => {
    setup({ source: "apple_health", permission: () => "not_requested" });
    renderScreen();
    expect(screen.getByLabelText("Checking steps setup")).toBeTruthy();
    expect(screen.queryByText(/Health Connect/)).toBeNull();
  });

  it("back goes to More", async () => {
    setup({ permission: () => "not_requested" });
    const onBack = renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Back to More" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows only fixed text for a failed attempt, with the short code", () => {
    expect(noticeForResult({ kind: "error", code: "STEPS-READ" }, "android")).toBe(
      "Something went wrong. Try again.",
    );
    expect(noticeForResult({ kind: "synced", syncedAt: "x", savedDays: 1 }, "ios")).toBeNull();
  });

  it("the dev preview reads only known states", () => {
    expect(devPreview("?stepsSetupPreview=android_install")?.state.kind).toBe("install");
    expect(devPreview("?stepsSetupPreview=nope")).toBeNull();
    expect(devPreview("")).toBeNull();
  });
});
