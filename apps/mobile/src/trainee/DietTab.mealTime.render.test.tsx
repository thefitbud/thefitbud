import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDayViews } from "./dataCache";
import {
  coachingRelationshipSchema,
  mealAssignmentSchema,
  type MealAssignment,
} from "@fitbud/contracts";
import { mockAuth, render, screen, waitFor } from "../test/render";
import { localDateInTimezone } from "../lib/dates";
import { createMemorySyncStore, createSyncEngine } from "../sync/engine";

vi.mock("../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => null,
  NativeModulesProxy: {},
  EventEmitter: class {},
}));

const TZ = "Asia/Kolkata";
const DATE = localDateInTimezone(TZ);
const REL = "1b65e3ad-84cf-4fe1-a546-0d62656c2c79";
const USER = "a0a69e20-297d-4101-a5e2-ecce9b8491cb";

function localMidnightUtc(localDate: string, plusMinutes = 0): string {
  const ms = Date.parse(`${localDate}T00:00:00.000Z`) - (5 * 60 + 30) * 60_000;
  return new Date(ms + plusMinutes * 60_000).toISOString();
}

function meal(
  id: string,
  name: string,
  status: "confirmed" | "pending",
  hhmm: string,
  localDate: string = DATE,
): MealAssignment {
  return mealAssignmentSchema.parse({
    id,
    coachingRelationshipId: REL,
    planId: "3c1e4f2a-5b6d-4e7f-8a9b-0c1d2e3f4a5b",
    planVersionId: "4d2f5a3b-6c7e-4f80-9bac-1d2e3f4a5b6c",
    mealPrescriptionId: "5e306b4c-7d8f-4091-8cbd-2e3f4a5b6c7d",
    mealName: name,
    localDate,
    // The window opens at local midnight (Asia/Kolkata), the same for every meal.
    windowStartsAt: localMidnightUtc(localDate),
    windowEndsAt: localMidnightUtc(localDate, 6 * 60),
    photoRequired: false,
    status,
    scheduleStatus: "scheduled",
    prescription: {
      id: "5e306b4c-7d8f-4091-8cbd-2e3f4a5b6c7d",
      order: 1,
      name,
      localTime: hhmm,
      scheduleHint: null,
      instructions: null,
      photoRequired: false,
      items: [],
    },
    compliance: null,
    createdAt: `${localDate}T00:00:00.000Z`,
    updatedAt: `${localDate}T00:00:00.000Z`,
  });
}

const times = [
  ["Breakfast", "08:00", "8:00 am"],
  ["Lunch", "13:30", "1:30 pm"],
  ["Snack", "17:00", "5:00 pm"],
  ["Dinner", "20:30", "8:30 pm"],
] as const;
const ids = [
  "a1111111-1111-4111-8111-111111111111",
  "b2222222-2222-4222-8222-222222222222",
  "c3333333-3333-4333-8333-333333333333",
  "d4444444-4444-4444-8444-444444444444",
];
const tomorrow = (() => {
  const d = new Date(`${DATE}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
})();
const items = [
  ...times.map(([name, hhmm], i) => meal(ids[i]!, name, "pending", hhmm)),
  ...times.map(([name, hhmm], i) =>
    meal(`f${i}555555-1111-4111-8111-111111111111`, name, "pending", hhmm, tomorrow),
  ),
];
const api = new Proxy(
  {},
  {
    get(_t, key: string) {
      if (key === "then") return undefined;
      if (key === "listMealAssignments") {
        return async () => {
          return { items, nextCursor: null };
        };
      }
      if (key === "getMeDay") return async () => null;
      if (key === "getMeWeek") return async () => null;
      return async () => ({ items: [], nextCursor: null });
    },
  },
);
const auth = mockAuth({ api, me: { id: USER, email: "aarav.ontrack@demo.fitbud.test", timezone: TZ } });

vi.mock("../auth/AuthProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../auth/AuthProvider");
  return { ...actual, useAuth: () => auth };
});
const syncEngine = createSyncEngine(createMemorySyncStore(), {
  pushSync: async () => {
    throw new Error("offline");
  },
  pullSync: async () => {
    throw new Error("offline");
  },
});
vi.mock("../sync/SyncProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../sync/SyncProvider");
  return { ...actual, useSyncEngine: () => syncEngine };
});
vi.mock("../providers/ConfigProvider", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("../providers/ConfigProvider");
  return { ...actual, useConfig: () => ({ config: null, loading: false, refresh: async () => undefined }) };
});

const { DietTab } = await import("./DietTab");

const relationship = coachingRelationshipSchema.parse({
  id: REL,
  trainerUserId: "a00ed048-8bac-4010-b641-dd888c8a8730",
  traineeUserId: USER,
  status: "active",
  onboardingStatus: "coaching_ready",
  invitationId: null,
  startedAt: "2026-09-01T06:30:00.000Z",
  endedAt: null,
  createdAt: "2026-09-01T06:30:00.000Z",
  updatedAt: "2026-11-01T06:30:00.000Z",
  trainerDisplayName: "Rahul Verma",
});

describe("Diet meal cards show the planned time (MFX-2-1a, D-MFX2-1)", () => {
  function renderDay(date: string) {
    return render(
      <DietTab
        relationship={relationship}
        selectedDate={date}
        onSelectDate={() => undefined}
        onOpenOverlay={() => undefined}
      />,
    );
  }

  it("today: four meals with a shared midnight window show four distinct planned times", async () => {
    renderDay(DATE);
    await waitFor(() => expect(screen.getAllByText(/8:00 am/).length).toBeGreaterThan(0));
    for (const [, , label] of times) {
      expect(screen.getAllByText(new RegExp(label)).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText(/12:00 am/)).toBeNull();
  });

  it("a future day's planned rows show the planned times too", async () => {
    renderDay(tomorrow);
    await waitFor(() => expect(screen.getAllByText(/8:00 am/).length).toBeGreaterThan(0));
    for (const [, , label] of times) {
      expect(screen.getAllByText(new RegExp(label)).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText(/12:00 am/)).toBeNull();
  });
});

beforeEach(() => {
  clearDayViews();
});
