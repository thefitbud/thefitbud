import { useCallback, useEffect, useRef, useState } from "react";
import { reportError } from "../../lib/reportError";
import { readTrainerCache, trainerCacheEpoch, writeTrainerCache } from "../cache";

export type ClientRead<T> = {
  data: T | null;
  /** `failed` with data keeps the last answer on screen. */
  status: "loading" | "ready" | "failed";
  retry: () => void;
};

/**
 * One read behind a section of the client page: the last answer paints at
 * once, the read runs beside it, and runs again when `refreshKey` changes
 * (pull to refresh, or something was saved).
 */
export function useClientRead<T>({
  cacheKey,
  read,
  refreshKey,
  where,
}: {
  cacheKey: string;
  read: () => Promise<T>;
  refreshKey: number;
  /** Name in the error report. */
  where: string;
}): ClientRead<T> {
  const [data, setData] = useState<T | null>(() => readTrainerCache<T>(cacheKey));
  const [status, setStatus] = useState<ClientRead<T>["status"]>(data ? "ready" : "loading");
  const latest = useRef(read);
  latest.current = read;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const epoch = trainerCacheEpoch();
    latest
      .current()
      .then((next) => {
        writeTrainerCache(cacheKey, next, epoch);
        if (!live) return;
        setData(next);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        reportError(where, err);
        if (live) setStatus("failed");
      });
    return () => {
      live = false;
    };
  }, [cacheKey, refreshKey, attempt, where]);

  const retry = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);
  return { data, status, retry };
}
