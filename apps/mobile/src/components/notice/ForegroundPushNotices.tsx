import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { useAuth } from "../../auth/AuthProvider";
import { isCaptureModeEnabled } from "../../dev/captureBridge";
import { setInAppBannerRole } from "../../notifications/foregroundHandler";
import { useNoticeQueue } from "./NoticeContext";
import {
  bindForegroundPushes,
  createForegroundPushHandler,
  type ForegroundPushContext,
  type ReceivedNotificationsModule,
} from "./foregroundPush";

/**
 * Mounted once inside `NoticeHost` (AppRouter). Turns pushes received while
 * the app is open into banners for the signed-in role, and clears the queue
 * when the user or the role changes, so nothing from one session shows in the
 * next.
 */
export function ForegroundPushNotices({
  load = () => import("expo-notifications") as unknown as Promise<ReceivedNotificationsModule>,
}: {
  load?: () => Promise<ReceivedNotificationsModule>;
}): null {
  const queue = useNoticeQueue();
  const { api, me, selectedRole, route, handleNotificationOpen } = useAuth();
  const coachName =
    route.name === "trainee_shell" ? route.relationship.trainerDisplayName?.trim() || null : null;

  const userId = me?.userId ?? null;
  const contextRef = useRef<ForegroundPushContext>({
    api,
    role: selectedRole,
    userId,
    coachName,
    openPayload: handleNotificationOpen,
  });
  contextRef.current = {
    api,
    role: selectedRole,
    userId,
    coachName,
    openPayload: handleNotificationOpen,
  };

  useEffect(() => {
    queue?.reset();
  }, [queue, userId, selectedRole]);

  // Pushes for this role show as our banner; the system one stays down for them.
  const bannerRole = queue && userId ? selectedRole : null;
  useEffect(() => {
    setInAppBannerRole(bannerRole);
    return () => setInAppBannerRole(null);
  }, [bannerRole]);

  // Banners still waiting when the person leaves are not shown on their return.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background") queue?.clearBanners();
    });
    return () => subscription.remove();
  }, [queue]);

  useEffect(() => {
    if (!queue) return undefined;
    const handle = createForegroundPushHandler(queue, () => contextRef.current);
    // Screen-capture builds only (Expo web QA, EXPO_PUBLIC_SCREEN_CAPTURE=1): a
    // received push handed to the same handler, since web has no push delivery.
    const g = globalThis as typeof globalThis & {
      __fitbudReceivePush?: (data: unknown) => Promise<void>;
    };
    if (isCaptureModeEnabled()) g.__fitbudReceivePush = handle;
    const stop =
      Platform.OS === "web"
        ? () => undefined
        : bindForegroundPushes(load, (data) => {
            void handle(data);
          });
    return () => {
      stop();
      if (g.__fitbudReceivePush === handle) delete g.__fitbudReceivePush;
    };
    // `load` is a module loader; binding once per queue is enough.
  }, [queue]);

  return null;
}
