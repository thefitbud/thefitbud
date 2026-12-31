import { useCallback, useEffect, useRef, useState } from "react";
import { RECENT_DAYS_MAX_CLIENTS, type RecentDaysItem } from "@fitbud/contracts";
import { stage1Api } from "../../lib/stage1-api";

/** A list that polls does not need the marks again on every poll. */
const FRESH_MS = 60_000;

export type RecentDaysStatus = "loading" | "ready" | "failed";

/**
 * The last 7 days for the clients on screen (D-WEB-18). Loaded apart from the
 * list itself: the rows never wait for the marks, and a failed read only leaves
 * the marks out. `refreshKey` is any value that changes when the list reloads.
 */
export function useRecentDays(
  relationshipIds: readonly string[],
  refreshKey?: unknown,
): { byClient: ReadonlyMap<string, RecentDaysItem>; status: RecentDaysStatus; retry: () => void } {
  const [byClient, setByClient] = useState<ReadonlyMap<string, RecentDaysItem>>(new Map());
  const [status, setStatus] = useState<RecentDaysStatus>("loading");
  const key = [...relationshipIds].sort().join(",");
  const last = useRef<{ key: string; at: number } | null>(null);
  const request = useRef(0);

  const load = useCallback(async (wanted: string) => {
    const ids = wanted.split(",").filter(Boolean);
    if (ids.length === 0) return;
    const current = ++request.current;
    last.current = { key: wanted, at: Date.now() };
    try {
      const pages = [];
      for (let i = 0; i < ids.length; i += RECENT_DAYS_MAX_CLIENTS) {
        pages.push(stage1Api.getRecentDays(ids.slice(i, i + RECENT_DAYS_MAX_CLIENTS)));
      }
      const items = (await Promise.all(pages)).flatMap((page) => page.items);
      if (current !== request.current) return;
      setByClient(new Map(items.map((item) => [item.relationshipId, item])));
      setStatus("ready");
    } catch {
      if (current !== request.current) return;
      last.current = null;
      // Marks already on screen stay. A first read that failed says so on the
      // page, with a retry; no cause is claimed here.
      setStatus((prev) => (prev === "ready" ? prev : "failed"));
    }
  }, []);

  useEffect(() => {
    const seen = last.current;
    if (seen && seen.key === key && Date.now() - seen.at < FRESH_MS) return;
    void load(key);
  }, [key, refreshKey, load]);

  useEffect(
    () => () => {
      // Whatever is on its way no longer counts, so the same clients can be asked again.
      request.current += 1;
      last.current = null;
    },
    [],
  );

  return { byClient, status, retry: () => void load(key) };
}
