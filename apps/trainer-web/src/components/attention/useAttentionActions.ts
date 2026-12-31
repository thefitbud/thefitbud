import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";

/** How long "Noted, keep open" waits for Undo before it is written (TW-05). */
const UNDO_MS = 5000;

/** What a Needs attention row can do without opening the client. */
export function useAttentionActions({
  hold,
  release,
  clearHold,
  refresh,
  say,
  clearToast,
}: {
  hold: (exceptionId: string) => void;
  release: (exceptionId: string) => void;
  clearHold: (exceptionId: string) => void;
  refresh: () => Promise<void>;
  say: (message: string, undo?: () => void) => void;
  clearToast: () => void;
}) {
  function noted(exceptionId: string) {
    const key = createIdempotencyKey();
    // The row goes at once; the write waits for Undo. A poll inside that window must
    // not put the row back: the hold survives refreshes.
    let cancelled = false;
    let commitTimer = 0;
    hold(exceptionId);
    say("Noted, kept open", () => {
      cancelled = true;
      window.clearTimeout(commitTimer);
      clearToast();
      release(exceptionId);
      void refresh();
    });
    commitTimer = window.setTimeout(() => {
      if (cancelled) return;
      void apiClient
        .acknowledgeException(exceptionId, { note: null }, key)
        .then(async () => {
          // Refresh while the hold is still in place so a poll that started
          // before the write cannot put the row back, then drop the hold.
          await refresh();
          clearHold(exceptionId);
        })
        .catch(() => {
          release(exceptionId);
          return refresh();
        });
    }, UNDO_MS);
  }

  async function remind(relationshipId: string, exceptionId: string) {
    try {
      const detail = await apiClient.getException(exceptionId);
      const activityType =
        detail.sourceEntityType === "workout_assignment"
          ? "workout"
          : detail.sourceEntityType === "meal_assignment"
            ? "meal"
            : "checkin";
      await apiClient.nudgeActivity(relationshipId, {
        activityType,
        activityId: detail.sourceEntityId,
      });
      say("Reminder sent");
    } catch {
      say("Could not send the reminder right now");
    }
  }

  return { noted, remind };
}
