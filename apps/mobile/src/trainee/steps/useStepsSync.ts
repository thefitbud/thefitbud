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

/**
 * Keeps the server's step totals current from Apple Health / Health Connect
 * (Z9-9): syncs the last seven days once per app start, each time the app
 * returns to the foreground, and on a pull to refresh (`sync`). The first
 * automatic run asks for read access once; after a denial it stops asking.
 *
 * Today's Steps tile reads the server (D-W9-3), so the host reads it again
 * whenever `status` settles: the phone's totals reach the server after Today
 * has already asked.
 *
 * Off when the `steps_enabled` flag is off or the signed-in role is not a
 * trainee. On web and in builds without the native modules it reports
 * `unavailable` and never prompts.
 */
export function useStepsSync(): { status: StepsSyncStatus; sync: () => void } {
  const { api, me, selectedRole } = useAuth();
  const { config } = useConfig();
  const enabled = isStepsEnabled(config) && selectedRole === "trainee" && me !== null;
  const timeZone = me?.timezone ?? "UTC";

  const sync = useCallback(() => {
    if (enabled) void stepsSyncController.sync({ api, timeZone, trigger: "auto" });
  }, [api, enabled, timeZone]);

  useEffect(() => {
    if (!enabled) return undefined;
    void stepsSyncController.syncOnLaunch({ api, timeZone });
    let previous: string | null = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (cameToForeground(previous, next)) sync();
      previous = next;
    });
    return () => subscription.remove();
  }, [enabled, api, timeZone, sync]);

  return { status: useStepsSyncStatus().status, sync };
}
