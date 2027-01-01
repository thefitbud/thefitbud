/**
 * Changes from the plan: the row, the sheet with planned beside logged, and
 * feedback sent as a note on the set it is about. Real screen and sheet; only
 * the API is replaced, with events the contract accepts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { activityFeedEventSchema } from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";
import { changeShape, setValueText } from "./changeModel";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const REL = "1b65e3ad-84cf-4fe1-a546-0d62656c2c79";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const event = (over: Record<string, unknown>) =>
  activityFeedEventSchema.parse({
    id: "e",
    relationshipId: REL,
    traineeDisplayName: "Priya Nair",
    type: "workout",
    subtype: "Changed",
    occurredAt: "2026-11-14T10:00:00.000Z",
    traineeLocalTime: null,
    summary: "Changed",
    ...over,
  });

const setChanged = event({
  id: `set:${id(3)}`,
  type: "workout_set_changed",
  setChange: {
    workoutExecutionId: id(1),
    setExecutionId: id(3),
    assignmentId: id(2),
    workoutDayId: id(4),
    localDate: "2026-11-14",
    exerciseName: "Shoulder press",
    setOrder: 1,
    planned: { reps: 10, load: "8 kg" },
    logged: { reps: 9, load: "8 kg" },
  },
});
const workout = {
  assignmentId: id(2),
  workoutDayId: id(4),
  localDate: "2026-11-13",
  workoutName: "Upper body A",
};
const missed = event({ id: "missed:1", type: "workout_missed", workout });

const api = {
  getActivityFeed: vi.fn(async () => ({ events: [setChanged, missed], nextCursor: null })),
  createTrainerNote: vi.fn(),
  listClients: vi.fn(async () => ({ items: [], nextCursor: null })),
};
const auth = mockAuth({ api, me: { timezone: "Asia/Kolkata" } });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));

const { ActivityFeedScreen } = await import("../ActivityFeedScreen");

describe("changeShape", () => {
  it("a changed set reads planned → logged and is about that set", () => {
    expect(changeShape(setChanged)).toMatchObject({
      title: "Shoulder press · Set 1",
      line: "10 × 8 kg → 9 × 8 kg",
      compare: { planned: "10 × 8 kg", logged: "9 × 8 kg" },
      about: { subjectType: "workout_set", subjectId: id(3) },
      executionId: id(1),
    });
  });

  it("a missed workout says what was planned and when, never an ISO date", () => {
    const shape = changeShape(missed)!;
    expect(shape.title).toBe("Missed workout");
    expect(shape.line).toBe("Upper body A · planned Fri 13 Nov");
    expect(shape.executionId).toBeNull();
  });

  it("a skipped meal is about the meal; a plain log is not a change", () => {
    const meal = { assignmentId: id(5), mealName: "Lunch", localDate: "2026-11-14", outcome: "skipped" };
    expect(changeShape(event({ type: "meal_changed", meal }))).toMatchObject({
      title: "Lunch skipped",
      about: { subjectType: "meal", subjectId: id(5) },
    });
    expect(changeShape(event({ type: "workout" }))).toBeNull();
  });

  it("words a value with whatever was set", () => {
    expect(setValueText({ reps: 10, load: null })).toBe("10 reps");
    expect(setValueText({ reps: null, load: "20 kg" })).toBe("20 kg");
    expect(setValueText({ reps: null, load: null })).toBe("No target");
  });
});

describe("Changes on a client's page", () => {
  beforeEach(() => {
    api.createTrainerNote.mockReset();
  });

  it("opens the sheet and sends feedback the client sees, on that set", async () => {
    api.createTrainerNote.mockResolvedValue({});
    render(<ActivityFeedScreen relationshipId={REL} clientName="Priya Nair" />);
    fireEvent.click(await screen.findByText("Shoulder press · Set 1"));
    expect(await screen.findByText("Planned")).toBeTruthy();
    expect(screen.getByText("9 × 8 kg")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Feedback for Priya"), {
      target: { value: "Good call, stay at 8 kg" },
    });
    fireEvent.click(screen.getByText("Send feedback"));
    await waitFor(() =>
      expect(api.createTrainerNote).toHaveBeenCalledWith(
        REL,
        {
          body: "Good call, stay at 8 kg",
          visibility: "client",
          subjectType: "workout_set",
          subjectId: id(3),
        },
        expect.any(String),
      ),
    );
    expect(await screen.findByText("Feedback sent")).toBeTruthy();
    // Feedback leaves the change where it is.
    expect(screen.getAllByText("Shoulder press · Set 1").length).toBeGreaterThan(0);
  });

  it("a failed send keeps the text and says so in plain words", async () => {
    api.createTrainerNote.mockRejectedValue(new TypeError("Network request failed"));
    render(<ActivityFeedScreen relationshipId={REL} clientName="Priya Nair" />);
    fireEvent.click(await screen.findByText("Shoulder press · Set 1"));
    const field = screen.getByLabelText("Feedback for Priya") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Nice" } });
    fireEvent.click(screen.getByText("Send feedback"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/Network request failed/);
    expect(field.value).toBe("Nice");
    // The same message again carries the same key, so it cannot post twice.
    fireEvent.click(screen.getByText("Send feedback"));
    await waitFor(() => expect(api.createTrainerNote).toHaveBeenCalledTimes(2));
    const keys = api.createTrainerNote.mock.calls.map((call) => call[2]);
    expect(keys[0]).toBe(keys[1]);
  });

  it("an unfinished workout has no session to open; a logged set does", async () => {
    const onOpenSession = vi.fn();
    render(
      <ActivityFeedScreen
        relationshipId={REL}
        clientName="Priya Nair"
        onOpenSession={onOpenSession}
      />,
    );
    fireEvent.click(await screen.findByText("Missed workout"));
    await screen.findByText("Nothing logged");
    expect(screen.queryByText("View workout")).toBeNull();
    fireEvent.click(screen.getByLabelText("Close"));
    fireEvent.click(screen.getByText("Shoulder press · Set 1"));
    fireEvent.click(await screen.findByText("View workout"));
    expect(onOpenSession).toHaveBeenCalledWith(id(1), REL, "Priya Nair");
  });
});
