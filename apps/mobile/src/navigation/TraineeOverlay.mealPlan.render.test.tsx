/**
 * MFX-8: opening Meal plan must not set state in a loop. The host's overlay
 * effect runs for every non-meal overlay branch; a parent that passes a fresh
 * `{ screen: "meal_plan" }` object on every render must not make it spin.
 */
import { describe, expect, it, vi } from "vitest";
import { coachingRelationshipSchema } from "@fitbud/contracts";
import { mockAuth, render, screen } from "../test/render";
import { EFFECTIVE_PLAN_LOADING } from "../trainee/TodayTab";

vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => null,
  NativeModulesProxy: {},
  EventEmitter: class {},
}));

const calls = vi.hoisted(() => ({ count: 0 }));
const api = {
  listMealAssignments: async () => {
    calls.count += 1;
    return { items: [], nextCursor: null };
  },
  getMealAssignment: async () => {
    calls.count += 1;
    return null;
  },
};
const auth = mockAuth({ api, me: { id: "a0a69e20-297d-4101-a5e2-ecce9b8491cb", timezone: "Asia/Kolkata" } });
vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});

const { TraineeOverlayHost } = await import("./TraineeOverlay");

const relationship = coachingRelationshipSchema.parse({
  id: "1b65e3ad-84cf-4fe1-a546-0d62656c2c79",
  trainerUserId: "a00ed048-8bac-4010-b641-dd888c8a8730",
  traineeUserId: "a0a69e20-297d-4101-a5e2-ecce9b8491cb",
  status: "active",
  onboardingStatus: "coaching_ready",
  invitationId: null,
  startedAt: "2026-09-01T06:30:00.000Z",
  endedAt: null,
  createdAt: "2026-09-01T06:30:00.000Z",
  updatedAt: "2026-11-01T06:30:00.000Z",
  trainerDisplayName: "Rahul Verma",
});

function host() {
  return (
    <TraineeOverlayHost
      overlay={{ screen: "meal_plan" }}
      relationship={relationship}
      effectivePlan={null}
      planState={EFFECTIVE_PLAN_LOADING}
      onClose={() => undefined}
      onOpen={() => undefined}
      onSignOut={() => undefined}
    />
  );
}

describe("meal plan overlay (MFX-8)", () => {
  it("re-rendering with a new overlay object stays bounded and loads no meal", async () => {
    const { rerender } = render(host());
    for (let i = 0; i < 25; i += 1) rerender(host());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("assigned-plan-header")).toBeTruthy();
    expect(calls.count).toBe(0);
  });
});
