import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "../../test/render";
import { clearTrainerCache } from "../cache";
import { RecentChanges, recentChangeDays } from "./RecentChanges";

const getActivityFeed = vi.fn();
const reportError = vi.fn();
vi.mock("../../lib/reportError", () => ({ reportError: (...args: unknown[]) => reportError(...args) }));
const auth = { api: { getActivityFeed } };
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));

const RID = "11111111-1111-4111-8111-111111111111";
const base = {
  relationshipId: RID,
  traineeDisplayName: "aarav shah",
  summary: "",
  kcal: null,
  entryId: null,
};
const SET = {
  ...base,
  id: "set:1",
  type: "workout_set_changed",
  occurredAt: "2026-12-24T10:00:00.000Z",
  setChange: {
    setExecutionId: "s1",
    workoutExecutionId: "w1",
    workoutDayId: "d1",
    exerciseName: "Shoulder press",
    setOrder: 1,
    localDate: "2026-12-24",
    planned: { reps: 10, load: "8 kg" },
    logged: { reps: 9, load: "8 kg" },
  },
};
const MISSED = {
  ...base,
  id: "missed:1",
  type: "workout_missed",
  occurredAt: "2026-12-23T10:00:00.000Z",
  workout: {
    assignmentId: "a1",
    workoutDayId: "d1",
    workoutName: "Upper A",
    localDate: "2026-12-23",
    note: null,
  },
};
const MEAL = {
  ...base,
  id: "meal:1",
  type: "meal_changed",
  occurredAt: "2026-12-23T06:00:00.000Z",
  meal: { assignmentId: "m1", mealName: "Dinner", localDate: "2026-12-23", outcome: "alternative" },
};
/** Not a change: never listed. */
const DONE = { ...base, id: "workout:1", type: "workout_completed", occurredAt: SET.occurredAt };

beforeEach(() => {
  getActivityFeed.mockReset();
  reportError.mockReset();
  clearTrainerCache();
});

describe("Recent changes on Home", () => {
  it("says what was different in one line, under the day it happened", () => {
    const days = recentChangeDays(
      [DONE, SET, MISSED, MEAL] as never,
      "Asia/Kolkata",
      "2026-12-24",
    );
    expect(days.map((d) => [d.label, d.rows.map((r) => r.line)])).toEqual([
      ["Today", ["Shoulder press · 10 × 8 kg → 9 × 8 kg"]],
      ["Yesterday", ["Missed workout · Upper A", "Dinner changed"]],
    ]);
  });

  it("opens the client's activity, or every change", async () => {
    getActivityFeed.mockResolvedValue({ events: [SET, MISSED], nextCursor: null });
    const onOpen = vi.fn();
    const onViewAll = vi.fn();
    render(<RecentChanges refreshKey={1} onOpen={onOpen} onViewAll={onViewAll} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Aarav Shah, Missed workout · Upper A" }),
    );
    expect(onOpen).toHaveBeenCalledWith(RID);
    fireEvent.click(screen.getByRole("button", { name: "View all changes" }));
    expect(onViewAll).toHaveBeenCalled();
    expect(getActivityFeed).toHaveBeenCalledWith(expect.objectContaining({ changes: true }));
  });

  it("takes no room when nothing differed from a plan", async () => {
    getActivityFeed.mockResolvedValue({ events: [], nextCursor: null });
    render(<RecentChanges refreshKey={1} onOpen={vi.fn()} onViewAll={vi.fn()} />);
    await waitFor(() => expect(getActivityFeed).toHaveBeenCalled());
    expect(screen.queryByText("Recent changes")).toBeNull();
  });

  it("a failed read offers a retry without the raw error", async () => {
    getActivityFeed.mockRejectedValueOnce(new Error("HTTP 500 boom"));
    getActivityFeed.mockResolvedValue({ events: [SET], nextCursor: null });
    render(<RecentChanges refreshKey={1} onOpen={vi.fn()} onViewAll={vi.fn()} />);
    expect(await screen.findByText("Couldn't load recent changes.")).toBeTruthy();
    expect(screen.queryByText(/500|boom/)).toBeNull();
    expect(reportError).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Shoulder press · 10 × 8 kg → 9 × 8 kg")).toBeTruthy();
  });
});
