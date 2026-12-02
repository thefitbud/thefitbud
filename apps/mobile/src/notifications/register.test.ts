import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  NativeModules: {},
}));

const EXPO_TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
const ROTATED_TOKEN = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]";
let pushListeners: Array<() => void> = [];

const expoConfig: {
  extra?: { eas?: { projectId?: string } };
} = { extra: { eas: { projectId: "proj-1" } } };
vi.mock("expo-constants", () => ({
  default: {
    get expoConfig() {
      return expoConfig;
    },
  },
}));

const notificationsMock = {
  getPermissionsAsync: vi.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true })),
  getExpoPushTokenAsync: vi.fn(async () => ({ data: EXPO_TOKEN })),
  addPushTokenListener: vi.fn((listener: () => void) => {
    pushListeners.push(listener);
    return {
      // Honest mock: remove really detaches, as expo-notifications does.
      remove: () => {
        pushListeners = pushListeners.filter((item) => item !== listener);
      },
    };
  }),
};
vi.mock("expo-notifications", () => notificationsMock);

const reportErrorMock = vi.hoisted(() => vi.fn());
vi.mock("../lib/reportError", () => ({ reportError: reportErrorMock }));

const ensureChannels = vi.fn(async () => undefined);
vi.mock("./androidChannels", () => ({
  ensureAndroidNotificationChannels: ensureChannels,
}));

const ensureCategories = vi.fn(async () => undefined);
const cancelMealSnoozeReminders = vi.fn(async () => undefined);
vi.mock("./nativeActions", () => ({
  ensureMealNotificationActions: ensureCategories,
  cancelMealSnoozeReminders,
}));

import {
  preparePushPresentation,
  requestPushPermission,
  currentPushRegistration,
  installationIdForToken,
  registerDeviceTokenForPush,
  resetPushRegistration,
  signOutPushRegistration,
  unregisterDeviceTokenForPush,
  watchPushTokenChanges,
} from "./register";
import { localInstallationId } from "./routing";
import { isMealSnoozed, snoozeMeal } from "./actions";

type RegisterCall = {
  provider: string;
  platform: string;
  token: string;
  installationId: string;
};

function fakeApi(
  overrides: {
    register?: (body: RegisterCall) => Promise<{ deviceToken: { id: string } }>;
  } = {},
) {
  const registerDeviceToken = vi.fn(
    overrides.register ??
      (async () => ({ deviceToken: { id: "dt-1" } })),
  );
  const revokeDeviceToken = vi.fn(async () => ({ revoked: 1 }));
  return {
    registerDeviceToken,
    revokeDeviceToken,
    calls: () => registerDeviceToken.mock.calls.map(([body]) => body),
    // The mobile code only uses these two methods of the client.
    client: { registerDeviceToken, revokeDeviceToken } as never,
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Shaped like `ApiClientError`: the client throws `status` plus `code`. */
class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

beforeEach(() => {
  reportErrorMock.mockClear();
  resetPushRegistration();
  pushListeners = [];
  expoConfig.extra = { eas: { projectId: "proj-1" } };
  notificationsMock.getPermissionsAsync.mockResolvedValue({
    granted: true,
    canAskAgain: true,
  });
  notificationsMock.requestPermissionsAsync.mockResolvedValue({ granted: true });
  notificationsMock.getExpoPushTokenAsync.mockResolvedValue({ data: EXPO_TOKEN });
  notificationsMock.getPermissionsAsync.mockClear();
  notificationsMock.requestPermissionsAsync.mockClear();
  notificationsMock.getExpoPushTokenAsync.mockClear();
  notificationsMock.addPushTokenListener.mockClear();
});

afterEach(() => {
  resetPushRegistration();
});

describe("registerDeviceTokenForPush", () => {
  it("registers the Expo token with provider expo and a stable installation id", async () => {
    const api = fakeApi();
    const outcome = await registerDeviceTokenForPush(api.client);

    expect(outcome).toEqual({
      status: "registered",
      registration: {
        deviceTokenId: "dt-1",
        provider: "expo",
        installationId: installationIdForToken(EXPO_TOKEN),
        platform: "ios",
      },
    });
    expect(api.calls()).toEqual([
      {
        provider: "expo",
        platform: "ios",
        token: EXPO_TOKEN,
        installationId: installationIdForToken(EXPO_TOKEN),
      },
    ]);
    expect(currentPushRegistration()?.provider).toBe("expo");
  });

  it("derives the installation id from the token, stably and without the token in it", () => {
    const id = installationIdForToken(EXPO_TOKEN);
    expect(id).toBe(installationIdForToken(EXPO_TOKEN));
    expect(id).not.toBe(installationIdForToken(ROTATED_TOKEN));
    expect(id).toMatch(/^expo-[0-9a-f]{16}$/);
    expect(id.length).toBeLessThanOrEqual(128);
    expect(EXPO_TOKEN).not.toContain(id);
    expect(id).not.toContain("aaaaaaaa");
  });

  it("asks for permission only when it is not granted yet", async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
    });
    const api = fakeApi();

    const outcome = await registerDeviceTokenForPush(api.client);

    expect(notificationsMock.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("registered");
  });

  it("registers nothing and reports no error when permission is denied", async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
    });
    notificationsMock.requestPermissionsAsync.mockResolvedValue({
      granted: false,
    });
    const api = fakeApi();

    const outcome = await registerDeviceTokenForPush(api.client);

    expect(outcome).toEqual({ status: "permission_denied" });
    expect(api.registerDeviceToken).not.toHaveBeenCalled();
    expect(notificationsMock.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(currentPushRegistration()).toBeNull();
  });

  it("does not prompt again when permission is denied for good", async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    });
    const api = fakeApi();

    const outcome = await registerDeviceTokenForPush(api.client);

    expect(outcome).toEqual({ status: "permission_denied" });
    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("keeps the synthetic token in test mode, without touching expo-notifications", async () => {
    const api = fakeApi();

    const outcome = await registerDeviceTokenForPush(api.client, {
      testMode: true,
    });

    expect(outcome.status).toBe("registered");
    expect(api.calls()).toEqual([
      {
        provider: "fcm",
        platform: "ios",
        token: `local-test-fcm-${localInstallationId()}`,
        installationId: localInstallationId(),
      },
    ]);
    expect(notificationsMock.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it("keeps the synthetic token when the build has no EAS project id", async () => {
    expoConfig.extra = {};
    const api = fakeApi();

    const outcome = await registerDeviceTokenForPush(api.client);

    expect(outcome.status).toBe("registered");
    expect(api.calls()[0]?.provider).toBe("fcm");
    expect(notificationsMock.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it("reports other failures as failed and stays retryable", async () => {
    const api = fakeApi({
      register: async () => {
        throw new ApiError(503, "INTERNAL");
      },
    });

    expect(await registerDeviceTokenForPush(api.client)).toEqual({
      status: "failed",
    });
    expect(await registerDeviceTokenForPush(api.client)).toEqual({
      status: "failed",
    });
    expect(api.registerDeviceToken).toHaveBeenCalledTimes(2);
  });

  it("keeps an unrelated 403 retryable", async () => {
    const api = fakeApi({
      register: async () => {
        throw new ApiError(403, "FORBIDDEN_ROLE");
      },
    });

    expect(await registerDeviceTokenForPush(api.client)).toEqual({
      status: "failed",
    });
    expect(await registerDeviceTokenForPush(api.client)).toEqual({
      status: "failed",
    });
    expect(api.registerDeviceToken).toHaveBeenCalledTimes(2);
  });

  it("reports failed when the Expo token lookup throws", async () => {
    notificationsMock.getExpoPushTokenAsync.mockRejectedValue(
      new Error("no dev build"),
    );
    const api = fakeApi();

    expect(await registerDeviceTokenForPush(api.client)).toEqual({
      status: "failed",
    });
    expect(api.registerDeviceToken).not.toHaveBeenCalled();
    expect(reportErrorMock).toHaveBeenCalledWith("push-registration-token", expect.any(Error));
  });

  it("reports a permission lookup failure with the permission stage", async () => {
    notificationsMock.getPermissionsAsync.mockRejectedValueOnce(new Error("no module"));
    expect(await registerDeviceTokenForPush(fakeApi().client)).toEqual({ status: "failed" });
    expect(reportErrorMock).toHaveBeenCalledWith("push-registration-permission", expect.any(Error));
  });

  it("reports a failed token send with the send stage", async () => {
    const api = fakeApi({ register: async () => Promise.reject(new Error("boom")) });
    expect(await registerDeviceTokenForPush(api.client)).toEqual({ status: "failed" });
    expect(reportErrorMock).toHaveBeenCalledWith("push-registration-send", expect.any(Error));
  });
});

describe("watchPushTokenChanges", () => {
  it("re-registers once when the token changes and revokes the old token", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);
    const stop = await watchPushTokenChanges(api.client);
    expect(pushListeners).toHaveLength(1);

    notificationsMock.getExpoPushTokenAsync.mockResolvedValue({
      data: ROTATED_TOKEN,
    });
    pushListeners[0]!();
    await flush();

    expect(api.calls()).toEqual([
      {
        provider: "expo",
        platform: "ios",
        token: EXPO_TOKEN,
        installationId: installationIdForToken(EXPO_TOKEN),
      },
      {
        provider: "expo",
        platform: "ios",
        token: ROTATED_TOKEN,
        installationId: installationIdForToken(ROTATED_TOKEN),
      },
    ]);
    expect(api.revokeDeviceToken).toHaveBeenCalledWith({ token: EXPO_TOKEN });
    expect(currentPushRegistration()?.installationId).toBe(
      installationIdForToken(ROTATED_TOKEN),
    );
    stop();
  });

  it("does not re-register when the token is unchanged", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);
    const stop = await watchPushTokenChanges(api.client);

    pushListeners[0]!();
    await flush();
    pushListeners[0]!();
    await flush();

    expect(api.registerDeviceToken).toHaveBeenCalledTimes(1);
    expect(api.revokeDeviceToken).not.toHaveBeenCalled();
    stop();
  });

  it("registers one listener however often it is started", async () => {
    const api = fakeApi();
    await watchPushTokenChanges(api.client);
    await watchPushTokenChanges(api.client);

    expect(notificationsMock.addPushTokenListener).toHaveBeenCalledTimes(1);
  });

  it("watches nothing in test mode", async () => {
    const api = fakeApi();
    const stop = await watchPushTokenChanges(api.client, { testMode: true });

    expect(notificationsMock.addPushTokenListener).not.toHaveBeenCalled();
    expect(stop).toBeTypeOf("function");
    stop();
  });
});

describe("unregisterDeviceTokenForPush", () => {
  it("revokes the registered installation and clears local state", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);

    const revoked = await unregisterDeviceTokenForPush(api.client);

    expect(revoked).toBe(true);
    expect(api.revokeDeviceToken).toHaveBeenCalledWith({
      installationId: installationIdForToken(EXPO_TOKEN),
    });
    expect(currentPushRegistration()).toBeNull();
  });

  it("uses the installation id it is given", async () => {
    const api = fakeApi();

    await unregisterDeviceTokenForPush(api.client, localInstallationId());

    expect(api.revokeDeviceToken).toHaveBeenCalledWith({
      installationId: localInstallationId(),
    });
  });

  it("swallows a failed revoke so sign-out is never blocked", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);
    api.revokeDeviceToken.mockRejectedValue(
      new ApiError(404, "DEVICE_TOKEN_NOT_FOUND"),
    );

    await expect(unregisterDeviceTokenForPush(api.client)).resolves.toBe(false);
    expect(currentPushRegistration()).toBeNull();
  });

  it("does nothing when nothing is registered", async () => {
    const api = fakeApi();

    expect(await unregisterDeviceTokenForPush(api.client)).toBe(false);
    expect(api.revokeDeviceToken).not.toHaveBeenCalled();
  });

});

describe("signOutPushRegistration", () => {
  it("revokes the installation and clears state on the provider's path", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);

    signOutPushRegistration({
      installationId: installationIdForToken(EXPO_TOKEN),
      client: api.client,
    });
    await flush();

    expect(api.revokeDeviceToken).toHaveBeenCalledWith({
      installationId: installationIdForToken(EXPO_TOKEN),
    });
    expect(currentPushRegistration()).toBeNull();
  });

  it("falls back to the registered installation id", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);

    signOutPushRegistration({ installationId: null, client: api.client });
    await flush();

    expect(api.revokeDeviceToken).toHaveBeenCalledWith({
      installationId: installationIdForToken(EXPO_TOKEN),
    });
  });

  /**
   * With no installation id and no usable access token, sign-out takes the
   * no-revoke path. It must still clear the module state, or the next user in
   * the same app run would inherit the signed-out user's registration.
   */
  it("clears the registration even when it cannot revoke anything", async () => {
    const api = fakeApi();
    expect((await registerDeviceTokenForPush(api.client)).status).toBe(
      "registered",
    );
    expect(currentPushRegistration()).not.toBeNull();

    // Exactly what AuthProvider.signOut passes with no registration and no
    // usable access token.
    signOutPushRegistration({ installationId: null, client: null });
    await flush();

    expect(api.revokeDeviceToken).not.toHaveBeenCalled();
    expect(currentPushRegistration()).toBeNull();
    expect((await registerDeviceTokenForPush(api.client)).status).toBe(
      "registered",
    );
    expect(api.registerDeviceToken).toHaveBeenCalledTimes(2);
  });

  /**
   * Z12-47 review: a snoozed meal reminder must not outlive the session, or the
   * next person signed in on this phone sees the first trainee's meal title
   * and can open their assignment.
   */
  it("cancels the scheduled meal reminders and clears the snooze record", async () => {
    const mealId = "44444444-4444-4444-8444-444444444444";
    cancelMealSnoozeReminders.mockClear();
    expect(snoozeMeal(mealId).ok).toBe(true);
    expect(isMealSnoozed(mealId)).toBe(true);

    signOutPushRegistration({ installationId: null, client: null });
    await flush();

    expect(cancelMealSnoozeReminders).toHaveBeenCalledTimes(1);
    expect(isMealSnoozed(mealId)).toBe(false);
  });

  it("stops the token watch so a rotation cannot re-register the signed-out user", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client);
    await watchPushTokenChanges(api.client);

    expect(pushListeners).toHaveLength(1);

    signOutPushRegistration({ installationId: null, client: null });
    await flush();

    // The listener is detached, so a later rotation cannot reach the API with
    // the signed-out user's session.
    expect(pushListeners).toHaveLength(0);
    expect(api.registerDeviceToken).toHaveBeenCalledTimes(1);
  });
});

describe("Android 13 notification permission", () => {
  beforeEach(() => {
    ensureChannels.mockClear();
    notificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
    });
  });

  it("creates the channels before the system prompt on Android", async () => {
    const order: string[] = [];
    ensureChannels.mockImplementationOnce(async () => {
      order.push("channels");
    });
    notificationsMock.requestPermissionsAsync.mockImplementationOnce(async () => {
      order.push("prompt");
      return { granted: true };
    });
    expect(await requestPushPermission("android")).toBe("granted");
    expect(order).toEqual(["channels", "prompt"]);
  });

  it("does the same on the registration path", async () => {
    const api = fakeApi();
    const outcome = await registerDeviceTokenForPush(api.client, {
      platform: "android",
    });
    expect(outcome.status).toBe("registered");
    // Once for the prompt, once for push presentation (Z12-47); both idempotent.
    expect(ensureChannels).toHaveBeenCalled();
    expect(notificationsMock.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("does not touch channels on iOS", async () => {
    await requestPushPermission("ios");
    expect(ensureChannels).not.toHaveBeenCalled();
    expect(notificationsMock.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("reports denied when the person taps Don't allow", async () => {
    notificationsMock.requestPermissionsAsync.mockResolvedValueOnce({
      granted: false,
    });
    expect(await requestPushPermission("android")).toBe("denied");
  });

  it("reports blocked, without prompting, when the system will not ask again", async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    });
    expect(await requestPushPermission("android")).toBe("blocked");
    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("reports granted without prompting when already allowed", async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    });
    expect(await requestPushPermission("android")).toBe("granted");
    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe("push presentation (Z12-47)", () => {
  beforeEach(() => {
    resetPushRegistration();
    ensureChannels.mockClear();
    ensureCategories.mockClear();
  });

  it("creates the Android channels and the categories once per session", async () => {
    await preparePushPresentation("android");
    await preparePushPresentation("android");
    expect(ensureChannels).toHaveBeenCalledTimes(1);
    expect(ensureCategories).toHaveBeenCalledTimes(1);
  });

  it("registers the iOS categories without touching Android channels", async () => {
    await preparePushPresentation("ios");
    expect(ensureChannels).not.toHaveBeenCalled();
    expect(ensureCategories).toHaveBeenCalledTimes(1);
  });

  it("does nothing on web", async () => {
    await preparePushPresentation("web");
    expect(ensureCategories).not.toHaveBeenCalled();
  });

  it("runs on the registration path before the token is sent", async () => {
    const api = fakeApi();
    await registerDeviceTokenForPush(api.client, { platform: "ios" });
    expect(ensureCategories).toHaveBeenCalledTimes(1);
  });
});
