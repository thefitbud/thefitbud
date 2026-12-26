import { useCallback, useEffect, useState } from "react";
import type { WeekReadModel } from "@fitbud/contracts";
import { addDaysToLocalDate } from "@fitbud/core";
import { stage1Api } from "../../lib/stage1-api";

/**
 * The 7 days that end on `endDate`, from the coach's week read. The last week
 * stays on screen while a newer copy of the same one loads.
 */
export function useClientWeek(
  relationshipId: string,
  endDate: string,
  refreshKey?: unknown,
): { week: WeekReadModel | null; failed: boolean; retry: () => void } {
  const [state, setState] = useState<{ key: string; week: WeekReadModel | null; failed: boolean }>({
    key: "",
    week: null,
    failed: false,
  });
  const [attempt, setAttempt] = useState(0);
  const key = `${relationshipId}|${endDate}`;

  useEffect(() => {
    if (!relationshipId || !endDate) return;
    let cancelled = false;
    stage1Api
      .getWorkspaceWeek(relationshipId, addDaysToLocalDate(endDate, -6))
      .then((week) => {
        if (!cancelled) setState({ key, week, failed: false });
      })
      .catch(() => {
        // The card says it could not load, with a retry; it names no cause.
        if (!cancelled) {
          setState((prev) =>
            prev.key === key && prev.week ? prev : { key, week: null, failed: true },
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, endDate, key, refreshKey, attempt]);

  const retry = useCallback(() => {
    setState({ key: "", week: null, failed: false });
    setAttempt((n) => n + 1);
  }, []);
  const mine = state.key === key;
  return { week: mine ? state.week : null, failed: mine && state.failed, retry };
}
