import { useCallback, useEffect } from "react";
import { AppState } from "react-native";
import { useAuth } from "../../auth/AuthProvider";
import { isStepsEnabled } from "../../lib/config";
import {
  cameToForeground,
  stepsSyncController,
  useStepsSyncStatus,
  type StepsSyncStatus,
} from "../../lib/health";
import { useConfig } from "../../providers/ConfigProvider";

/** The signed-in trainee's sync, or no `userId` for anyone else. */
function useStepsRequest() {
  const { api, me, selectedRole } = useAuth();
  const { config } = useConfig();
  const userId = selectedRole === "trainee" ? (me?.userId ?? null) : null;
  const timeZone = me?.timezone ?? "UTC";
  const trigger = isStepsEnabled(config) ? "auto" : "quiet";
  const sync = useCallback(() => {
    if (userId) void stepsSyncController.sync({ userId, api, timeZone, trigger });
  }, [api, userId, timeZone, trigger]);
  return { api, userId, timeZone, trigger, sync } as const;
}

/**
 * Keeps the server's step totals current from Apple Health / Health Connect
 * (Z9-9): syncs the last seven days, or up to 30 after a longer gap
 * (D-MFX1-27), once per app start and each time the app returns to the
 * foreground. Runs in the trainee shell, so it does not matter
 * which screen is open. `active` is false once coaching has ended.
 *
 * A phone that already shares its steps always syncs. The `steps_enabled` flag
 * only decides whether a background run may show the permission prompt (once;
 * after a denial it stops asking). With the flag off, the trainee connects from
 * the Steps screen, and that connection keeps working on later days
 * (D-MFX1-22).
 *
 * Off when the signed-in role is not a trainee. On web and in builds without
 * the native modules it finds steps unavailable and never prompts.
 */
export function useStepsBackgroundSync(active: boolean): void {
  const { api, userId, timeZone, trigger, sync } = useStepsRequest();
  useEffect(() => {
    if (!active || !userId) return undefined;
    void stepsSyncController.syncOnLaunch({ userId, api, timeZone, trigger });
    let previous: string | null = AppState.currentState;
    const subscription = AppState.addEventListener?.("change", (next) => {
      if (cameToForeground(previous, next)) sync();
      previous = next;
    });
    return () => subscription?.remove();
  }, [active, userId, api, timeZone, trigger, sync]);
}

/**
 * The sync as Today uses it: its status, and `sync` for a pull to refresh.
 * Today's Steps tile reads the server (D-W9-3), so it reads again whenever
 * `status` settles: the phone's totals reach the server after Today has asked.
 */
export function useStepsSync(): { status: StepsSyncStatus; sync: () => void } {
  const { sync } = useStepsRequest();
  return { status: useStepsSyncStatus().status, sync };
}
