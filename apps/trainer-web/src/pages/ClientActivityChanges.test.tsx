/**
 * @vitest-environment happy-dom
 *
 * Handoff 19 Dec 2026: Activity opens on Changes. What the client did differently,
 * newest first under date headings; reading or replying never removes an entry.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { watchListEnds } from "../test/listEnd";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";

const REL_ID = "c422296e-ed7b-4196-a2b4-647096af3002";
const ASSIGNMENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const MEAL_ASSIGNMENT = "abababab-abab-4bab-8bab-abababababab";
const DAY_ID = "11111111-1111-4111-8111-111111111111";
const SET_ID = "12121212-1212-4212-8212-121212121212";

const api = vi.hoisted(() => ({
  listWorkspaceActivity: vi.fn(),
  getMealAssignment: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  getWorkoutExecution: vi.fn(),
  listNotifications: vi.fn(),
  getActivityFeed: vi.fn(),
  createTrainerNote: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }),
}));

import { ClientActivityPage } from "./ClientActivityPage";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

function pageTree(opts: { query?: string; ended?: boolean } = {}) {
  const context = {
    workspace: {
      header: {
        relationshipId: REL_ID,
        traineeDisplayName: "Rohan Mehta",
        onboardingStatus: opts.ended ? "ended" : "coaching_ready",
        effectivePlan: null,
        goalShort: null,
        renewalState: null,
        adherenceState: "on_track",
        traineeProfile: { displayName: "Rohan Mehta", age: 29, gender: "male" },
        traineeTimezone: "Asia/Kolkata",
        hasCustomMealTimes: false,
        trainerWhatsappE164: null,
        clientWhatsappE164: null,
        mealTimeOverrides: [],
      },
    },
    workspaceLoading: false,
    refreshEpoch: 0,
    online: true,
    ended: opts.ended ?? false,
  };
  return (
    <MemoryRouter initialEntries={[`/clients/${REL_ID}/activity${opts.query ?? ""}`]}>
      <Routes>
        <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
          <Route path="activity" element={<ClientActivityPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const setEvent = {
  id: `set:${SET_ID}`,
  type: "workout_set_changed",
  summary: "Dumbbell press, set 2",
  occurredAt: "2026-11-12T11:05:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  setChange: {
    workoutExecutionId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    setExecutionId: SET_ID,
    assignmentId: ASSIGNMENT,
    workoutDayId: DAY_ID,
    localDate: "2026-11-12",
    exerciseName: "Dumbbell press",
    setOrder: 2,
    planned: { reps: 10, load: "12 kg" },
    logged: { reps: 8, load: "12 kg" },
  },
};
const skippedEvent = {
  id: "skipped:1",
  type: "workout_skipped",
  summary: "Skipped Lower body B",
  occurredAt: "2026-11-12T08:00:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  workout: { assignmentId: ASSIGNMENT, workoutDayId: DAY_ID, localDate: "2026-11-12", workoutName: "Lower body B" },
};
const noteEvent = {
  id: "note:1",
  type: "workout_note",
  summary: "Left a note on Upper body A",
  occurredAt: "2026-11-11T12:00:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  workout: {
    assignmentId: ASSIGNMENT,
    workoutDayId: DAY_ID,
    localDate: "2026-11-11",
    workoutName: "Upper body A",
    note: "Left knee felt tight on the last set",
  },
};
const missedEvent = {
  id: "missed:1",
  type: "workout_missed",
  summary: "Missed Upper body B",
  occurredAt: "2026-11-11T09:00:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  workout: { assignmentId: ASSIGNMENT, workoutDayId: DAY_ID, localDate: "2026-11-10", workoutName: "Upper body B" },
};
const mealEvent = {
  id: "meal_changed:1",
  type: "meal_changed",
  summary: "Lunch modified",
  occurredAt: "2026-11-11T07:00:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  kcal: 900,
  meal: { assignmentId: MEAL_ASSIGNMENT, mealName: "Lunch", localDate: "2026-11-11", outcome: "modified" },
};
const editedEvent = {
  id: "log_edit:1",
  type: "client_edited",
  summary: "Edited breakfast",
  occurredAt: "2026-11-10T07:00:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  entryId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  mealDate: "2026-11-10",
  previousKcal: 520,
};
const removedEvent = {
  id: "log_edit:2",
  type: "client_removed",
  summary: "Removed the dinner log",
  occurredAt: "2026-11-10T06:00:00.000Z",
  traineeDisplayName: "Rohan Mehta",
  mealDate: "2026-11-09",
  previousKcal: 1120,
};

beforeEach(() => {
  api.getActivityFeed.mockResolvedValue({
    events: [setEvent, skippedEvent, noteEvent, missedEvent, mealEvent, editedEvent, removedEvent],
    nextCursor: null,
  });
  api.getWorkoutAssignment.mockResolvedValue({
    id: ASSIGNMENT,
    coachingRelationshipId: REL_ID,
    workoutDayName: "Upper body A",
    localDate: "2026-11-12",
    windowEndsAt: "2026-11-12T18:00:00.000Z",
    scheduleStatus: "scheduled",
    workoutDayId: DAY_ID,
    status: "modified",
    workoutDay: { exercises: [] },
    execution: { id: setEvent.setChange.workoutExecutionId },
  });
  api.getWorkoutExecution.mockResolvedValue({
    id: setEvent.setChange.workoutExecutionId,
    status: "modified",
    startedAt: "2026-11-12T10:30:00.000Z",
    completedAt: "2026-11-12T11:20:00.000Z",
    updatedAt: "2026-11-12T11:20:00.000Z",
    sessionRpe: null,
    sessionNote: null,
    exercises: [
      {
        id: "34343434-3434-4434-8434-343434343434",
        name: "Dumbbell press",
        sets: [
          {
            id: SET_ID,
            order: 2,
            status: "modified",
            prescribedReps: 10,
            prescribedLoadLabel: "12 kg",
            actualReps: 8,
            actualLoadLabel: "12 kg",
          },
        ],
      },
    ],
  });
  api.getMealAssignment.mockResolvedValue({
    id: MEAL_ASSIGNMENT,
    coachingRelationshipId: REL_ID,
    mealName: "Lunch",
    localDate: "2026-11-11",
    windowEndsAt: "2026-11-11T10:00:00.000Z",
    status: "modified",
    scheduleStatus: "scheduled",
    prescription: { items: [] },
    compliance: { id: "56565656-5656-4656-8656-565656565656", outcome: "modified", loggedAt: "2026-11-11T07:00:00.000Z", loggedItems: [], loggedTotals: null, notes: null, mediaAssetId: null },
  });
  api.createTrainerNote.mockResolvedValue({});
  api.listNotifications.mockResolvedValue({ items: [] });
  api.listWorkspaceActivity.mockResolvedValue({ items: [], nextCursor: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rowFor = (text: RegExp | string) =>
  screen.getAllByTestId("activity-change-row").find((row) =>
    typeof text === "string" ? row.textContent?.includes(text) : text.test(row.textContent ?? ""),
  )!;

const lineOf = (text: RegExp | string) => within(rowFor(text)).getByRole("link");

describe("Activity · Changes", () => {
  it("asks the server for changes only, newest first under date headings", async () => {
    render(pageTree());
    await screen.findAllByTestId("activity-day-group");
    expect(api.getActivityFeed).toHaveBeenCalledWith({
      rid: REL_ID,
      limit: 30,
      changes: true,
    });
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Thu 12 Nov", "Wed 11 Nov", "Tue 10 Nov"]);
    const rows = screen.getAllByTestId("activity-change-row");
    expect(rows).toHaveLength(7);
    expect(within(rows[0]!).getByText("Dumbbell press")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /acknowledge|resolve|later|reviewed/i })).toBeNull();
  });

  it("reads each kind of change", async () => {
    render(pageTree());
    await screen.findAllByTestId("activity-day-group");
    const set = rowFor("Dumbbell press");
    expect(set.textContent).toContain("Planned 10 × 12 kg");
    expect(set.textContent).toContain("Logged 8 × 12 kg");
    expect(set.textContent).toContain("Set 2");
    // The day is the heading; the planned day is only named when it is another one.
    expect(rowFor("Lower body B").textContent).toContain("Skipped");
    expect(rowFor("Lower body B").textContent).not.toContain("Planned");
    expect(rowFor("Upper body B").textContent).toContain("Planned Tue 10 Nov · Nothing logged");
    expect(rowFor("Upper body B").textContent).toContain("Missed");
    const note = rowFor("Note on Upper body A");
    expect(note.querySelector("q")?.textContent).toBe("Left knee felt tight on the last set");
    expect(rowFor("Lunch").textContent).toContain("900 kcal logged");
    expect(rowFor("Lunch").textContent).toContain("Changed");
    expect(rowFor("Edited breakfast").textContent).toContain("Was 520 kcal");
    expect(rowFor(/removed their dinner log/).textContent).toContain("was 1,120 kcal");
  });

  it("is one click: the whole line opens what it is about, with no buttons of its own", async () => {
    render(pageTree());
    await screen.findAllByTestId("activity-day-group");
    for (const row of screen.getAllByTestId("activity-change-row")) {
      expect(within(row).queryByRole("button")).toBeNull();
    }
    expect(lineOf("Edited breakfast").getAttribute("href")).toBe(
      `/clients/${REL_ID}/activity?type=meal&date=2026-11-10&entry=cccccccc-cccc-4ccc-8ccc-cccccccccccc`,
    );
    // A removed log has nothing left to open.
    expect(within(rowFor(/removed their dinner log/)).queryByRole("link")).toBeNull();

    fireEvent.click(lineOf("Lower body B"));
    const panel = await screen.findByRole("dialog");
    await waitFor(() => expect(api.getWorkoutAssignment).toHaveBeenCalledWith(ASSIGNMENT));
    expect((await within(panel).findByRole("link", { name: "Adjust plan" })).getAttribute("href")).toBe(
      `/clients/${REL_ID}/plan?adjust=${DAY_ID}`,
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(lineOf("Lunch"));
    await waitFor(() => expect(api.getMealAssignment).toHaveBeenCalledWith(MEAL_ASSIGNMENT));
    expect(await screen.findByTestId("meal-panel")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Adjust plan" })).toBeNull();
  });

  describe("optional feedback, in the panel", () => {
    it.each([
      ["Dumbbell press", "workout_set", SET_ID, "Dumbbell press, set 2"],
      ["Lower body B", "workout_session", ASSIGNMENT, "Upper body A"],
      ["Note on Upper body A", "workout_session", ASSIGNMENT, "Upper body A"],
      ["Lunch", "meal", MEAL_ASSIGNMENT, "Lunch"],
    ])("%s: sends a client-shared note anchored to what it is about, and keeps the row", async (text, subjectType, subjectId, label) => {
      render(pageTree());
      await screen.findAllByTestId("activity-day-group");
      fireEvent.click(lineOf(text));
      fireEvent.change(await screen.findByLabelText(`Feedback for ${label}`), {
        target: { value: "  Good call  " },
      });
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
      await waitFor(() =>
        expect(api.createTrainerNote).toHaveBeenCalledWith(
          REL_ID,
          { body: "Good call", visibility: "client", subjectType, subjectId },
          expect.any(String),
        ),
      );
      expect(await screen.findByText("Feedback sent to the client.")).toBeTruthy();
      expect(screen.getAllByTestId("activity-change-row")).toHaveLength(7);
    });

    it("keeps what was typed when the send fails, and closing sends nothing", async () => {
      api.createTrainerNote.mockRejectedValue(new Error("boom"));
      render(pageTree());
      await screen.findAllByTestId("activity-day-group");
      fireEvent.click(lineOf("Lunch"));
      fireEvent.change(await screen.findByLabelText("Feedback for Lunch"), {
        target: { value: "Try the dal" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).not.toContain("boom");
      expect((screen.getByLabelText("Feedback for Lunch") as HTMLTextAreaElement).value).toBe("Try the dal");
      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(api.createTrainerNote).toHaveBeenCalledTimes(1);
      // Opened again, the words are still there to send.
      fireEvent.click(lineOf("Lunch"));
      expect(
        ((await screen.findByLabelText("Feedback for Lunch")) as HTMLTextAreaElement).value,
      ).toBe("Try the dal");
    });

    it("has no feedback or Adjust plan for an ended client, but the entries stay readable", async () => {
      render(pageTree({ ended: true }));
      await screen.findAllByTestId("activity-day-group");
      expect(screen.getAllByTestId("activity-change-row")).toHaveLength(7);
      fireEvent.click(lineOf("Lunch"));
      await screen.findByTestId("meal-panel");
      expect(screen.queryByLabelText(/Feedback/)).toBeNull();
      expect(screen.queryByRole("link", { name: "Adjust plan" })).toBeNull();
    });
  });

  it("loads the next page as the end comes into view, once, and retries", async () => {
    const ends = watchListEnds();
    let fail!: (err: Error) => void;
    api.getActivityFeed.mockResolvedValueOnce({ events: [setEvent], nextCursor: "cur-1" });
    api.getActivityFeed.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    api.getActivityFeed.mockResolvedValueOnce({ events: [setEvent, missedEvent], nextCursor: null });
    render(pageTree());
    await screen.findByTestId("activity-change-row");
    api.getActivityFeed.mockClear();
    await waitFor(() => expect(ends.watching).toBe(1));
    ends.reach(3);
    expect(api.getActivityFeed).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("boom")));
    ends.reach();
    expect(api.getActivityFeed).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId("activity-change-row")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Upper body B");
    expect(api.getActivityFeed).toHaveBeenLastCalledWith({
      rid: REL_ID,
      limit: 30,
      changes: true,
      cursor: "cur-1",
    });
    expect(screen.getAllByTestId("activity-change-row")).toHaveLength(2);
    vi.unstubAllGlobals();
  });

  it("says so when there are no changes, and offers the full log", async () => {
    api.getActivityFeed.mockResolvedValue({ events: [], nextCursor: null });
    render(pageTree());
    expect(await screen.findByText(/^No changes yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Full log" }));
    expect(await screen.findByRole("radio", { name: /^Workouts$/ })).toBeTruthy();
    await waitFor(() => expect(api.listWorkspaceActivity).toHaveBeenCalled());
  });

  it("shows a friendly error with Try again, never the raw message", async () => {
    api.getActivityFeed.mockRejectedValueOnce(new Error("D1_ERROR: no such table"));
    render(pageTree());
    expect(await screen.findByRole("button", { name: /try again|retry/i })).toBeTruthy();
    expect(document.body.textContent).not.toContain("D1_ERROR");
    fireEvent.click(screen.getByRole("button", { name: /try again|retry/i }));
    expect(await screen.findAllByTestId("activity-day-group")).toBeTruthy();
  });
});
