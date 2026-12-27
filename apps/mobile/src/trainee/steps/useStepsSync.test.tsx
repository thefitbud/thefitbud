/**
 * The background steps sync as the trainee shell runs it (Z9-9, D-MFX1-22): the real hook,
 * controller, permission rules and `/me/steps/days` contract stand-in, with a
 * scripted phone. The `steps_enabled` flag must never stop a connected phone.
 */
import { AppState } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStepsSyncController } from "../../lib/health/syncController";
import { createStepsServer, fakeProvider, memoryFlag } from "../../lib/health/testSupport";
import { act, mockAuth, render, waitFor } from "../../test/render";

const hoisted = vi.hoisted(() => ({
  controller: null as unknown,
  api: null as unknown,
  userId: "trainee-1",
  role: "trainee",
  flag: false as boolean | null,
}));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () =>
    mockAuth({
      api: hoisted.api,
      me: { userId: hoisted.userId, timezone: "Asia/Kolkata" },
      selectedRole: hoisted.role,
    }),
}));

vi.mock("../../providers/ConfigProvider", () => ({
  useConfig: () => ({
    config: hoisted.flag === null ? null : { flags: { steps_enabled: hoisted.flag } },
  }),
}));

vi.mock("../../lib/health", async () => {
  const actual = await vi.importActual<typeof import("../../lib/health")>("../../lib/health");
  const { useSyncExternalStore } = await import("react");
  return {
    ...actual,
    stepsSyncController: new Proxy({}, { get: (_t, k) => (hoisted.controller as never)[k] }),
    useStepsSyncStatus: () => {
      const c = hoisted.controller as ReturnType<typeof createStepsSyncController>;
      return useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
    },
  };
});

import { useStepsBackgroundSync, useStepsSync } from "./useStepsSync";

/** The shell runs the sync; Today shows its status. */
function Host({ active = true }: { active?: boolean }) {
  useStepsBackgroundSync(active);
  return <>{useStepsSync().status.kind}</>;
}

let now = new Date("2026-12-24T08:00:00.000Z");
const totals: Record<string, number> = {};

function phone(script: Parameters<typeof fakeProvider>[0], asked = false) {
  const fake = fakeProvider({ totals, ...script });
  const server = createStepsServer();
  hoisted.api = server.api;
  hoisted.controller = createStepsSyncController({
    loadProvider: async () => fake.provider,
    memory: memoryFlag(asked),
    now: () => now,
  });
  return { fake, server };
}

beforeEach(() => {
  now = new Date("2026-12-24T08:00:00.000Z");
  for (const day of Object.keys(totals)) delete totals[day];
  totals["2026-12-24"] = 4200;
  hoisted.userId = "trainee-1";
  hoisted.role = "trainee";
  hoisted.flag = false;
});

describe("background steps sync", () => {
  it.each([
    ["Apple Health", "apple_health", "requested"],
    ["Health Connect", "health_connect", "granted"],
  ] as const)("%s: a connected phone sends today's steps on launch with the flag off, without a prompt", async (_name, source, permission) => {
    const { fake, server } = phone({ source, permission: () => permission }, true);
    render(<Host />);
    await waitFor(() => expect(server.days.get("2026-12-24")?.steps).toBe(4200));
    expect(fake.calls.prompts).toBe(0);
  });

  it.each([
    ["Apple Health", "apple_health", "requested"],
    ["Health Connect", "health_connect", "granted"],
  ] as const)("%s: the next day, coming back to the app sends the new day", async (_name, source, permission) => {
    let onChange: (state: string) => void = () => undefined;
    vi.spyOn(AppState, "addEventListener").mockImplementation(((_type: string, listener: typeof onChange) => {
      onChange = listener;
      return { remove: () => undefined };
    }) as never);
    const { fake, server } = phone({ source, permission: () => permission }, true);
    const view = render(<Host />);
    await waitFor(() => expect(view.container.textContent).toBe("synced"));
    expect(server.days.has("2026-12-25")).toBe(false);

    now = new Date("2026-12-25T03:48:00.000Z");
    totals["2026-12-25"] = 1310;
    act(() => {
      onChange("background");
      onChange("active");
    });
    await waitFor(() => expect(server.days.get("2026-12-25")?.steps).toBe(1310));
    // 30 days the first time, then the ordinary seven.
    expect(fake.calls.reads.map((windows) => windows.length)).toEqual([30, 7]);
  });

  it.each([
    ["Apple Health", "apple_health"],
    ["Health Connect", "health_connect"],
  ] as const)("%s: with the flag off, a phone that was never asked is not prompted and sends nothing", async (_name, source) => {
    const { fake, server } = phone({ source, permission: () => "not_requested" });
    const view = render(<Host />);
    await waitFor(() => expect(view.container.textContent).toBe("not_requested"));
    expect(fake.calls.prompts).toBe(0);
    expect(server.requests).toHaveLength(0);
  });

  it("asks once when the flag arrives on, after the first run without it", async () => {
    hoisted.flag = null;
    const { fake, server } = phone({
      source: "apple_health",
      permission: () => "not_requested",
      afterPrompt: "requested",
    });
    const view = render(<Host />);
    await waitFor(() => expect(view.container.textContent).toBe("not_requested"));
    expect(fake.calls.prompts).toBe(0);
    hoisted.flag = true;
    view.rerender(<Host />);
    await waitFor(() => expect(server.days.get("2026-12-24")?.steps).toBe(4200));
    expect(fake.calls.prompts).toBe(1);
  });

  it("another trainee signing in on the same phone gets their own launch sync", async () => {
    const { fake, server } = phone({ source: "apple_health", permission: () => "requested" }, true);
    const view = render(<Host />);
    await waitFor(() => expect(view.container.textContent).toBe("synced"));
    const sent = server.requests.length;
    hoisted.userId = "trainee-2";
    view.rerender(<Host />);
    await waitFor(() => expect(server.requests.length).toBeGreaterThan(sent));
    // Their own history too: the first trainee's sync does not shorten it.
    expect(fake.calls.reads.map((windows) => windows.length)).toEqual([30, 30]);
  });

  it("does nothing once coaching has ended", async () => {
    const { fake } = phone({ source: "apple_health", permission: () => "requested" }, true);
    const view = render(<Host active={false} />);
    await act(async () => undefined);
    expect(view.container.textContent).toBe("idle");
    expect(fake.calls.reads).toHaveLength(0);
  });

  it("does nothing for a trainer", async () => {
    hoisted.role = "trainer";
    const { fake } = phone({ source: "apple_health", permission: () => "requested" }, true);
    const view = render(<Host />);
    await act(async () => undefined);
    expect(view.container.textContent).toBe("idle");
    expect(fake.calls.reads).toHaveLength(0);
  });
});
