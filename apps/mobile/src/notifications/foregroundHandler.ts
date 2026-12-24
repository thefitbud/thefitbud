import * as Notifications from "expo-notifications";
import { pushPayloadSchema, type Role } from "@fitbud/contracts";
import { notificationAudience } from "./routing";

/** The signed-in role whose pushes the app shows as its own banner; null when none. */
let inAppBannerRole: Role | null = null;

/** Set by `ForegroundPushNotices` while it is showing pushes. */
export function setInAppBannerRole(role: Role | null): void {
  inAppBannerRole = role;
}

/** The app's own banner shows this push (the same test as `bannerForPush`). */
function hasInAppBanner(data: unknown): boolean {
  if (!inAppBannerRole) return false;
  const parsed = pushPayloadSchema.safeParse(data);
  return parsed.success && notificationAudience(parsed.data.notificationType) === inAppBannerRole;
}

/**
 * A push that arrives while the app is open (Z14-6, diagnosis #10): shown once,
 * as the app's own banner when it has one, otherwise as the system banner;
 * never both and never dropped. Reminders and coach reminders play a sound; the
 * daily summary is silent.
 */
export function foregroundPresentation(data: unknown): {
  shouldShowAlert: boolean;
  shouldShowBanner: boolean;
  shouldShowList: boolean;
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
} {
  // The API sends `notificationType`; `type` is the older key (MFX-12).
  const read = (key: string): unknown =>
    data && typeof data === "object" && key in data
      ? (data as Record<string, unknown>)[key]
      : undefined;
  const type = read("notificationType") ?? read("type");
  const system = !hasInAppBanner(data);
  return {
    shouldShowAlert: system,
    shouldShowBanner: system,
    shouldShowList: true,
    shouldPlaySound: type !== "daily_summary",
    shouldSetBadge: false,
  };
}

let installed = false;

/** Set once at startup (App.tsx). Safe to call again. */
export function installForegroundNotificationHandler(): void {
  if (installed) return;
  installed = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) =>
      foregroundPresentation(notification.request.content.data),
  });
}
