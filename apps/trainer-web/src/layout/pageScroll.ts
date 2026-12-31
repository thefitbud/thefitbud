import {
  useCallback,
  useLayoutEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

/**
 * One scroll rule for the whole app (D-WEB-20). The page body is `#main`, never
 * the window. A page the trainer opens starts at the top; Back and Forward put
 * them where they were; a change inside a page (a filter, a panel) moves nothing.
 *
 * The visited pages are kept as a list of their own, because the browser does not
 * say where Back goes, and a "‹ Clients" link needs to know.
 */
type Visit = { key: string; path: string; top: number };

const STORE = "fitbud.trainer.visits";
/** How long to wait for a page that loads in parts before giving up on its place. */
const RESTORE_MS = 4_000;

let visits: Visit[] | null = null;
let at = -1;

function readVisits(): Visit[] {
  if (visits) return visits;
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
    visits = Array.isArray(parsed) ? (parsed as Visit[]) : [];
  } catch {
    visits = [];
  }
  return visits;
}

function keep(next: Visit[]): void {
  visits = next.slice(-50);
  at = Math.min(at, visits.length - 1);
  try {
    sessionStorage.setItem(STORE, JSON.stringify(visits));
  } catch {
    // Storage blocked: places are still kept until a reload.
  }
}

function noteVisit(key: string, path: string, type: string): void {
  const list = readVisits();
  if (list[at]?.key === key && list[at]?.path === path) return;
  if (type === "POP") {
    // The path too: every address opened from outside the app has the same key.
    const known = list.findIndex((visit) => visit.key === key && visit.path === path);
    if (known >= 0) {
      at = known;
      return;
    }
    at = 0;
    keep([{ key, path, top: 0 }]);
    return;
  }
  if (type === "REPLACE" && at >= 0) {
    keep(list.map((visit, i) => (i === at ? { ...visit, key, path } : visit)));
    return;
  }
  const next = [...list.slice(0, at + 1), { key, path, top: 0 }];
  at = next.length - 1;
  if (next.length > 50) at = 49;
  keep(next);
}

function savePlace(top: number): void {
  const list = readVisits();
  const visit = list[at];
  if (!visit || visit.top === top) return;
  keep(list.map((v, i) => (i === at ? { ...v, top } : v)));
}

/** The page before this one, as path and search; null after a deep link. */
export function previousPath(): string | null {
  return readVisits()[at - 1]?.path ?? null;
}

/** For tests: a new tab. */
export function resetVisits(): void {
  visits = null;
  at = -1;
}

/** Puts `el` back at `top` once it is tall enough; stops if the trainer scrolls. */
function restore(el: HTMLElement, top: number, done: () => void): () => void {
  const deadline = Date.now() + RESTORE_MS;
  const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  let frame = 0;
  const stop = () => {
    window.cancelAnimationFrame(frame);
    for (const name of events) window.removeEventListener(name, stop);
    done();
  };
  const tick = () => {
    const room = el.scrollHeight - el.clientHeight;
    if (room >= top || Date.now() > deadline) {
      el.scrollTop = Math.min(top, Math.max(0, room));
      stop();
      return;
    }
    frame = window.requestAnimationFrame(tick);
  };
  for (const name of events) window.addEventListener(name, stop, { passive: true });
  tick();
  return stop;
}

/** Used once, by the app frame. */
export function usePageScroll(): void {
  const { key, pathname, search, hash } = useLocation();
  const type = useNavigationType();
  const shownPath = useRef<string | null>(null);

  useLayoutEffect(() => {
    noteVisit(key, `${pathname}${search}`, type);
    const el = document.getElementById("main");
    const newPage = shownPath.current !== pathname;
    shownPath.current = pathname;
    if (!el) return;

    let restoring = false;
    let stop: (() => void) | null = null;
    if (!newPage) {
      savePlace(Math.round(el.scrollTop));
    } else if (!hash) {
      // A link to a section scrolls itself.
      const saved = type === "POP" ? (readVisits()[at]?.top ?? 0) : 0;
      if (saved > 0) {
        restoring = true;
        stop = restore(el, saved, () => {
          restoring = false;
        });
      } else {
        el.scrollTop = 0;
      }
    }
    const onScroll = () => {
      if (!restoring) savePlace(Math.round(el.scrollTop));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      stop?.();
      el.removeEventListener("scroll", onScroll);
    };
  }, [key, pathname, search, hash, type]);
}

/**
 * Click handler for a "‹ Home" or "‹ Clients" link: if the trainer came from that
 * page, Back returns them to it as they left it (filters, place on the page).
 * Otherwise the link opens the page fresh.
 */
export function useBackTo(path: string): (event: ReactMouseEvent<HTMLAnchorElement>) => void {
  const navigate = useNavigate();
  return useCallback(
    (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      const from = previousPath();
      if (from === null || from.split("?")[0] !== path) return;
      event.preventDefault();
      navigate(-1);
    },
    [navigate, path],
  );
}

/** The pages a client can be opened from, by the name in the side menu. */
const ORIGINS: Record<string, string> = {
  "/": "Home",
  "/home/attention": "Needs attention",
  "/home/renewals": "Renewals due",
  "/home/asks": "Asked you",
  "/home/getting-started": "Getting started",
  "/home/re-engage": "Re-engage",
  "/home/noted": "Noted",
  "/clients": "Clients",
  "/checkins": "Check-ins",
};

function originIndex(): number {
  const list = readVisits();
  for (let i = at; i >= 0; i -= 1) {
    if (ORIGINS[list[i]!.path.split("?")[0]!]) return i;
  }
  return -1;
}

/**
 * "‹ Home" or "‹ Clients" on a client's page: the list the trainer opened the
 * client from, however many of the client's tabs they have been on since. It goes
 * back to that list as they left it; after a deep link it opens Clients.
 */
export function useOrigin(): {
  label: string;
  to: string;
  onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => void;
} {
  const navigate = useNavigate();
  const index = originIndex();
  const to = index < 0 ? "/clients" : readVisits()[index]!.path;
  return {
    label: ORIGINS[to.split("?")[0]!]!,
    to,
    onClick: (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      const steps = originIndex() - at;
      if (originIndex() < 0 || steps >= 0) return;
      event.preventDefault();
      navigate(steps);
    },
  };
}
