/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ResponsivenessResponse, WeekReadModel } from "@fitbud/contracts";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";

const REL_ID = "66666666-6666-4666-8666-666666666666";

const api = vi.hoisted(() => ({
  listTrainerNotes: vi.fn(),
  deleteTrainerNote: vi.fn(),
  listMeasurements: vi.fn(),
  getProgressMetrics: vi.fn(),
  getWorkoutAdherence: vi.fn(),
  getMealCompliance: vi.fn(),
  listCheckins: vi.fn(),
  listExceptions: vi.fn(),
}));
const stage1 = vi.hoisted(() => ({
  getWorkspaceWeek: vi.fn(),
  patchTrainerNote: vi.fn(),
  getResponsiveness: vi.fn(),
  getActivityFeed: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../lib/stage1-api", () => ({ stage1Api: stage1 }));
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => ({ me: null }) }));
vi.mock("../components/ExceptionDrawer", () => ({
  ExceptionDrawer: (props: {
    variant?: string;
    relationshipId?: string | null;
    exceptionId?: string | null;
    onClose: () => void;
  }) => (
    <div
      data-testid="drawer-stub"
      data-variant={props.variant}
      data-rid={props.relationshipId}
      data-eid={props.exceptionId}
    >
      <button type="button" onClick={props.onClose}>
        Close stub
      </button>
    </div>
  ),
}));

import { ClientOverviewPage } from "./ClientOverviewPage";
import {
  REVIEW_ORDER_IDS,
  REVIEW_ORDER_ROWS,
} from "../components/side-panel/reviewOrder.fixture";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

type Lifecycle = "ended" | "active" | "coaching_ready";
type Renewal = "current" | "upcoming" | "due" | "expired" | null;

type WorkspaceOverrides = {
  header?: Record<string, unknown>;
  plan?: Record<string, unknown>;
};

function renderPage(
  onboardingStatus: Lifecycle,
  renewalState: Renewal,
  overrides: WorkspaceOverrides = {},
) {
  const workspace = {
    header: {
      relationshipId: REL_ID,
      traineeDisplayName: "Kavya Menon",
      onboardingStatus,
      renewalState,
      traineeProfile: { displayName: "Kavya Menon", age: null, gender: "female" },
      traineeTimezone: "Asia/Kolkata",
      hasCustomMealTimes: false,
      trainerWhatsappE164: null,
      clientWhatsappE164: null,
      ...overrides.header,
    },
    overview: {
      openException: null,
      pendingReviewCheckin: null,
      nextCheckin: null,
      recentActivity: [],
      progress: { measurements: [] },
    },
    plan: { plan: null, version: null, ...overrides.plan },
    configuration: { configuration: null },
  };
  const context = {
    workspace,
    openWorkspaceModal: vi.fn(),
    refreshEpoch: 0,
    relationshipId: REL_ID,
    online: true,
    ended: onboardingStatus === "ended",
  };
  return render(
    <MemoryRouter initialEntries={[`/clients/${REL_ID}/overview`]}>
      <Routes>
        <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
          <Route path="overview" element={<ClientOverviewPage />} />
          <Route path="configure" element={<p>configure route</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

/** Rohan-like 14-day reminder history, as `GET …/responsiveness?days=14` returns it. */
const RESPONDS: ResponsivenessResponse = {
  label: "responds",
  counts: { sent: 56, opened: 25, loggedAfter: 19, loggedBefore: 35 },
  categories: {
    workouts: { sent: 6, opened: 2, loggedAfter: 1, loggedOnOwn: 4, notLogged: 1, suppressed: 0 },
    meals: { sent: 48, opened: 21, loggedAfter: 18, loggedOnOwn: 30, notLogged: 0, suppressed: 6 },
    checkins: { sent: 2, opened: 2, loggedAfter: 1, loggedOnOwn: 1, notLogged: 0, suppressed: 0 },
  },
  preferredWorkoutTime: "19:00",
  preferredWorkoutTimeSource: "set",
  pushEnabled: true,
  quietHoursStart: "22:00",
  quietHoursEnd: "07:00",
};

type WeightPoint = { localDate: string; value: number; checkinId: string | null };

/** `GET …/metrics?keys=weight&range=custom`: oldest first, one point per local date. */
function weightSeries(points: WeightPoint[]) {
  return {
    relationshipId: REL_ID,
    range: "custom",
    from: "2026-07-06",
    to: "2026-10-03",
    timezone: "Asia/Kolkata",
    series: [{ key: "weight", unit: "kg", points }],
  };
}

beforeEach(() => {
  api.listTrainerNotes.mockResolvedValue({ items: [] });
  api.listMeasurements.mockResolvedValue({ items: [], nextCursor: null });
  api.getProgressMetrics.mockResolvedValue(weightSeries([]));
  api.getWorkoutAdherence.mockResolvedValue({ items: [], totals: {} });
  api.getMealCompliance.mockResolvedValue({ items: [], totals: {} });
  api.listCheckins.mockResolvedValue({ items: [], nextCursor: null });
  api.listExceptions.mockResolvedValue({ items: [], nextCursor: null });
  stage1.getWorkspaceWeek.mockRejectedValue(new Error("no week in unit test"));
  stage1.getResponsiveness.mockResolvedValue(RESPONDS);
  stage1.getActivityFeed.mockResolvedValue({ events: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ClientOverviewPage renewal link (CE3)", () => {
  it.each(["due", "expired", "upcoming"] as const)(
    "ended client, renewal %s: frame 179's body has no Renewal card or settings link",
    async (renewal) => {
      renderPage("ended", renewal);
      expect(await screen.findByRole("heading", { name: "Your notes" })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Renewal" })).toBeNull();
      expect(screen.queryByRole("link", { name: "Open settings" })).toBeNull();
      expect(screen.queryByRole("link", { name: "View coaching setup" })).toBeNull();
    },
  );

  it.each([
    ["active", "due"],
    ["active", "expired"],
    ["coaching_ready", "due"],
  ] as const)("%s client, renewal %s: the Renewal row opens the coaching settings", async (status, renewal) => {
    renderPage(status, renewal);
    const card = await screen.findByTestId("ov-renewal");
    const link = within(card).getByRole("link");
    expect(link.getAttribute("href")).toBe(`/clients/${REL_ID}/configure`);
    fireEvent.click(link);
    expect(await screen.findByText("configure route")).toBeTruthy();
  });

  it("active client, renewal current: no Renewal card", async () => {
    renderPage("active", "current");
    expect(await screen.findByRole("heading", { name: "Body weight" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Renewal" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open settings" })).toBeNull();
  });
});

describe("ClientOverviewPage uses the shared button system (TWF2-4a)", () => {
  it("no legacy button-* classes or inline-styled Set up plan link; no plan: card link is Secondary", async () => {
    renderPage("active", "current");
    await screen.findByRole("heading", { name: "Body weight" });
    const setUp = screen.getByRole("link", { name: "Set up plan" });
    expect(setUp.className).toContain("ui-btn-secondary");
    expect(setUp.getAttribute("style")).toBeNull();
    expect(document.querySelector(".button-primary, .button-secondary, button.text-link")).toBeNull();
  });
});

describe("ClientOverviewPage Reminders card and drawer (03c, 181)", () => {
  it("the card shows the label and the 14-day line from the API", async () => {
    renderPage("active", "current");
    const card = (await screen.findByRole("heading", { name: "Reminders" })).closest("section")!;
    expect(await within(card).findByText("Responds to reminders")).toBeTruthy();
    expect(
      within(card).getByText(
        "Last 14 days · logged 19 of 56 after a reminder · 25 opened · quiet hours 10:00 pm – 7:00 am",
      ),
    ).toBeTruthy();
    expect(within(card).queryByText(/off while coaching is ended/)).toBeNull();
  });

  it("Details opens the drawer over Overview; Close returns focus to Details", async () => {
    renderPage("active", "current");
    const details = await screen.findByRole("button", { name: "Details" });
    details.focus();
    fireEvent.click(details);

    const dialog = await screen.findByRole("dialog", { name: "Reminders · Kavya" });
    expect(within(dialog).getByTestId("screen-TW-31")).toBeTruthy();
    // Overview stays underneath.
    expect(screen.getByTestId("screen-TW-09")).toBeTruthy();
    expect(within(dialog).getByText(/^Last 14 days · \w{3} \d{1,2} \w{3} — \w{3} \d{1,2} \w{3}$/)).toBeTruthy();
    expect(await within(dialog).findByText("Responds to reminders")).toBeTruthy();

    const counts = within(dialog).getByRole("table", { name: "What happened to each reminder" });
    const cells = (name: RegExp) =>
      within(within(counts).getByRole("row", { name }))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(
      within(counts)
        .getAllByRole("columnheader")
        .map((head) => head.textContent),
    ).toEqual(["Workouts", "Meals", "Check-ins"]);
    expect(cells(/^Not logged/)).toEqual(["1", "0", "0"]);
    expect(cells(/^Held back/)).toEqual(["0", "6", "0"]);
    const settings = within(dialog).getByRole("region", { name: "Kavya's settings" });
    expect(within(settings).getByText("7:00 pm · set by Kavya")).toBeTruthy();
    expect(within(settings).getByText("10:00 pm – 7:00 am")).toBeTruthy();
    expect(within(settings).getByText("Coming soon")).toBeTruthy();

    const setup = within(dialog).getByRole("link", { name: "Open coaching setup" });
    expect(setup.getAttribute("href")).toBe(`/clients/${REL_ID}/configure`);
    // Focus moves into the dialog (shared Modal).
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Details" }));
  });

  it("Escape closes the drawer and returns focus to Details", async () => {
    renderPage("active", "current");
    const details = await screen.findByRole("button", { name: "Details" });
    details.focus();
    fireEvent.click(details);
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Details" }));
  });

  it("ended client: no Reminders card (frame 179)", async () => {
    renderPage("ended", "current");
    expect(await screen.findByRole("heading", { name: "Your notes" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Reminders" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Details" })).toBeNull();
    expect(stage1.getResponsiveness).not.toHaveBeenCalled();
  });
});

describe("ClientOverviewPage recent changes", () => {
  const assignmentId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const change = (over: Record<string, unknown>) => ({
    id: "change:1",
    summary: "",
    occurredAt: "2026-11-12T11:05:00.000Z",
    ...over,
  });

  it("shows a changed set as planned next to logged, and opens its session", async () => {
    stage1.getActivityFeed.mockResolvedValue({
      events: [
        change({
          type: "workout_set_changed",
          setChange: {
            workoutExecutionId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
            setExecutionId: "12121212-1212-4212-8212-121212121212",
            assignmentId,
            workoutDayId: "11111111-1111-4111-8111-111111111111",
            localDate: "2026-11-12",
            exerciseName: "Dumbbell press",
            setOrder: 2,
            planned: { reps: 10, load: "12 kg" },
            logged: { reps: 8, load: "12 kg" },
          },
        }),
      ],
    });
    renderPage("active", "current");
    const row = await screen.findByRole("link", { name: /Dumbbell press/ });
    expect(stage1.getActivityFeed).toHaveBeenCalledWith({ rid: REL_ID, limit: 5, changes: true });
    expect(row.textContent).toContain("Thu 12 Nov · Set 2");
    expect(row.textContent).toContain("Planned 10 × 12 kg");
    expect(row.textContent).toContain("Logged 8 × 12 kg");
    // The link opens the session at the set that changed.
    expect(row.getAttribute("href")).toBe(
      `/clients/${REL_ID}/activity?item=workout:${assignmentId}&set=12121212-1212-4212-8212-121212121212`,
    );
  });

  it("names a missed workout and a meal eaten differently, each linked to its own item", async () => {
    stage1.getActivityFeed.mockResolvedValue({
      events: [
        change({
          id: "missed:1",
          type: "workout_missed",
          workout: { assignmentId, workoutName: "Lower body B", localDate: "2026-11-11", note: null },
        }),
        change({
          id: "meal:1",
          type: "meal_changed",
          kcal: 532,
          meal: {
            assignmentId: "abababab-abab-4bab-8bab-abababababab",
            mealName: "Lunch",
            localDate: "2026-11-10",
            outcome: "modified",
          },
        }),
      ],
    });
    renderPage("active", "current");
    const missed = await screen.findByRole("link", { name: /Lower body B/ });
    expect(missed.textContent).toContain("Missed");
    expect(missed.getAttribute("href")).toContain(`item=workout:${assignmentId}`);
    const lunch = screen.getByRole("link", { name: /Lunch/ });
    expect(lunch.textContent).toContain("532 kcal logged");
    expect(lunch.textContent).toContain("Changed");
    expect(lunch.getAttribute("href")).toContain("item=meal:abababab");
  });

  it("says so when the client has changed nothing", async () => {
    renderPage("active", "current");
    expect(await screen.findByText(/^Nothing yet\. When Kavya logs something differently/)).toBeTruthy();
  });

  it("a failed load offers Retry and names no cause", async () => {
    stage1.getActivityFeed.mockRejectedValueOnce(new Error("boom"));
    renderPage("active", "current");
    const card = await screen.findByTestId("ov-changes");
    fireEvent.click(await within(card).findByRole("button", { name: "Retry" }));
    expect(await within(card).findByText(/^Nothing yet/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("boom");
  });
});

describe("ClientOverviewPage consistency (D-WEB-18, D-WEB-25)", () => {
  type Day = WeekReadModel["days"][number];
  /** The 7 days from `start`, as the API returns them for that request. */
  function weekFrom(start: string, states: Day["state"][]): WeekReadModel {
    return {
      start,
      workouts: { assigned: 4, completed: 1 },
      meals: { assigned: 28, logged: 9 },
      days: states.map((state, i) => {
        const d = new Date(`${start}T12:00:00.000Z`);
        d.setUTCDate(d.getUTCDate() + i);
        return {
          date: d.toISOString().slice(0, 10),
          state,
          workoutLabel: state === "rest" ? "Rest" : `Session ${i + 1}`,
          mealsAssigned: 4,
          mealsLogged: 3,
          mealSlots: [],
        } as Day;
      }),
      todayNutrition: {
        date: "2026-11-17",
        logged: { kcal: 620, proteinG: 40, carbsG: 68, fatG: 25 },
        assigned: { kcal: 1745, proteinG: 101, carbsG: 198, fatG: 77 },
      },
    };
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-17T10:00:00.000Z"));
    stage1.getWorkspaceWeek.mockImplementation(async (_id: string, start: string) =>
      weekFrom(start, ["done", "partial", "missed", "rest", "done", "partial", "due"]),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the 7 days that end today, with today chosen and its food against the plan", async () => {
    renderPage("active", "current", { header: { startedAt: "2026-08-04T04:30:00.000Z" } });
    const card = await screen.findByTestId("ov-consistency");
    expect(await within(card).findByRole("heading", { name: "Today, Tue 17 Nov" })).toBeTruthy();
    expect(stage1.getWorkspaceWeek).toHaveBeenCalledWith(REL_ID, "2026-11-11");
    expect(within(card).getByText("Wed 11 – Tue 17 Nov")).toBeTruthy();
    expect(card.textContent).toContain("620 of 1,745 kcal");
    expect(card.textContent).toContain("40 of 101 g");
    expect(within(card).getByRole("button", { name: "Later 7 days" }).hasAttribute("disabled")).toBe(true);
    expect(within(card).getByRole("link", { name: /everything logged on Tue 17 Nov/ }).getAttribute("href")).toBe(
      `/clients/${REL_ID}/activity?date=2026-11-17`,
    );
    expect(card.textContent).not.toMatch(/\d+\s*%|\d{4}-\d{2}-\d{2}/);
  });

  it("choosing a day says what happened on it, and leaves today's food out", async () => {
    renderPage("active", "current");
    const card = await screen.findByTestId("ov-consistency");
    await within(card).findByRole("heading", { name: "Today, Tue 17 Nov" });
    fireEvent.click(within(card).getByRole("button", { name: /Fri 13 Nov/ }));
    const day = within(card).getByTestId("ov-day");
    expect(within(day).getByRole("heading", { name: "Fri 13 Nov" })).toBeTruthy();
    expect(within(day).getByText("Session 3")).toBeTruthy();
    expect(within(day).getByText("Missed")).toBeTruthy();
    expect(within(day).queryByText("Energy")).toBeNull();
  });

  it("pages back 7 days at a time, not past the start of coaching, and returns", async () => {
    renderPage("active", "current", { header: { startedAt: "2026-11-06T04:30:00.000Z" } });
    const card = await screen.findByTestId("ov-consistency");
    const earlier = within(card).getByRole("button", { name: "Earlier 7 days" });
    fireEvent.click(earlier);
    expect(await within(card).findByText("Wed 4 – Tue 10 Nov")).toBeTruthy();
    await waitFor(() =>
      expect(stage1.getWorkspaceWeek).toHaveBeenCalledWith(REL_ID, "2026-11-04"),
    );
    expect(earlier.hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(card).getByRole("button", { name: "Last 7 days" }));
    expect(await within(card).findByText("Wed 11 – Tue 17 Nov")).toBeTruthy();
  });

  it("a failed load offers Retry", async () => {
    stage1.getWorkspaceWeek.mockReset();
    stage1.getWorkspaceWeek
      .mockRejectedValueOnce(new Error("no week"))
      .mockResolvedValue(weekFrom("2026-11-11", ["done", "done", "rest", "done", "rest", "done", "due"]));
    renderPage("active", "current");
    const card = await screen.findByTestId("ov-consistency");
    fireEvent.click(await within(card).findByRole("button", { name: "Retry" }));
    expect(await within(card).findByRole("heading", { name: "Today, Tue 17 Nov" })).toBeTruthy();
  });
});

describe("ClientOverviewPage ended client body (frame 179, Z8-20)", () => {
  const ENDED_HEADER = {
    // Mon 6 Jul 10:00 IST and Sat 3 Oct 5:30 pm IST.
    startedAt: "2026-07-06T04:30:00.000Z",
    endedAt: "2026-10-03T12:00:00.000Z",
  };
  const ENDED_PLAN = {
    plan: { id: "77777777-7777-4777-8777-777777777777", title: "Fat loss" },
    version: { versionNumber: 4 },
  };
  const TRAINEE = "88888888-8888-4888-8888-888888888888";

  function weight(id: string, value: number, observedAt: string, checkinId: string | null = null) {
    return {
      id,
      coachingRelationshipId: REL_ID,
      traineeUserId: TRAINEE,
      type: "body_weight_kg",
      value,
      unit: "kg",
      observedAt,
      source: "manual",
      checkinId,
      mediaAssetId: null,
      recordVersion: 1,
      createdAt: observedAt,
      updatedAt: observedAt,
    };
  }
  function workout(localDate: string, status: string, n: number) {
    return {
      assignmentId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      localDate,
      workoutDayName: "Upper A",
      status,
      planVersionId: TRAINEE,
      startedAt: null,
      completedAt: null,
      sessionRpe: null,
    };
  }
  function meal(localDate: string, status: string, n: number) {
    return {
      assignmentId: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      localDate,
      mealName: "Lunch",
      status,
      outcome: null,
      planVersionId: TRAINEE,
      loggedAt: null,
      photoRequired: false,
      hasPhotoIntent: false,
      mediaAssetId: null,
    };
  }
  function checkin(id: string, localDate: string, status: string, bodyWeightKg?: number) {
    return {
      id,
      coachingRelationshipId: REL_ID,
      checkinScheduleId: null,
      localDate,
      windowStartsAt: `${localDate}T00:00:00.000Z`,
      windowEndsAt: `${localDate}T23:59:00.000Z`,
      recordStatus: "active",
      recordVersion: 1,
      definitionVersion: 1,
      checkinFormVersionId: TRAINEE,
      answers: bodyWeightKg != null ? { bodyWeightKg } : null,
      submittedAt: null,
      status,
      review: null,
      createdAt: `${localDate}T00:00:00.000Z`,
      updatedAt: `${localDate}T00:00:00.000Z`,
    };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-11T06:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows Summary, Last week and Your notes from api-client data, and no live week", async () => {
    api.getProgressMetrics.mockResolvedValue(
      weightSeries([
        { localDate: "2026-07-06", value: 68.2, checkinId: null },
        { localDate: "2026-08-15", value: 66.4, checkinId: null },
        // Linked to the 2 Oct check-in; a same-day point would lose to it.
        { localDate: "2026-10-01", value: 65.4, checkinId: null },
        { localDate: "2026-10-02", value: 65.1, checkinId: "c0000000-0000-4000-8000-000000000002" },
      ]),
    );
    api.getWorkoutAdherence.mockResolvedValue({
      items: [
        workout("2026-10-03", "completed", 1),
        workout("2026-10-01", "modified", 2),
        workout("2026-09-29", "missed", 3),
        workout("2026-09-27", "completed", 4),
        workout("2026-09-20", "completed", 5),
        workout("2026-07-07", "skipped", 6),
      ],
      totals: {},
    });
    api.getMealCompliance.mockResolvedValue({
      items: [
        meal("2026-10-03", "confirmed", 1),
        meal("2026-10-02", "logged_later", 2),
        meal("2026-10-01", "overdue", 3),
        meal("2026-09-28", "skipped", 4),
      ],
      totals: {},
    });
    api.listCheckins.mockResolvedValue({
      items: [
        checkin("c0000000-0000-4000-8000-000000000003", "2026-10-09", "scheduled"),
        checkin("c0000000-0000-4000-8000-000000000002", "2026-10-02", "reviewed"),
        checkin("c0000000-0000-4000-8000-000000000001", "2026-09-25", "overdue"),
        checkin("c0000000-0000-4000-8000-000000000000", "2026-07-10", "submitted", 68.0),
      ],
      nextCursor: null,
    });
    api.listTrainerNotes.mockResolvedValue({
      items: [
        {
          id: "d0000000-0000-4000-8000-000000000002",
          coachingRelationshipId: REL_ID,
          trainerUserId: TRAINEE,
          checkinId: null,
          body: "Hit her goal before Diwali.",
          visibility: "private",
          sharedAt: null,
          seenAt: null,
          createdAt: "2026-10-03T13:10:00.000Z",
          updatedAt: "2026-10-03T13:10:00.000Z",
        },
        {
          id: "d0000000-0000-4000-8000-000000000001",
          coachingRelationshipId: REL_ID,
          trainerUserId: TRAINEE,
          checkinId: null,
          body: "Older note",
          visibility: "private",
          sharedAt: null,
          seenAt: null,
          createdAt: "2026-09-01T13:10:00.000Z",
          updatedAt: "2026-09-01T13:10:00.000Z",
        },
      ],
    });

    renderPage("ended", "due", { header: ENDED_HEADER, plan: ENDED_PLAN });

    const summary = (
      await screen.findByRole("heading", { name: "Summary" })
    ).closest("section")!;
    const summaryList = await waitFor(() => {
      const el = summary.querySelector<HTMLElement>('dl[aria-label="Summary"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(summary.textContent).toContain("Mon 6 Jul – Sat 3 Oct");
    const rows = (list: HTMLElement) =>
      Array.from(list.querySelectorAll("div")).map((row) => [
        row.querySelector("dt")!.textContent,
        row.querySelector("dd")!.textContent,
      ]);
    expect(rows(summaryList)).toEqual([
      ["Weight", "68.2 kg → 65.1 kg · −3.1 kg"],
      ["Workouts", "4 of 6"],
      ["Check-ins", "2 of 3"],
      ["Last plan", "Fat loss · v4"],
    ]);

    const week = screen
      .getByRole("heading", { name: "Last week" })
      .closest("section")!;
    expect(week.textContent).toContain("Sun 27 Sep – Sat 3 Oct");
    expect(within(week).getByText("Read only")).toBeTruthy();
    expect(rows(week.querySelector<HTMLElement>('dl[aria-label="Last week"]')!)).toEqual([
      ["Workouts", "3 of 4"],
      ["Meals logged", "3 of 4"],
      ["Last check-in", "Fri 2 Oct · 65.1 kg"],
    ]);

    const notes = screen.getByRole("heading", { name: "Your notes" }).closest("section")!;
    expect(await within(notes).findByText("Hit her goal before Diwali.")).toBeTruthy();
    expect(within(notes).getByText("Sat 3 Oct, 6:40 pm")).toBeTruthy();
    expect(within(notes).queryByText("Older note")).toBeNull();

    // The coached range drives every query; the live week is never fetched.
    expect(api.getProgressMetrics).toHaveBeenCalledWith(REL_ID, {
      keys: ["weight"],
      range: "custom",
      from: "2026-07-06",
      to: "2026-10-03",
    });
    expect(api.listMeasurements).not.toHaveBeenCalled();
    expect(api.getWorkoutAdherence).toHaveBeenCalledWith(REL_ID, {
      fromDate: "2026-07-06",
      toDate: "2026-10-03",
    });
    expect(api.getMealCompliance).toHaveBeenCalledWith(REL_ID, {
      fromDate: "2026-09-27",
      toDate: "2026-10-03",
    });
    expect(api.listCheckins).toHaveBeenCalledWith(
      REL_ID,
      expect.objectContaining({ fromDate: "2026-07-06", toDate: "2026-10-03" }),
    );
    expect(stage1.getWorkspaceWeek).not.toHaveBeenCalled();

    // No live week, nutrition, activity, reminders, plan or write actions.
    expect(screen.queryByRole("heading", { name: "Consistency" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Recent changes" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Reminders" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Coach notes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add note" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+\s*%|\d{4}-\d{2}-\d{2}/);
  });

  it("Weight start is the first point of the coached range even with over 100 newer measurements", async () => {
    // The measurements list holds only the newest 100 rows of every type, so
    // the true start (68.2 kg on Mon 6 Jul) is not in it.
    api.listMeasurements.mockResolvedValue({
      items: Array.from({ length: 100 }, (_, i) =>
        weight(
          `a0000000-0000-4000-8000-${String(i + 100).padStart(12, "0")}`,
          66 - i * 0.01,
          new Date(Date.UTC(2026, 9, 3, 3) - i * 3_600_000).toISOString(),
        ),
      ),
      nextCursor: null,
    });
    api.getProgressMetrics.mockResolvedValue(
      weightSeries([
        { localDate: "2026-07-06", value: 68.2, checkinId: null },
        { localDate: "2026-09-29", value: 65.5, checkinId: null },
        { localDate: "2026-10-03", value: 65.1, checkinId: null },
      ]),
    );
    renderPage("ended", null, { header: ENDED_HEADER });
    expect(await screen.findByText("68.2 kg → 65.1 kg · \u22123.1 kg")).toBeTruthy();
  });

  it("Last check-in takes the weight point on its date when none is linked", async () => {
    api.getProgressMetrics.mockResolvedValue(
      weightSeries([
        { localDate: "2026-09-18", value: 66.0, checkinId: null },
        { localDate: "2026-10-01", value: 64.7, checkinId: null },
      ]),
    );
    api.listCheckins.mockResolvedValue({
      items: [
        checkin("c0000000-0000-4000-8000-000000000009", "2026-10-01", "reviewed"),
        checkin("c0000000-0000-4000-8000-000000000008", "2026-09-20", "reviewed"),
      ],
      nextCursor: null,
    });
    renderPage("ended", null, { header: ENDED_HEADER });
    expect(await screen.findByText("Thu 1 Oct · 64.7 kg")).toBeTruthy();
  });

  it("Last check-in reads None this week when the latest one is before the last week", async () => {
    api.getProgressMetrics.mockResolvedValue(
      weightSeries([{ localDate: "2026-09-20", value: 66.0, checkinId: null }]),
    );
    api.getMealCompliance.mockResolvedValue({
      items: [meal("2026-10-02", "confirmed", 1)],
      totals: {},
    });
    api.listCheckins.mockResolvedValue({
      items: [checkin("c0000000-0000-4000-8000-000000000008", "2026-09-20", "reviewed")],
      nextCursor: null,
    });
    renderPage("ended", null, { header: ENDED_HEADER });
    const week = (
      await screen.findByRole("heading", { name: "Last week" })
    ).closest("section")!;
    expect(await within(week).findByText("Meals logged")).toBeTruthy();
    const weekRows = Array.from(
      week.querySelectorAll('dl[aria-label="Last week"] > div'),
    ).map((row) => [
      row.querySelector("dt")!.textContent,
      row.querySelector("dd")!.textContent,
    ]);
    expect(weekRows).toEqual([
      ["Meals logged", "1 of 1"],
      ["Last check-in", "None this week"],
    ]);
    expect(screen.queryByText(/Sun 20 Sep/)).toBeNull();
  });

  it("leaves out rows with no source and never invents counts", async () => {
    renderPage("ended", null, { header: ENDED_HEADER });
    const summary = (
      await screen.findByRole("heading", { name: "Summary" })
    ).closest("section")!;
    expect(
      await within(summary).findByText("Nothing was logged while coaching ran."),
    ).toBeTruthy();
    expect(within(summary).queryByText("Weight")).toBeNull();
    expect(within(summary).queryByText("Last plan")).toBeNull();
    expect(screen.getByText("None this week")).toBeTruthy();
    expect(screen.getByText("No notes yet")).toBeTruthy();
  });

  it("a failed load shows the API's own message with Retry, not empty rows", async () => {
    const { ApiClientError } = await import("@fitbud/api-client");
    api.getWorkoutAdherence.mockRejectedValueOnce(
      new ApiClientError({
        code: "INTERNAL",
        message: "Something went wrong.",
        requestId: "unknown",
        status: 500,
      }),
    );
    renderPage("ended", null, { header: ENDED_HEADER, plan: ENDED_PLAN });
    expect(await screen.findByText(/Something went wrong\./)).toBeTruthy();
    expect(screen.queryByText("Nothing was logged in the last week.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(document.querySelector('dl[aria-label="Summary"]')).not.toBeNull(),
    );
    expect(screen.getByText("Last plan")).toBeTruthy();
    expect(api.getWorkoutAdherence).toHaveBeenCalledTimes(2);
  });

  it("active client keeps the live Overview (Consistency, changes, Reminders)", async () => {
    renderPage("active", "current", { header: ENDED_HEADER });
    expect(await screen.findByRole("heading", { name: "Consistency" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Recent changes" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Reminders" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add note" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Summary/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your notes" })).toBeNull();
    expect(stage1.getWorkspaceWeek).toHaveBeenCalled();
    expect(api.getWorkoutAdherence).not.toHaveBeenCalled();
  });
});

describe("ClientOverviewPage review modal (W13-6)", () => {
  const item = (n: number, severity: "critical" | "attention", status = "active") => ({
    id: `0000000${n}-0000-4000-8000-000000000000`,
    type: "missed_workout",
    severity,
    status,
    summary: `Item ${n} summary`,
    detectedAt: `2026-10-0${n}T09:00:00.000Z`,
  });

  it("renders no section with 0 open items", async () => {
    api.listExceptions.mockResolvedValue({ items: [], nextCursor: null });
    renderPage("active", "current");
    await screen.findByTestId("screen-TW-09");
    await waitFor(() => expect(api.listExceptions).toHaveBeenCalled());
    expect(screen.queryByTestId("ov-attention")).toBeNull();
  });

  it("one open item: its reason as a chip, how long it has been open, one Review", async () => {
    api.listExceptions.mockResolvedValue({ items: [item(1, "critical")], nextCursor: null });
    renderPage("active", "current");
    const card = await screen.findByTestId("ov-attention");
    expect(within(card).getByRole("heading", { name: "Needs attention" })).toBeTruthy();
    expect(within(card).getByText("Workout missed")).toBeTruthy();
    expect(within(card).getByText(/^Critical · Open /)).toBeTruthy();
    expect(within(card).queryByText(/noted by you/)).toBeNull();
    expect(within(card).getAllByRole("button", { name: "Review" })).toHaveLength(1);
  });

  it("three open items (one noted) count once each in one card; Review opens the most severe", async () => {
    api.listExceptions.mockResolvedValue({
      items: [
        item(1, "attention"),
        item(2, "critical"),
        item(3, "attention", "acknowledged"),
        item(4, "attention", "resolved"),
      ],
      nextCursor: null,
    });
    renderPage("active", "current");
    const card = await screen.findByTestId("ov-attention");
    // The resolved fourth item is not counted.
    expect(await within(card).findByText("3 workouts missed")).toBeTruthy();
    expect(within(card).getByText(/^Critical · Open .* · 1 noted by you$/)).toBeTruthy();
    const reviews = within(card).getAllByRole("button", { name: "Review" });
    expect(reviews).toHaveLength(1);

    fireEvent.click(reviews[0]!);
    const stub = await screen.findByTestId("drawer-stub");
    expect(stub.getAttribute("data-rid")).toBe(REL_ID);
    expect(stub.getAttribute("data-eid")).toBe(item(2, "critical").id);
  });

  it("Review targets the first item of the shared review order (D-W13-21)", async () => {
    api.listExceptions.mockResolvedValue({ items: REVIEW_ORDER_ROWS, nextCursor: null });
    renderPage("active", "current");
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    const stub = await screen.findByTestId("drawer-stub");
    expect(stub.getAttribute("data-eid")).toBe(REVIEW_ORDER_IDS[0]);
  });

  it("closing the modal returns focus to the Review button that opened it", async () => {
    api.listExceptions.mockResolvedValue({ items: [item(1, "critical")], nextCursor: null });
    renderPage("active", "current");
    const review = await screen.findByRole("button", { name: "Review" });
    fireEvent.click(review);
    fireEvent.click(await screen.findByRole("button", { name: "Close stub" }));
    await waitFor(() => expect(screen.queryByTestId("drawer-stub")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(review));
  });
});
