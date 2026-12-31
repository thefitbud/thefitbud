import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

type Listener = (response: unknown) => void;
const listeners: Listener[] = [];
const setNotificationCategoryAsync = vi.fn(async () => undefined);
const reportError = vi.hoisted(() => vi.fn());
vi.mock("../lib/reportError", () => ({ reportError }));
vi.mock("expo-notifications", () => ({
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  setNotificationCategoryAsync,
  addNotificationResponseReceivedListener: (listener: Listener) => {
    listeners.push(listener);
    return { remove: () => undefined };
  },
  scheduleNotificationAsync: vi.fn(async () => "id"),
  getAllScheduledNotificationsAsync: async () => [],
  cancelScheduledNotificationAsync: vi.fn(async () => undefined),
  getPresentedNotificationsAsync: async () => [],
  dismissNotificationAsync: vi.fn(async () => undefined),
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

const MEAL_ID = "44444444-4444-4444-8444-444444444444";
const SERVER_MEAL_PUSH = {
  notificationType: "meal_reminder",
  domainEntityType: "meal_assignment",
  domainEntityId: MEAL_ID,
};

function response(actionIdentifier: string, data: Record<string, unknown>) {
  return {
    actionIdentifier,
    notification: { request: { content: { title: "Dinner is due", data } } },
  };
}

describe("Android notification categories (FITBUD-MOBILE-1)", () => {
  beforeEach(() => {
    vi.resetModules();
    listeners.length = 0;
    setNotificationCategoryAsync.mockReset();
    setNotificationCategoryAsync.mockResolvedValue(undefined);
    reportError.mockReset();
  });

  async function load() {
    return import("./nativeActions");
  }

  it("registers only the meal category, with Open and Snooze, and attaches the listener", async () => {
    const { ensureMealNotificationActions, subscribeMealNotificationResponses } = await load();
    await ensureMealNotificationActions();

    expect(setNotificationCategoryAsync).toHaveBeenCalledTimes(1);
    const meal = setNotificationCategoryAsync.mock.calls[0] as unknown as [
      string,
      Array<{ identifier: string }>,
      { categorySummaryFormat: string },
    ];
    expect(meal[0]).toBe("meal_actions");
    expect(meal[1].map((action) => action.identifier)).toEqual(["meal_open", "meal_snooze_30"]);
    expect(listeners).toHaveLength(1);

    const events: unknown[] = [];
    subscribeMealNotificationResponses((event) => events.push(event));
    listeners[0]!(response("meal_open", SERVER_MEAL_PUSH));
    listeners[0]!(response("meal_snooze_30", SERVER_MEAL_PUSH));
    expect(events).toEqual([
      { kind: "open", mealAssignmentId: MEAL_ID },
      { kind: "snooze", mealAssignmentId: MEAL_ID },
    ]);

    setNotificationCategoryAsync.mockClear();
    await ensureMealNotificationActions();
    expect(setNotificationCategoryAsync).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(1);
  });

  it("still attaches the listener when category registration rejects", async () => {
    const failure = new Error(
      "Invalid arguments provided for notification category. Must provide at least one action.",
    );
    setNotificationCategoryAsync.mockRejectedValueOnce(failure);
    const { ensureMealNotificationActions, subscribeMealNotificationResponses } = await load();

    await expect(ensureMealNotificationActions()).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith("notification-categories", failure);
    expect(listeners).toHaveLength(1);

    const events: unknown[] = [];
    subscribeMealNotificationResponses((event) => events.push(event));
    listeners[0]!(response("meal_open", SERVER_MEAL_PUSH));
    expect(events).toEqual([{ kind: "open", mealAssignmentId: MEAL_ID }]);
  });
});
