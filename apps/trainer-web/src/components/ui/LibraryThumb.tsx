import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { ExerciseLibraryItem } from "@fitbud/contracts";
import { Dumbbell } from "lucide-react";
import { apiClient, resolveApiUrl } from "../../lib/api";

/**
 * Exercise thumbnail (D-W14-49, D-W14-52). Shows the first drawing; with no drawing, or when the
 * image fails to load, one neutral dumbbell line icon on a plain tile, the same for every
 * exercise. Foods have no thumbnail (D-W14-50), so there is no food variant.
 */

const tileStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  overflow: "hidden",
  background: "var(--card, #fff)",
  color: "var(--ink3)",
  boxShadow: "inset 0 0 0 1px var(--line)",
};

const imgStyle: CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "contain",
  display: "block",
};

/** Signed drawing paths by library item id. `null` = looked up, no drawing. Failed lookups are never stored. */
const thumbCache = new Map<string, string | null>();
const lookups = new Map<string, Promise<void>>();
let reportedFailure = false;

/**
 * A failed image or lookup is silent in the UI; report once per session, never the URL.
 * Trainer web has no remote sink yet, so this raises the browser's own `reportError` (picked up by
 * any global error handler) with a fixed name, plus a dev-only console line with the error name.
 */
function reportThumbFailure(err?: unknown): void {
  if (reportedFailure) return;
  reportedFailure = true;
  const name = err instanceof Error ? err.name : "image-load-failed";
  if (import.meta.env.DEV) console.warn("[library-thumb]", name);
  try {
    const failure = new Error("Exercise thumbnail failed to load");
    failure.name = "LibraryThumbFailure";
    globalThis.reportError?.(failure);
  } catch {
    /* reporting must never break the tile */
  }
}

/** Remember thumbnails from a library page so plan rows can reuse them without a request. */
export function rememberExerciseThumbnails(items: readonly ExerciseLibraryItem[]): void {
  for (const item of items) thumbCache.set(item.id, item.thumbnailUrl ?? null);
}

/**
 * Fetch one item's signed drawing path by id (Z14-51 detail call), so a plan exercise that was
 * renamed still finds its drawing. `fresh` skips the in-flight result to re-sign an expired URL.
 * A failed request caches nothing, so the next mount tries again.
 */
function lookupById(id: string, fresh = false): Promise<void> {
  const existing = lookups.get(id);
  if (existing && !fresh) return existing;
  const request: Promise<void> = apiClient
    .getExerciseLibraryDetail(id)
    .then((detail) => rememberExerciseThumbnails([detail.item]))
    .catch((err: unknown) => reportThumbFailure(err))
    .finally(() => {
      if (lookups.get(id) === request) lookups.delete(id);
    });
  lookups.set(id, request);
  return request;
}

/**
 * Signed drawing path for a plan exercise. Plan content stores only the library item id, so the
 * first request per id asks the library detail endpoint and the result is cached.
 */
function usePlanExerciseThumbnail(libraryItemId: string | undefined, enabled: boolean): string | null {
  const [, bump] = useState(0);
  const cached = libraryItemId ? thumbCache.get(libraryItemId) : undefined;
  useEffect(() => {
    if (!enabled || !libraryItemId || cached !== undefined) return;
    let live = true;
    void lookupById(libraryItemId).then(() => {
      if (live) bump((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [enabled, libraryItemId, cached]);
  return cached ?? null;
}

/**
 * True once the tile is within ~400 px of the viewport. Library lists hold dozens of rows; an
 * offscreen `<img loading="lazy">` never starts, so it would sit in the DOM as an unloaded image.
 * Mounting the `<img>` only when it is near keeps every image in the DOM one that is loading or
 * loaded. `rootMargin` widens only the viewport (root = null); rows inside a scrolling pane are
 * also clipped by that pane, so they mount as the pane scrolls them into view. Without
 * IntersectionObserver (old browsers, jsdom) it is always true.
 */
function useNearViewport(): [(node: HTMLElement | null) => void, boolean] {
  const supported = typeof IntersectionObserver !== "undefined";
  const [near, setNear] = useState(!supported);
  const observer = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(node);
    observer.current = io;
  }, []);
  useEffect(() => () => observer.current?.disconnect(), []);
  return [ref, near];
}

export function LibraryThumb({
  thumbnailUrl,
  libraryItemId,
}: {
  /** Exercise name (kept for call sites; the tile is decorative and never reads it). */
  name?: string;
  /** Signed API path from the library item. Leave undefined to resolve it from `libraryItemId`. */
  thumbnailUrl?: string | null;
  /** Library item a plan exercise was added from; used only when `thumbnailUrl` is undefined (looked up by id). */
  libraryItemId?: string;
}) {
  const resolved = usePlanExerciseThumbnail(libraryItemId, thumbnailUrl === undefined);
  const path = thumbnailUrl === undefined ? resolved : thumbnailUrl;
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refetched = useRef(false);
  const [tileRef, near] = useNearViewport();
  const showImage = Boolean(path) && failedPath !== path;
  // Not near yet, or re-signing an expired URL: an empty tile, no `<img>` and no dumbbell, so
  // nothing flashes when the drawing loads in.
  const pending = refreshing || (showImage && !near);
  return (
    <span
      ref={tileRef}
      className="lib-thumb lib-thumb-photo ui-lib-thumb"
      style={tileStyle}
      aria-hidden="true"
      data-testid="library-thumb-exercise"
      data-thumb={showImage ? "image" : "fallback"}
      data-thumb-state={pending ? "pending" : undefined}
    >
      {pending ? null : showImage && path ? (
        <img
          src={resolveApiUrl(path)}
          alt=""
          loading="lazy"
          decoding="async"
          style={imgStyle}
          onError={() => {
            reportThumbFailure();
            setFailedPath(path);
            // A cached signed URL can expire (24-48 h window): ask the library once for a fresh
            // one before settling on the dumbbell.
            if (thumbnailUrl === undefined && libraryItemId && !refetched.current) {
              refetched.current = true;
              setRefreshing(true);
              void lookupById(libraryItemId, true).then(() => setRefreshing(false));
            }
          }}
        />
      ) : (
        <Dumbbell className="ui-i" size={18} strokeWidth={1.75} aria-hidden="true" />
      )}
    </span>
  );
}
