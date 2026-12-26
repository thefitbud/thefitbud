import { useCallback, useEffect, useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import type { Measurement } from "@fitbud/contracts";
import { apiClient } from "../../lib/api";

/**
 * The stored measurements behind the charted values: who logged or edited one, and which
 * ones the trainer can still correct.
 */
export function useMeasurements(relationshipId: string, refreshEpoch: number) {
  const [rows, setRows] = useState<Measurement[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!relationshipId) return;
    let cancelled = false;
    setError(null);
    apiClient.listMeasurements(relationshipId).then(
      (list) => {
        if (!cancelled) setRows(list.items);
      },
      (err: unknown) => {
        if (cancelled) return;
        setRows([]);
        setError(userFacingMessage(err, { fallback: "Could not load measurements." }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshEpoch, attempt]);

  return { rows, error, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}
