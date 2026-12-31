import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./shared";

type Page<T> = {
  items: T[];
  nextCursor: string | null;
};

/** Adds the next page, leaving out any row already on the list. */
function appendNew<T>(current: T[], next: T[]): T[] {
  const idOf = (item: T) => (item as { id?: string }).id ?? item;
  const seen = new Set(current.map(idOf));
  return [...current, ...next.filter((item) => !seen.has(idOf(item)))];
}

export function useCursorPage<T>(
  resetKey: string,
  fetchPage: (cursor?: string) => Promise<Page<T>>,
) {
  const fetchPageRef = useRef(fetchPage);
  fetchPageRef.current = fetchPage;
  const generation = useRef(0);
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  /** A page is on its way: the next is not asked for, so no cursor is read twice. */
  const busy = useRef(false);
  /** The list the cursor belongs to; a new search never continues the old one. */
  const listKey = useRef(resetKey);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const request = ++generation.current;
    let cancelled = false;
    busy.current = true;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setMoreError(null);
    void fetchPageRef
      .current(undefined)
      .then((page) => {
        if (cancelled || request !== generation.current) return;
        listKey.current = resetKey;
        setItems(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => {
        if (cancelled || request !== generation.current) return;
        setItems([]);
        setNextCursor(null);
        setError(errorText(err, "Could not load this list."));
      })
      .finally(() => {
        if (cancelled || request !== generation.current) return;
        busy.current = false;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resetKey, reloadToken]);

  const loadMore = useCallback(async () => {
    const cursor = nextCursor;
    if (!cursor || busy.current || listKey.current !== resetKey) return;
    busy.current = true;
    const request = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchPageRef.current(cursor);
      if (request !== generation.current) return;
      setItems((current) => appendNew(current, page.items));
      // A server that hands back the cursor it was given has no further page to offer;
      // asking again would go round for ever.
      setNextCursor(page.nextCursor === cursor ? null : page.nextCursor);
    } catch (err: unknown) {
      if (request !== generation.current) return;
      setMoreError(errorText(err, "Could not load more."));
    } finally {
      if (request === generation.current) {
        busy.current = false;
        setLoadingMore(false);
      }
    }
  }, [nextCursor, resetKey]);

  return {
    items,
    setItems,
    nextCursor,
    loading,
    loadingMore,
    /** Either failure, in words. */
    error: error ?? moreError,
    /** Only a next page failed: the rows on screen stand. */
    moreError,
    loadMore: () => {
      void loadMore();
    },
    reload: () => setReloadToken((value) => value + 1),
  };
}

export function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [delay, value]);
  return debounced;
}
