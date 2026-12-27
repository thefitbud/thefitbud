import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { onBeforeBack } from "../../lib/beforeBack";

/** Where the trainer was going: an address, or steps through the browser's history. */
type Target = string | number;

let askFirst: ((to: string) => void) | null = null;

/**
 * For ways of leaving that are not links (the G shortcuts, quick search). True when the
 * open page has unsaved work: it asks, and goes there itself if the trainer says so.
 */
export function asksBeforeLeaving(to: string): boolean {
  if (!askFirst || to.split(/[?#]/)[0] === window.location.pathname) return false;
  askFirst(to);
  return true;
}

/** The router numbers its history entries. */
function historyIndex(): number | null {
  const idx: unknown = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === "number" ? idx : null;
}

/**
 * Asks before unsaved work is lost: closing the tab, following any link inside the app
 * (the menu, the way back), a shortcut, or the browser's Back and Forward. A link that
 * opens a new tab leaves this page alone. `loses` says which links to this same address
 * (another section after the #) would also drop the work.
 */
export function useLeaveGuard(dirty: boolean, loses?: (url: URL) => boolean) {
  const navigate = useNavigate();
  const [target, setTarget] = useState<Target | null>(null);
  const agreed = useRef(false);
  const samePage = useRef(loses);
  useEffect(() => {
    samePage.current = loses;
  });

  useEffect(() => {
    if (!dirty) return;
    const here = historyIndex();
    let returning = false;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link?.href || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && !samePage.current?.(url)) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(url.pathname + url.search + url.hash);
    };
    // The browser has already moved by now: go back to this page before the router
    // hears of it, then ask.
    const onPop = (event: PopStateEvent) => {
      if (agreed.current) return;
      if (returning) {
        returning = false;
        event.stopImmediatePropagation();
        return;
      }
      const to = historyIndex();
      if (here === null || to === null || to === here) return;
      event.stopImmediatePropagation();
      returning = true;
      window.history.go(here - to);
      setTarget(to - here);
    };
    askFirst = setTarget;
    window.addEventListener("beforeunload", onUnload);
    const offBack = onBeforeBack(onPop);
    document.addEventListener("click", onClick, true);
    return () => {
      askFirst = null;
      window.removeEventListener("beforeunload", onUnload);
      offBack();
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  function go(replace: boolean) {
    if (target === null) return;
    agreed.current = true;
    if (typeof target === "number") navigate(target);
    else navigate(target, { replace });
  }

  return {
    leaving: target !== null,
    stay: () => setTarget(null),
    /** For the page's own ways out: asks while there is work to lose, else just goes. */
    ask: (to: Target) => {
      if (dirty) setTarget(to);
      else if (typeof to === "number") navigate(to);
      else navigate(to);
    },
    leave: () => go(false),
    /** Leaves and drops this page from the history, so Back does not return to it. */
    leaveReplacing: () => go(true),
  };
}
