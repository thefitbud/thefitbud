import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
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
const MEAL_ID = "b2222222-2222-4222-8222-222222222222";
const ENTRY_ID = "e5555555-5555-4555-8555-555555555555";

type Opts = {
  outcome?: "confirmed" | "modified";
  deviationKind?: "restaurant" | null;
  kcal?: number;
  editableUntil?: string | null;
  canRemove?: boolean;
  lastEditedByRole?: "trainee" | "coach" | null;
  id?: string;
  entryId?: string;
  name?: string;
  loggedAgoMs?: number;
};

function meal(opts: Opts = {}): MealAssignment {
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const outcome = opts.outcome ?? "confirmed";
  const mealId = opts.id ?? MEAL_ID;
  const entryId = opts.entryId ?? ENTRY_ID;
  const name = opts.name ?? "Lunch";
  const loggedAgo = opts.loggedAgoMs ?? 60_000;
  return mealAssignmentSchema.parse({
    id: mealId,
    coachingRelationshipId: REL,
    planId: "3c1e4f2a-5b6d-4e7f-8a9b-0c1d2e3f4a5b",
    planVersionId: "4d2f5a3b-6c7e-4f80-9bac-1d2e3f4a5b6c",
    mealPrescriptionId: "5e306b4c-7d8f-4091-8cbd-2e3f4a5b6c7d",
    mealName: name,
    localDate: DATE,
    windowStartsAt: iso(now - 30 * 60_000),
    windowEndsAt: iso(now + 30 * 60_000),
    photoRequired: false,
    status: outcome,
    scheduleStatus: "scheduled",
    prescription: {
      id: "5e306b4c-7d8f-4091-8cbd-2e3f4a5b6c7d",
      order: 1,
      name,
      localTime: "13:00",
      scheduleHint: null,
      instructions: null,
      photoRequired: false,
      items: [],
    },
    compliance: {
      id: entryId,
      assignmentId: mealId,
      coachingRelationshipId: REL,
      planVersionId: "4d2f5a3b-6c7e-4f80-9bac-1d2e3f4a5b6c",
      traineeUserId: USER,
      outcome,
      recordVersion: 3,
      loggedAt: iso(now - loggedAgo),
      deviationKind: opts.deviationKind ?? null,
      notes: null,
      photoRequired: false,
      photoIntent: null,
      mediaAssetId: null,
      ...(outcome === "modified"
        ? {
            loggedTotals: {
              energyKcal: opts.kcal ?? 1120,
              proteinG: null,
              carbsG: null,
              fatG: null,
            },
          }
        : {}),
      lastEditedByRole: opts.lastEditedByRole ?? null,
      editableUntil:
        // Just logged: 24 h less a second. 23 h is still today between midnight and 1 am.
        opts.editableUntil === undefined ? iso(now + 24 * 3_600_000 - 1_000) : opts.editableUntil,
      canRemove: opts.canRemove ?? true,
      createdAt: iso(now - 60_000),
      updatedAt: iso(now - 60_000),
    },
    createdAt: `${DATE}T00:00:00.000Z`,
    updatedAt: `${DATE}T00:00:00.000Z`,
  });
}

const server = vi.hoisted(() => ({ items: [] as MealAssignment[] }));
const overlayCalls = vi.hoisted(() => ({ opened: [] as unknown[] }));

const api = new Proxy(
  {},
  {
    get(_t, key: string) {
      if (key === "then") return undefined;
      if (key === "listMealAssignments")
        return async () => ({ items: server.items, nextCursor: null });
      if (key === "getMeDay") return async () => null;
      if (key === "getMeWeek") return async () => null;
      return async () => ({ items: [], nextCursor: null });
    },
  },
);
const auth = mockAuth({
  api,
  me: { id: USER, userId: USER, email: "aarav.ontrack@demo.fitbud.test", timezone: TZ },
});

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
const { Platform } = await import("react-native");
const { resetMealPhotoJobsForTests } = await import("./food/mealPhotoJobs");
const { resetMealSavedNotice } = await import("./food/mealSavedNotice");
const { resetDeviceStorageForTests } = await import("../sync/storage");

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

function dietEl(active = true) {
  return (
    <DietTab
      relationship={relationship}
      selectedDate={DATE}
      onSelectDate={() => undefined}
      onOpenOverlay={(overlay) => {
        overlayCalls.opened.push(overlay);
      }}
      active={active}
    />
  );
}

function renderDiet() {
  return render(dietEl());
}

async function outbox() {
  return syncEngine.store.listOutbox();
}

/** D-DPF-1: logged cards start closed; open one the way a trainee does. */
async function openCard(name: string) {
  const toggle = await screen.findByRole("button", { name: `${name}, logged` });
  if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
}

async function openSheet(name: string) {
  await openCard(name);
  fireEvent.click(await screen.findByRole("button", { name: `See what you logged for ${name}` }));
}

function goOffline(offline: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: !offline });
  act(() => {
    window.dispatchEvent(new Event(offline ? "offline" : "online"));
  });
}

beforeEach(async () => {
  clearDayViews();
  resetMealPhotoJobsForTests();
  resetMealSavedNotice();
  resetDeviceStorageForTests();
  window.localStorage.clear();
  await syncEngine.store.clear();
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  overlayCalls.opened = [];
});

describe("DietTab edit a logged meal for 24 hours (Z14-13b, D-W14-22)", () => {
  it("shows Add photo, Edit and the server's window on an open logged card (TR-07m4, D-DPF-1)", async () => {
    server.items = [meal()];
    renderDiet();
    await openCard("Lunch");
    expect(await screen.findByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add photo" })).toBeTruthy();
    expect(screen.getByText(/^Editable until tomorrow, /)).toBeTruthy();
  });

  it("offers nothing when the server sends no window (locked, coach-logged or coach-edited)", async () => {
    server.items = [meal({ editableUntil: null })];
    renderDiet();
    await waitFor(() => expect(screen.getByText("1 of 1 logged")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add photo" })).toBeNull();
    await openSheet("Lunch");
    expect(await screen.findByTestId("logged-meal-locked")).toBeTruthy();
    // The open card says the same inline (D-DPF-1).
    expect(screen.getByTestId("meal-lock-actions")).toBeTruthy();
    expect(screen.queryByTestId("logged-meal-edit")).toBeNull();
    expect(screen.queryByTestId("logged-meal-remove")).toBeNull();
    fireEvent.click(screen.getByTestId("logged-meal-ask-coach"));
    await waitFor(() =>
      expect(overlayCalls.opened).toEqual([
        expect.objectContaining({ screen: "ask_coach", itemType: "meal_assignment", itemId: MEAL_ID }),
      ]),
    );
  });

  it("Edit goes away on an open screen when the server's window passes", async () => {
    server.items = [meal({ editableUntil: new Date(Date.now() + 1_200).toISOString() })];
    renderDiet();
    await openCard("Lunch");
    expect(await screen.findByRole("button", { name: "Edit" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Edit" })).toBeNull(), {
      timeout: 4000,
    });
  });

  it("the logged sheet hides Remove when the meal can no longer be logged (canRemove false)", async () => {
    server.items = [meal({ canRemove: false })];
    renderDiet();
    await openSheet("Lunch");
    expect(await screen.findByTestId("logged-meal-edit")).toBeTruthy();
    expect(screen.getByTestId("logged-meal-add-photo")).toBeTruthy();
    expect(screen.queryByTestId("logged-meal-remove")).toBeNull();
    expect(screen.getByTestId("logged-meal-editable").textContent).toMatch(
      /^Editable until tomorrow, .* · Rahul sees any change$/,
    );
  });

  it("an as-planned entry opens Change this log; Ate out saves as an edit with the entry's version", async () => {
    server.items = [meal()];
    renderDiet();
    await openCard("Lunch");
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("Change this log")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Changed the portion" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log it myself" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove this log" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ate out" }));
    fireEvent.change(await screen.findByTestId("ate-out-kcal"), { target: { value: "900" } });
    fireEvent.click(screen.getByTestId("ate-out-save"));
    await waitFor(async () => expect((await outbox()).length).toBe(1));
    const [row] = await outbox();
    expect(row?.operation).toBe("meal.edit");
    expect(row?.recordId).toBe(ENTRY_ID);
    const payload = JSON.parse(row!.payloadJson) as {
      entryId: string;
      body: { outcome: string; deviationKind: string; recordVersion: number };
    };
    expect(payload.entryId).toBe(ENTRY_ID);
    expect(payload.body).toMatchObject({ outcome: "modified", deviationKind: "restaurant", recordVersion: 3 });
    // TR-07n6: the toast and the Edited tag, from the outbox, before any server answer.
    expect(await screen.findByText("Lunch updated · Rahul sees the change")).toBeTruthy();
    expect(await screen.findByTestId("meal-edited-tag")).toBeTruthy();
    expect(screen.getAllByText(/900 kcal/).length).toBeGreaterThan(0);
  });

  it("hides Add photo while an edit of the entry is queued (the attach would bump its version)", async () => {
    server.items = [meal()];
    renderDiet();
    await openCard("Lunch");
    expect(await screen.findByRole("button", { name: "Add photo" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Ate out" }));
    fireEvent.change(await screen.findByTestId("ate-out-kcal"), { target: { value: "900" } });
    fireEvent.click(screen.getByTestId("ate-out-save"));
    await waitFor(async () => expect((await outbox()).length).toBe(1));
    await screen.findByText("Lunch updated · Rahul sees the change");
    expect(screen.queryByRole("button", { name: "Add photo" })).toBeNull();
    await openSheet("Lunch");
    await screen.findByTestId("logged-meal-editable");
    expect(screen.queryByTestId("logged-meal-add-photo")).toBeNull();
  });

  it("an ate-out entry opens Edit ate out prefilled, with Was N kcal and Remove this log (TR-07n5)", async () => {
    server.items = [meal({ outcome: "modified", deviationKind: "restaurant", kcal: 1120 })];
    renderDiet();
    await openCard("Lunch");
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("Edit ate out")).toBeTruthy();
    expect((screen.getByTestId("ate-out-kcal") as HTMLInputElement).value).toBe("1,120");
    expect(screen.getByText("Was 1,120 kcal")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove this log" })).toBeTruthy();
    // Save changes top right and at the bottom (TR-07n4 / TR-07n5).
    expect(screen.getAllByRole("button", { name: "Save changes" })).toHaveLength(2);
  });

  it("two edits queued offline use consecutive versions", async () => {
    server.items = [meal({ outcome: "modified", deviationKind: "restaurant", kcal: 500 })];
    renderDiet();
    for (const kcal of ["600", "700"]) {
      await openCard("Lunch");
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
      fireEvent.change(await screen.findByTestId("ate-out-kcal"), { target: { value: kcal } });
      fireEvent.click(screen.getByTestId("ate-out-save"));
      await screen.findByText("Lunch updated · Rahul sees the change");
      await waitFor(() => expect(screen.queryByTestId("ate-out-kcal")).toBeNull());
    }
    const versions = (await outbox()).map(
      (row) => (JSON.parse(row.payloadJson) as { body: { recordVersion: number } }).body.recordVersion,
    );
    expect(versions).toEqual([3, 4]);
  });

  it("the edit screen says the change saves on the phone while offline (TR-07n8)", async () => {
    server.items = [meal({ outcome: "modified", deviationKind: "restaurant" })];
    renderDiet();
    await openCard("Lunch");
    const edit = await screen.findByRole("button", { name: "Edit" });
    goOffline(true);
    fireEvent.click(edit);
    expect(
      await screen.findAllByText(
        "You’re offline. Your change saves on your phone and sends when you’re back.",
      ),
    ).not.toHaveLength(0);
  });

  it("Remove asks first (TR-07n3), then the meal goes back to not logged", async () => {
    server.items = [meal()];
    renderDiet();
    await openSheet("Lunch");
    fireEvent.click(await screen.findByTestId("logged-meal-remove"));
    expect(await screen.findByText("Remove the lunch log?")).toBeTruthy();
    expect(
      screen.getByText(
        "It goes back to not logged, so you can log it again. Rahul sees that you removed it.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("remove-log-confirm-keep"));
    expect(await outbox()).toHaveLength(0);

    await openSheet("Lunch");
    fireEvent.click(await screen.findByTestId("logged-meal-remove"));
    fireEvent.click(await screen.findByTestId("remove-log-confirm-yes"));
    await waitFor(async () => expect((await outbox()).length).toBe(1));
    const [row] = await outbox();
    expect(row?.operation).toBe("meal.remove");
    expect(JSON.parse(row!.payloadJson)).toMatchObject({ entryId: ENTRY_ID, body: { recordVersion: 3 } });
    await waitFor(() => expect(screen.getByText("0 of 1 logged")).toBeTruthy());
  });

  it("a refused edit reverts to the server's version", async () => {
    server.items = [meal()];
    renderDiet();
    await openCard("Lunch");
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ate out" }));
    fireEvent.change(await screen.findByTestId("ate-out-kcal"), { target: { value: "900" } });
    fireEvent.click(screen.getByTestId("ate-out-save"));
    await screen.findByTestId("meal-edited-tag");
    const [row] = await outbox();
    // The server said the 24 hours had passed: the row is refused, not applied.
    await syncEngine.store.updateOutboxStatus(row!.mutationId, "rejected");
    await waitFor(() => expect(screen.queryByTestId("meal-edited-tag")).toBeNull());
  });

  describe("MFX-5 any editable meal, collapse on return (D-MFX1-9)", () => {
    const EARLIER = "c3333333-3333-4333-8333-333333333333";
    const EARLIER_ENTRY = "f6666666-6666-4666-8666-666666666666";
    function twoMeals() {
      server.items = [
        meal({ id: EARLIER, entryId: EARLIER_ENTRY, name: "Breakfast", loggedAgoMs: 3_600_000 }),
        meal({ name: "Lunch", loggedAgoMs: 60_000 }),
      ];
    }

    it("opening the earlier meal shows Edit and Add photo, and Edit opens the editor", async () => {
      twoMeals();
      renderDiet();
      await openSheet("Breakfast");
      expect(await screen.findByTestId("logged-meal-add-photo")).toBeTruthy();
      fireEvent.click(await screen.findByTestId("logged-meal-edit"));
      expect(await screen.findByText("Change this log")).toBeTruthy();
    });

    it("on iOS, Edit still opens the editor when the sheet never reports onClosed", async () => {
      const original = Platform.OS;
      Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
      try {
        twoMeals();
        renderDiet();
        await openSheet("Breakfast");
        fireEvent.click(await screen.findByTestId("logged-meal-edit"));
        expect(await screen.findByText("Change this log", undefined, { timeout: 3000 })).toBeTruthy();
      } finally {
        Object.defineProperty(Platform, "OS", { configurable: true, value: original });
      }
    });

    it("a logged card opens inline on tap and every logged meal has its own Edit (D-DPF-1)", async () => {
      twoMeals();
      const view = renderDiet();
      await waitFor(() => expect(screen.getByText("2 of 2 logged")).toBeTruthy());
      expect(screen.queryByTestId("meal-edit-actions")).toBeNull();
      await openCard("Breakfast");
      await openCard("Lunch");
      expect(await screen.findAllByRole("button", { name: "Edit" })).toHaveLength(2);
      expect(screen.getByRole("button", { name: "Breakfast, logged" }).getAttribute("aria-expanded")).toBe("true");
      // Open or closed is kept while Diet stays mounted, even when it is not on screen.
      view.rerender(dietEl(false));
      view.rerender(dietEl(true));
      expect(await screen.findAllByRole("button", { name: "Edit" })).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "Breakfast, logged" }));
      await waitFor(() => expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1));
    });
  });
});

const FOUR = [
  ["c1111111-1111-4111-8111-111111111111", "d1111111-1111-4111-8111-111111111111", "Breakfast", 4 * 3_600_000],
  ["c2222222-2222-4222-8222-222222222222", "d2222222-2222-4222-8222-222222222222", "Lunch", 3 * 3_600_000],
  ["c3333333-3333-4333-8333-333333333333", "d3333333-3333-4333-8333-333333333333", "Snack", 2 * 3_600_000],
  ["c4444444-4444-4444-8444-444444444444", "d4444444-4444-4444-8444-444444444444", "Dinner", 60_000],
] as const;

function fourMeals(count: number, override: Record<string, Opts> = {}) {
  server.items = FOUR.slice(0, count).map(([id, entryId, name, loggedAgoMs]) =>
    meal({ id, entryId, name, loggedAgoMs, ...override[name] }),
  );
}

describe("DPF-3 every logged meal stays editable; each card opens and closes (D-DPF-1)", () => {
  // Diagnosis of "earlier meals can't be edited": each candidate cause is a
  // per-entry server state, so it can only hide Edit on that entry. None of
  // them hides Edit on earlier meals because a later one exists.
  it.each([1, 2, 3, 4])("with %i meals logged, every editable meal offers Edit once opened", async (count) => {
    fourMeals(count);
    renderDiet();
    await waitFor(() => expect(screen.getByText(`${count} of ${count} logged`)).toBeTruthy());
    for (const [, , name] of FOUR.slice(0, count)) await openCard(name);
    expect(await screen.findAllByRole("button", { name: "Edit" })).toHaveLength(count);
    expect(screen.getAllByText(/^Editable until /)).toHaveLength(count);
  });

  it("cause 2: a coach-logged earlier entry (no window) is locked on its own card only", async () => {
    fourMeals(3, { Breakfast: { editableUntil: null } });
    renderDiet();
    await waitFor(() => expect(screen.getByText("3 of 3 logged")).toBeTruthy());
    for (const [, , name] of FOUR.slice(0, 3)) await openCard(name);
    expect(await screen.findAllByRole("button", { name: "Edit" })).toHaveLength(2);
    expect(screen.getAllByTestId("meal-lock-actions")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Ask Rahul to fix it" })).toBeTruthy();
  });

  it("a card toggles open and closed, and says so to assistive tech", async () => {
    fourMeals(2);
    renderDiet();
    const toggle = await screen.findByRole("button", { name: "Breakfast, logged" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Edit" })).toBeNull());
  });

  it("the next unlogged meal is open by default, and logging closes it and opens the next", async () => {
    const at = (name: string, order: number, startMin: number, localTime: string, status: "pending" | "confirmed") => {
      const base = meal({ id: FOUR[order]![0], entryId: FOUR[order]![1], name });
      const raw = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      const now = Date.now();
      raw.windowStartsAt = new Date(now + startMin * 60_000).toISOString();
      raw.windowEndsAt = new Date(now + (startMin + 30) * 60_000).toISOString();
      raw.status = status;
      // The next-up rule reads the planned clock time (D-MFX2-2).
      (raw.prescription as { localTime: string }).localTime = localTime;
      if (status === "pending") raw.compliance = null;
      return mealAssignmentSchema.parse(raw);
    };
    server.items = [at("Breakfast", 0, -120, "00:00", "confirmed"), at("Lunch", 1, -10, "00:01", "pending"), at("Dinner", 2, 600, "23:59", "pending")];
    renderDiet();
    const lunch = await screen.findByRole("button", { name: "Lunch, planned" });
    expect(lunch.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Eaten as planned" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Breakfast, logged" }).getAttribute("aria-expanded")).toBe("false");
    // Closing the open card hides its actions.
    fireEvent.click(lunch);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Eaten as planned" })).toBeNull());
  });
});
