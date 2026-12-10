/**
 * DPF-2 (D-DPF-2): a tabbed overlay (Meal plan, the unavailable-link screen)
 * stops above the tab bar; pressing any tab closes it and shows that tab, with
 * that tab highlighted. The unavailable-link screen is the same "tabbed" layer
 * as Meal plan, and opens without a plan, so it stands in for both here.
 *
 * Harness (CU6): happy-dom plus react-native-web. It proves text, roles and
 * labels, not layout.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDayViews } from "./dataCache";
import {
  coachingRelationshipSchema,
  type CoachingRelationship,
} from "@fitbud/contracts";

vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => null,
  NativeModulesProxy: {},
  EventEmitter: class {},
}));

type MealListener = (event: {
  kind: "open" | "snooze";
  mealAssignmentId: string | null;
}) => void;
const mealListeners = new Set<MealListener>();
vi.mock("../notifications/nativeActions", () => ({
  subscribeMealNotificationResponses: (listener: MealListener) => {
    mealListeners.add(listener);
    return () => mealListeners.delete(listener);
  },
}));

const relationship: CoachingRelationship = coachingRelationshipSchema.parse({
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

/** This trainee's meals hold no row with the tapped id. */
const listMealAssignments = vi.fn(async () => ({ items: [], nextCursor: null }));

const shellApi = new Proxy(
  {},
  {
    get(_target, key: string) {
      if (key === "listMealAssignments") return listMealAssignments;
      if (key === "getEffectivePlan") return () => new Promise<never>(() => undefined);
      if (key === "getProgressSummary")
        return async () => ({ measurements: [], entries: [], media: [] });
      if (key === "getMeWeek" || key === "getMeDay") return async () => null;
      if (key === "then") return undefined;
      return async () => ({ items: [], nextCursor: null });
    },
  },
);

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../auth/AuthProvider",
  );
  const { mockAuth } = await import("../test/render");
  const auth = mockAuth({
    api: shellApi,
    me: {
      id: "a0a69e20-297d-4101-a5e2-ecce9b8491cb",
      email: "aarav.ontrack@demo.fitbud.test",
      timezone: "Asia/Kolkata",
      permittedRoles: ["trainee"],
    },
  });
  return { ...actual, useAuth: () => auth };
});

vi.mock("../sync/SyncProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../sync/SyncProvider",
  );
  return {
    ...actual,
    useSyncEngine: () => ({
      pullAndApply: async () => undefined,
      store: {
        upsertLocal: async () => undefined,
        listLocal: async () => [],
        listOutbox: async () => [],
        getMeta: async () => ({ cursor: null, lastSyncedAt: null }),
      },
      enqueue: async () => undefined,
    }),
  };
});

vi.mock("../providers/ConfigProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "../providers/ConfigProvider",
  );
  return {
    ...actual,
    useConfig: () => ({ config: null, loading: false, refresh: async () => undefined }),
  };
});

vi.mock("../realtime/useRealtimeHints", () => ({
  useRealtimeHints: () => undefined,
}));

vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));

const { act, fireEvent, render, screen, waitFor } = await import("../test/render");
const { TraineeShell } = await import("./TraineeShell");

const FOREIGN_MEAL_ID = "44444444-4444-4444-8444-444444444444";
const TAB_IDS = ["today", "workout", "diet", "progress", "more"] as const;

beforeEach(() => {
  clearDayViews();
});

describe("the tab bar over a tabbed overlay (DPF-2)", () => {
  for (const id of TAB_IDS) {
    it(`pressing ${id} closes the overlay and shows that tab`, async () => {
      render(<TraineeShell relationship={relationship} />);
      await waitFor(() => expect(mealListeners.size).toBeGreaterThan(0));
      act(() => {
        for (const listener of mealListeners) {
          listener({ kind: "open", mealAssignmentId: FOREIGN_MEAL_ID });
        }
      });
      await waitFor(() => {
        expect(screen.getByTestId("trainee-overlay-deep_link")).toBeTruthy();
      });

      act(() => {
        fireEvent.click(screen.getByTestId(`tab-${id}`));
      });

      await waitFor(() => {
        expect(screen.queryByTestId("trainee-overlay-deep_link")).toBeNull();
      });
      expect(screen.getByTestId(`trainee-pane-${id}`)).toBeTruthy();
      for (const other of TAB_IDS) {
        const selected =
          screen.getByTestId(`tab-${other}`).getAttribute("aria-selected") === "true";
        expect(selected).toBe(other === id);
      }
    });
  }
});
