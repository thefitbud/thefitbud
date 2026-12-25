import { describe, expect, it, vi } from "vitest";

const setNotificationHandler = vi.fn();
vi.mock("expo-notifications", () => ({ setNotificationHandler }));

const { foregroundPresentation, installForegroundNotificationHandler, setInAppBannerRole } =
  await import("./foregroundHandler");

describe("foreground notification handler (Z14-6)", () => {
  it("shows a banner and a sound for a reminder pushed while the app is open", () => {
    expect(foregroundPresentation({ type: "meal_reminder" })).toMatchObject({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
    });
    expect(foregroundPresentation({ type: "activity_nudge" }).shouldPlaySound).toBe(true);
  });

  it("shows the daily summary silently, and still shows a push with no data", () => {
    expect(foregroundPresentation({ type: "daily_summary" })).toMatchObject({
      shouldShowBanner: true,
      shouldPlaySound: false,
    });
    expect(foregroundPresentation(undefined).shouldShowBanner).toBe(true);
  });

  it("reads the API's notificationType key (MFX-12)", () => {
    expect(foregroundPresentation({ notificationType: "daily_summary" })).toMatchObject({
      shouldShowBanner: true,
      shouldPlaySound: false,
    });
    expect(foregroundPresentation({ notificationType: "meal_reminder" })).toMatchObject({
      shouldShowBanner: true,
      shouldPlaySound: true,
    });
  });

  it("a push the app shows as its own banner gets no system banner as well", () => {
    const push = {
      notificationId: "11111111-1111-4111-8111-111111111111",
      notificationType: "meal_reminder",
      domainEntityType: "meal_assignment",
      domainEntityId: "22222222-2222-4222-8222-222222222222",
      createdAt: "2026-12-24T08:00:00.000Z",
    };
    // No in-app banner bound yet (signed out, role not picked): the system one shows.
    expect(foregroundPresentation(push).shouldShowAlert).toBe(true);
    setInAppBannerRole("trainee");
    expect(foregroundPresentation(push)).toMatchObject({
      shouldShowAlert: false,
      shouldShowBanner: false,
      shouldPlaySound: true,
    });
    // The other role's push, and the phone's own reminder, are not shown in the app.
    expect(
      foregroundPresentation({ ...push, notificationType: "trainer_ask_coach" }).shouldShowAlert,
    ).toBe(true);
    expect(foregroundPresentation({ mealAssignmentId: "m-1" }).shouldShowAlert).toBe(true);
    setInAppBannerRole(null);
  });

  it("installs once and answers through the same rule", async () => {
    installForegroundNotificationHandler();
    installForegroundNotificationHandler();
    expect(setNotificationHandler).toHaveBeenCalledTimes(1);
    const { handleNotification } = setNotificationHandler.mock.calls[0]![0] as {
      handleNotification: (n: unknown) => Promise<{ shouldPlaySound: boolean }>;
    };
    const result = await handleNotification({
      request: { content: { data: { type: "daily_summary" } } },
    });
    expect(result.shouldPlaySound).toBe(false);
  });
});
