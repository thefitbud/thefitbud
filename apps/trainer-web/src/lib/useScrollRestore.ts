import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const KEY_PREFIX = "fitbud.trainer.scroll.";

/**
 * Remembers how far the page body (`#main`) is scrolled for this URL and puts it
 * back when the trainer returns with Back, once the content is `ready`. A fresh
 * visit (a sidebar link, a new search) starts at the top.
 */
export function useScrollRestore(ready: boolean): void {
  const { pathname, search } = useLocation();
  const navigationType = useNavigationType();
  const key = `${KEY_PREFIX}${pathname}${search}`;
  const restoredFor = useRef<string | null>(null);

  // A layout effect, so the listener is gone in the same commit that swaps the
  // page out: the reset to the top that follows must not overwrite the saved spot.
  useLayoutEffect(() => {
    const el = document.getElementById("main");
    if (!el) return;
    const onScroll = () => {
      try {
        sessionStorage.setItem(key, String(Math.round(el.scrollTop)));
      } catch {
        // Storage blocked: the page just opens at the top next time.
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [key]);

  useEffect(() => {
    if (!ready || restoredFor.current === key) return;
    restoredFor.current = key;
    if (navigationType !== "POP") return;
    const el = document.getElementById("main");
    let saved: number;
    try {
      saved = Number(sessionStorage.getItem(key));
    } catch {
      return;
    }
    if (el && Number.isFinite(saved) && saved > 0) el.scrollTop = saved;
  }, [ready, key, navigationType]);
}
