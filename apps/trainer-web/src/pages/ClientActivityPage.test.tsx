/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";

const REL_ID = "c422296e-ed7b-4196-a2b4-647096af3002";

const api = vi.hoisted(() => ({
  listWorkspaceActivity: vi.fn(),
  getMealAssignment: vi.fn(),
  getWorkoutAssignment: vi.fn(),
  getWorkoutExecution: vi.fn(),
  createTrainerNote: vi.fn(),
  listNotifications: vi.fn(),
  getActivityFeed: vi.fn(),
  markNotificationRead: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }),
}));

import { ClientActivityPage } from "./ClientActivityPage";

function pageTree(query = "type=meal") {
  const context = {
    workspace: {
      header: {
        relationshipId: REL_ID,
        traineeDisplayName: "Rohan Mehta",
        onboardingStatus: "coaching_ready",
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
    ended: false,
  };
  return (
    <MemoryRouter initialEntries={[`/clients/${REL_ID}/activity?${query}`]}>
      <Routes>
        <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
          <Route path="activity" element={<ClientActivityPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  api.listNotifications.mockResolvedValue({ items: [] });
  api.getActivityFeed.mockResolvedValue({ events: [] });
  api.markNotificationRead.mockResolvedValue({});
  api.listWorkspaceActivity.mockResolvedValue({
    items: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        type: "meal",
        title: "Breakfast",
        state: "pending",
        compliance: null,
        plannedEnergyKcal: 520,
        localDate: "2026-11-12",
        occurredAt: "2026-11-12T02:30:00.000Z",
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        type: "meal",
        title: "Lunch",
        state: "modified",
        plannedEnergyKcal: 520,
        compliance: {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          outcome: "modified",
          notes: "Ate out",
          deviationKind: null,
          mediaAssetId: null,
          lastEditedByRole: "trainee",
          loggedItems: [{ name: "Rajma chawal", servingLabel: "1 plate", energyKcal: 640 }],
          loggedTotals: { energyKcal: 640, proteinG: 20, carbsG: 80, fatG: 12 },
        },
        localDate: "2026-11-12",
        occurredAt: "2026-11-12T07:30:00.000Z",
      },
    ],
    nextCursor: null,
  });
  api.getMealAssignment.mockImplementation(async (id: string) => ({
    id,
    coachingRelationshipId: REL_ID,
    mealName: id.startsWith("aa") ? "Breakfast" : "Lunch",
    localDate: "2026-11-12",
    windowEndsAt: "2026-11-12T10:00:00.000Z",
    status: id.startsWith("aa") ? "pending" : "modified",
    scheduleStatus: "scheduled",
    prescription: { items: [] },
    compliance: id.startsWith("aa")
      ? null
      : {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          notes: "Ate out",
          loggedAt: "2026-11-12T08:00:00.000Z",
          loggedItems: [{ name: "Rajma chawal", servingLabel: "1 plate", energyKcal: 640 }],
          loggedTotals: { energyKcal: 640, proteinG: 20, carbsG: 80, fatG: 12 },
        },
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ClientActivityPage (Z12-8)", () => {
  it("shows type segments, Meals · this week card, and frame status chips", async () => {
    render(pageTree());
    expect(await screen.findByTestId("screen-TW-17")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Meals$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Workouts$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /This week/i })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Meals · this week" })).toBeTruthy(),
    );
    expect(
      screen.getByText("Not logged yet", { selector: ".activity-status span" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Changed", { selector: ".activity-status span" }),
    ).toBeTruthy();
  });

  it("renders meal rows from the embedded data with zero per-row meal fetches (TWL-10b)", async () => {
    render(pageTree());
    expect(await screen.findByText(/Lunch · Rajma chawal, 1 plate · 640 kcal/)).toBeTruthy();
    expect(screen.getByText(/Breakfast · 520 kcal planned/)).toBeTruthy();
    expect(screen.getByText("Planned 1,040 kcal a day")).toBeTruthy();
    expect(api.getMealAssignment).not.toHaveBeenCalled();
  });

  it("falls back to one fetch per row only when the server omits the embedded fields", async () => {
    api.listWorkspaceActivity.mockResolvedValue({
      items: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          type: "meal",
          title: "Lunch",
          state: "modified",
          localDate: "2026-11-12",
          occurredAt: "2026-11-12T07:30:00.000Z",
        },
      ],
      nextCursor: null,
    });
    render(pageTree());
    expect(await screen.findByText(/Lunch · Rajma chawal, 1 plate · 640 kcal/)).toBeTruthy();
    expect(api.getMealAssignment).toHaveBeenCalledTimes(1);
  });

  it("opens the meal panel for ?date=&entry= (the web bell's link) and shows the day", async () => {
    render(pageTree("date=2026-11-12&entry=cccccccc-cccc-4ccc-8ccc-cccccccccccc"));
    expect(await screen.findByTestId("activity-drawer")).toBeTruthy();
    await waitFor(() =>
      expect(api.listWorkspaceActivity).toHaveBeenCalledWith(
        REL_ID,
        expect.objectContaining({ occurredFrom: "2026-11-12", occurredTo: "2026-11-12" }),
      ),
    );
    expect(await screen.findByTestId("meal-panel")).toBeTruthy();
  });

  it("marks the client's unread log-edit notification read when its panel opens", async () => {
    const entryId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    api.listNotifications.mockResolvedValue({
      items: [
        {
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          type: "trainer_client_log_edited",
          coachingRelationshipId: REL_ID,
          readAt: null,
          logEdit: { entryId, action: "edited", mealName: "Lunch", mealDate: "2026-11-12" },
        },
      ],
    });
    render(pageTree(`date=2026-11-12&entry=${entryId}`));
    await waitFor(() =>
      expect(api.markNotificationRead).toHaveBeenCalledWith("dddddddd-dddd-4ddd-8ddd-dddddddddddd"),
    );
  });

  it("lists a removed meal log on its day with the Removed tag", async () => {
    api.getActivityFeed.mockResolvedValue({
      events: [
        {
          id: "log_edit:1",
          type: "client_removed",
          summary: "Removed the dinner log",
          occurredAt: "2026-11-12T09:00:00.000Z",
          traineeDisplayName: "Rohan Mehta",
          mealDate: "2026-11-12",
          previousKcal: 1120,
        },
      ],
    });
    render(pageTree("date=2026-11-12"));
    expect(await screen.findByTestId("removed-tag")).toBeTruthy();
    expect(screen.getByText(/Rohan removed their dinner log \(Thu 12 Nov\) · was 1,120 kcal/)).toBeTruthy();
  });

  it("lists a changed set with planned and logged values and opens its workout", async () => {
    const assignmentId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const executionId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    api.listWorkspaceActivity.mockResolvedValue({
      items: [
        {
          id: assignmentId,
          type: "workout",
          title: "Upper body A",
          state: "modified",
          localDate: "2026-11-12",
          occurredAt: "2026-11-12T11:00:00.000Z",
          planVersionId: "99999999-9999-4999-8999-999999999999",
        },
      ],
      nextCursor: null,
    });
    api.getActivityFeed.mockResolvedValue({
      events: [
        {
          id: "set:1",
          type: "workout_set_changed",
          summary: "Dumbbell press, set 2: logged 8 × 12 kg (planned 10 × 12 kg)",
          occurredAt: "2026-11-12T11:05:00.000Z",
          traineeDisplayName: "Rohan Mehta",
          setChange: {
            workoutExecutionId: executionId,
            setExecutionId: "12121212-1212-4212-8212-121212121212",
            assignmentId,
            workoutDayId: "11111111-1111-4111-8111-111111111111",
            localDate: "2026-11-12",
            exerciseName: "Dumbbell press",
            setOrder: 2,
            planned: { reps: 10, load: "12 kg" },
            logged: { reps: 8, load: "12 kg" },
          },
        },
        {
          // A change outside the chosen day stays out of this range.
          id: "set:2",
          type: "workout_set_changed",
          summary: "Squat, set 1",
          occurredAt: "2026-10-01T11:05:00.000Z",
          traineeDisplayName: "Rohan Mehta",
          setChange: {
            workoutExecutionId: executionId,
            setExecutionId: "13131313-1313-4313-8313-131313131313",
            assignmentId,
            workoutDayId: "11111111-1111-4111-8111-111111111111",
            localDate: "2026-10-01",
            exerciseName: "Squat",
            setOrder: 1,
            planned: { reps: 5, load: "60 kg" },
            logged: { reps: 4, load: "60 kg" },
          },
        },
      ],
    });
    api.getWorkoutAssignment.mockResolvedValue({
      id: assignmentId,
      coachingRelationshipId: REL_ID,
      workoutDayName: "Upper body A",
      localDate: "2026-11-12",
      windowEndsAt: "2026-11-12T18:00:00.000Z",
      scheduleStatus: "scheduled",
      workoutDay: { exercises: [] },
      execution: null,
    });
    render(pageTree("type=workout&date=2026-11-12"));
    const row = await screen.findByTestId("activity-set-change-row");
    expect(row.textContent).toContain("Dumbbell press · set 2");
    expect(row.textContent).toContain("Planned 10 × 12 kg");
    expect(row.textContent).toContain("Logged 8 × 12 kg");
    expect(screen.queryByText(/Squat/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /View workout: Dumbbell press, set 2/ }));
    await waitFor(() => expect(api.getWorkoutAssignment).toHaveBeenCalledWith(assignmentId));
  });

  describe("feedback on a changed set", () => {
    const assignmentId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const setExecutionId = "12121212-1212-4212-8212-121212121212";

    beforeEach(() => {
      api.listWorkspaceActivity.mockResolvedValue({
        items: [
          {
            id: assignmentId,
            type: "workout",
            title: "Upper body A",
            state: "modified",
            localDate: "2026-11-12",
            occurredAt: "2026-11-12T11:00:00.000Z",
            planVersionId: "99999999-9999-4999-8999-999999999999",
          },
        ],
        nextCursor: null,
      });
      api.getActivityFeed.mockResolvedValue({
        events: [
          {
            id: `set:${setExecutionId}`,
            type: "workout_set_changed",
            summary: "Dumbbell press, set 2",
            occurredAt: "2026-11-12T11:05:00.000Z",
            traineeDisplayName: "Rohan Mehta",
            setChange: {
              workoutExecutionId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
              setExecutionId,
              assignmentId,
              workoutDayId: "11111111-1111-4111-8111-111111111111",
              localDate: "2026-11-12",
              exerciseName: "Dumbbell press",
              setOrder: 2,
              planned: { reps: 10, load: "12 kg" },
              logged: { reps: 8, load: "12 kg" },
            },
          },
        ],
      });
    });

    async function openForm() {
      render(pageTree("type=workout&date=2026-11-12"));
      await screen.findByTestId("activity-set-change-row");
      fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
      return screen.getByLabelText(/Feedback for Dumbbell press, set 2/);
    }

    it("sends a note shared with the client, anchored to the set, and keeps the row", async () => {
      api.createTrainerNote.mockResolvedValue({});
      const field = await openForm();
      fireEvent.change(field, { target: { value: "  Good call to drop the reps  " } });
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
      await waitFor(() =>
        expect(api.createTrainerNote).toHaveBeenCalledWith(
          REL_ID,
          {
            body: "Good call to drop the reps",
            visibility: "client",
            subjectType: "workout_set",
            subjectId: setExecutionId,
          },
          expect.any(String),
        ),
      );
      expect(await screen.findByText("Feedback sent to the client.")).toBeTruthy();
      expect(screen.getByTestId("activity-set-change-row")).toBeTruthy();
    });

    it("keeps what was typed when the send fails", async () => {
      api.createTrainerNote.mockRejectedValue(new Error("boom"));
      const field = (await openForm()) as HTMLTextAreaElement;
      fireEvent.change(field, { target: { value: "Try 10 next week" } });
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).not.toContain("boom");
      expect((screen.getByLabelText(/Feedback for Dumbbell press, set 2/) as HTMLTextAreaElement).value).toBe(
        "Try 10 next week",
      );
    });

    it("links Adjust plan to the matching session in the plan draft", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.getByRole("link", { name: "Adjust plan" }).getAttribute("href")).toBe(
        `/clients/${REL_ID}/plan?adjust=11111111-1111-4111-8111-111111111111`,
      );
    });

    it("closes without sending anything", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(api.createTrainerNote).not.toHaveBeenCalled();
      expect(screen.getByTestId("activity-set-change-row")).toBeTruthy();
      expect(screen.queryByLabelText(/Feedback for Dumbbell press/)).toBeNull();
    });
  });
});
