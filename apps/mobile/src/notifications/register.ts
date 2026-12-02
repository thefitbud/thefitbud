import type { FitBudApiClient } from "@fitbud/api-client";
import type { DeviceTokenPlatform, DeviceTokenProvider } from "@fitbud/contracts";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { reportError } from "../lib/reportError";
import { clearMealSnoozes } from "./actions";
import { localInstallationId } from "./routing";

/**
 * Device-token registration for push (X4e).
 *
 * Real builds send the Expo push token with `provider: "expo"` (D-W3-2);
 * AUTH_MODE=test sessions, Expo web and a build without an EAS project id keep
 * the synthetic local token so local development never needs push credentials.
 *
 * The push token itself is never logged or returned to callers: it lives only
 * in this module and in the request body.
 */

export type PushRegistration = {
  deviceTokenId: string;
  provider: DeviceTokenProvider;
  installationId: string;
  platform: DeviceTokenPlatform;
};

export type PushRegistrationOutcome =
  | { status: "registered"; registration: PushRegistration }
  | { status: "permission_denied" }
  | { status: "failed" };

type RegisterOptions = {
  /** `true` keeps the synthetic token path (AUTH_MODE=test sessions). */
  testMode?: boolean;
  platform?: DeviceTokenPlatform;
};

type ExpoNotificationsModule = {
  getPermissionsAsync: () => Promise<{
    granted: boolean;
    canAskAgain: boolean;
  }>;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  getExpoPushTokenAsync: (options: {
    projectId: string;
  }) => Promise<{ data: string }>;
  addPushTokenListener: (listener: () => void) => { remove: () => void };
};

/** Loaded lazily: the native module must not be required on Expo web. */
async function loadNotifications(): Promise<ExpoNotificationsModule> {
  return (await import("expo-notifications")) as unknown as ExpoNotificationsModule;
}

/**
 * Android 13+ shows the POST_NOTIFICATIONS prompt (frame 54) only once the app
 * has created a notification channel, so the channels go in first. The
 * permission itself is declared by the expo-notifications plugin already in the
 * build config; nothing native changes here. Loaded lazily like the module.
 */
async function prepareForPermissionPrompt(
  platform: DeviceTokenPlatform,
): Promise<void> {
  if (platform !== "android") return;
  const { ensureAndroidNotificationChannels } = await import("./androidChannels");
  await ensureAndroidNotificationChannels();
}

/**
 * Where a push lands (Z12-47): every Android channel and every iOS category
 * (with its stack summary and the meal buttons) exists before the first push,
 * so a push names its group and stacks with its kind. Once per app run; a
 * failure is reported and the push still shows, ungrouped.
 */
let presentationReady: Promise<void> | null = null;

export function preparePushPresentation(
  platform: DeviceTokenPlatform = defaultPlatform(),
): Promise<void> {
  if (platform === "web") return Promise.resolve();
  presentationReady ??= (async () => {
    try {
      await prepareForPermissionPrompt(platform);
      const { ensureMealNotificationActions } = await import("./nativeActions");
      await ensureMealNotificationActions();
    } catch (err) {
      presentationReady = null; // The next sign-in tries again.
      reportError("push-presentation", err);
    }
  })();
  return presentationReady;
}

export type PushPermissionResult = "granted" | "denied" | "blocked";

/** Told when a screen's own request turns permission on, so the phone registers at once (Z14-6). */
const permissionGrantedListeners = new Set<() => void>();

export function onPushPermissionGranted(listener: () => void): () => void {
  permissionGrantedListeners.add(listener);
  return () => {
    permissionGrantedListeners.delete(listener);
  };
}

/**
 * Ask for notification permission from a screen (the More card, enabling a
 * category). `blocked` means the system will not show a prompt again, so the
 * caller sends the person to phone settings. Never throws; an error reads as
 * `denied`.
 */
export async function requestPushPermission(
  platform: DeviceTokenPlatform = defaultPlatform(),
): Promise<PushPermissionResult> {
  try {
    const notifications = await loadNotifications();
    const current = await notifications.getPermissionsAsync();
    if (current.granted) return "granted";
    if (!current.canAskAgain) return "blocked";
    await prepareForPermissionPrompt(platform);
    const asked = await notifications.requestPermissionsAsync();
    if (asked.granted) {
      for (const listener of [...permissionGrantedListeners]) listener();
      return "granted";
    }
    return "denied";
  } catch (err) {
    reportError("push-permission", err);
    return "denied";
  }
}

/** In-memory only. Never logged, never handed to callers. */
let registeredToken: string | null = null;
let registration: PushRegistration | null = null;
let tokenWatch: { remove: () => void } | null = null;

export function currentPushRegistration(): PushRegistration | null {
  return registration;
}

/** Clears in-memory push state and stops the token watch (sign-out, tests). */
export function resetPushRegistration(): void {
  presentationReady = null;
  tokenWatch?.remove();
  tokenWatch = null;
  registeredToken = null;
  registration = null;
}

function defaultPlatform(): DeviceTokenPlatform {
  return Platform.OS === "android"
    ? "android"
    : Platform.OS === "web"
      ? "web"
      : "ios";
}

/** EAS project id, written into `extra.eas.projectId` by `eas init` (X6/X3). */
export function expoProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: unknown } }
    | undefined;
  const projectId = extra?.eas?.projectId;
  return typeof projectId === "string" && projectId.length > 0
    ? projectId
    : null;
}

/**
 * Stable installation id derived from the push token. Native keeps nothing on
 * disk (D-W2-13), so the Expo token — stable per installation and project — is
 * the only durable installation identity available. Hashed so the token itself
 * never leaves this module in a second field.
 */
export function installationIdForToken(token: string): string {
  let hashA = 0x811c9dc5;
  let hashB = 0x01000193;
  for (let index = 0; index < token.length; index += 1) {
    const code = token.charCodeAt(index);
    hashA = Math.imul(hashA ^ code, 0x01000193) >>> 0;
    hashB = Math.imul(hashB + code, 0x85ebca6b) >>> 0;
  }
  const hex = `${hashA.toString(16).padStart(8, "0")}${hashB
    .toString(16)
    .padStart(8, "0")}`;
  return `expo-${hex}`;
}

function syntheticToken(): string {
  return `local-test-fcm-${localInstallationId()}`;
}

async function sendRegistration(
  api: FitBudApiClient,
  input: {
    token: string;
    provider: DeviceTokenProvider;
    platform: DeviceTokenPlatform;
    installationId: string;
  },
): Promise<PushRegistrationOutcome> {
  try {
    const result = await api.registerDeviceToken({
      provider: input.provider,
      platform: input.platform,
      token: input.token,
      installationId: input.installationId,
    });
    registeredToken = input.token;
    registration = {
      deviceTokenId: result.deviceToken.id,
      provider: input.provider,
      installationId: input.installationId,
      platform: input.platform,
    };
    return { status: "registered", registration };
  } catch (err) {
    // Stage tag only; reportError scrubs, and no token or email is attached.
    reportError("push-registration-send", err);
    return { status: "failed" };
  }
}

/**
 * Register the device for push. Safe to call on every `/me`: the POST is
 * idempotent server-side (one row per user and installation), and every call
 * re-sends the token, which refreshes `lastSeenAt`. A token held by another
 * user is reassigned to the caller by the API (D-W3-9), so there is no refusal
 * to remember.
 */
export async function registerDeviceTokenForPush(
  api: FitBudApiClient,
  options: RegisterOptions = {},
): Promise<PushRegistrationOutcome> {
  const platform = options.platform ?? defaultPlatform();
  if (platform !== "web") void preparePushPresentation(platform);

  if (options.testMode || platform === "web") {
    return sendRegistration(api, {
      token: syntheticToken(),
      provider: "fcm",
      platform,
      installationId: localInstallationId(),
    });
  }

  const projectId = expoProjectId();
  if (!projectId) {
    // No `eas init` yet (X6/X3): keep the synthetic path instead of failing.
    return sendRegistration(api, {
      token: syntheticToken(),
      provider: "fcm",
      platform,
      installationId: localInstallationId(),
    });
  }

  let token: string;
  // Which step threw, so the report says "permission" or "token" (MFX-12).
  let stage: "permission" | "token" = "permission";
  try {
    const notifications = await loadNotifications();
    const current = await notifications.getPermissionsAsync();
    if (!current.granted) {
      if (!current.canAskAgain) return { status: "permission_denied" };
      await prepareForPermissionPrompt(platform);
      const asked = await notifications.requestPermissionsAsync();
      if (!asked.granted) return { status: "permission_denied" };
    }
    stage = "token";
    const result = await notifications.getExpoPushTokenAsync({ projectId });
    token = result.data;
  } catch (err) {
    // Permission or token lookup failed (no dev build, no network, simulator).
    reportError(`push-registration-${stage}`, err);
    return { status: "failed" };
  }
  if (!token) return { status: "failed" };

  return sendRegistration(api, {
    token,
    provider: "expo",
    platform,
    installationId: installationIdForToken(token),
  });
}

/**
 * Re-register once when the device push token changes. Returns a stop function;
 * calling it twice is safe.
 */
export async function watchPushTokenChanges(
  api: FitBudApiClient,
  options: RegisterOptions = {},
): Promise<() => void> {
  if (options.testMode || defaultPlatform() === "web" || !expoProjectId()) {
    return () => undefined;
  }
  if (tokenWatch) return () => resetTokenWatch();
  let notifications: ExpoNotificationsModule;
  try {
    notifications = await loadNotifications();
  } catch {
    return () => undefined;
  }
  let inFlight = false;
  tokenWatch = notifications.addPushTokenListener(() => {
    if (inFlight) return;
    inFlight = true;
    void (async () => {
      try {
        const projectId = expoProjectId();
        if (!projectId) return;
        const next = await notifications.getExpoPushTokenAsync({ projectId });
        // One re-register per distinct token.
        if (!next.data || next.data === registeredToken) return;
        const previous = registeredToken;
        const outcome = await sendRegistration(api, {
          token: next.data,
          provider: "expo",
          platform: options.platform ?? defaultPlatform(),
          installationId: installationIdForToken(next.data),
        });
        if (outcome.status === "registered" && previous) {
          // Best-effort: the rotated-out token can never be delivered to. A
          // by-token revoke is not idempotent (X4k): once sign-out has parked
          // the row on a sentinel, a replayed DELETE answers 404
          // DEVICE_TOKEN_NOT_FOUND. That is expected, hence the swallow.
          await api.revokeDeviceToken({ token: previous }).catch(() => undefined);
        }
      } catch {
        // Best-effort: the next token change or sign-in retries.
      } finally {
        inFlight = false;
      }
    })();
  });
  return () => resetTokenWatch();
}

function resetTokenWatch(): void {
  tokenWatch?.remove();
  tokenWatch = null;
}

/**
 * Unregister this installation's device token. Best-effort: never throws, so it
 * can never block sign-out.
 */
export async function unregisterDeviceTokenForPush(
  api: FitBudApiClient,
  installationId?: string,
): Promise<boolean> {
  const id = installationId ?? registration?.installationId;
  resetPushRegistration();
  if (!id) return false;
  try {
    const result = await api.revokeDeviceToken({ installationId: id });
    return result.revoked > 0;
  } catch {
    return false;
  }
}

/** Best-effort: a failure is reported and never blocks sign-out. */
async function cancelLocalMealReminders(): Promise<void> {
  if (defaultPlatform() === "web") return;
  try {
    const { cancelMealSnoozeReminders } = await import("./nativeActions");
    await cancelMealSnoozeReminders();
  } catch (err) {
    reportError("push-signout-reminders", err);
  }
}

/**
 * Sign-out teardown, the one path the provider takes. The module singletons
 * (the registered token and registration), the meal snooze record and the
 * scheduled meal snooze reminders are cleared unconditionally, so no state of the signed-out user can reach the next
 * session in the same app run; the revoke is best-effort on top of that and
 * only runs when there is something to revoke and a client to revoke with.
 */
export function signOutPushRegistration(input: {
  installationId?: string | null;
  /** A client holding the pre-sign-out token and role, or null if unusable. */
  client: FitBudApiClient | null;
}): void {
  const installationId = input.installationId ?? registration?.installationId;
  resetPushRegistration();
  clearMealSnoozes();
  void cancelLocalMealReminders();
  if (!installationId || !input.client) return;
  void unregisterDeviceTokenForPush(input.client, installationId);
}

/**
 * Handle a notification open: return a deep link for navigation.
 * Callers must refetch domain state after routing — payload is not authoritative.
 */
export { deepLinkFromNotificationPayload } from "./routing";
