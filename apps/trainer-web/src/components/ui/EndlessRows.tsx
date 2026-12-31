import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LogoLoader } from "./LogoLoader";

type Props = {
  /** There is another page to load. */
  more: boolean;
  loading: boolean;
  onMore: () => void;
  /** The last try failed, in words. Loading waits for "Try again". */
  error?: string | null;
  /** What the end of a long list says, e.g. "All 214 exercises". */
  end?: string;
  /** What is being loaded, for screen readers: "exercises". */
  noun: string;
  /** How many rows are shown, for a list that shows more of what it already has. */
  shown?: number;
};

/** How far before the end the next page is asked for, so the list seldom stops. */
const AHEAD = "0px 0px 640px 0px";

/** The nearest box around the list that scrolls, or null for the window. */
function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let el = node.parentElement; el; el = el.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

/**
 * Goes right under a long list: the next page loads as its end comes near, so nobody
 * has to press "Load more" (D-WEB-46). Says when the end is reached, and offers the
 * way back up once the list is more than two screens long. Not for a short list with
 * more page below it: there the end would keep running away.
 */
export function EndlessRows({ more, loading, onMore, error = null, end, noun, shown }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const onMoreRef = useRef(onMore);
  onMoreRef.current = onMore;
  const [far, setFar] = useState(false);
  /** Watching for the end needs the browser's help; without it there is a button. */
  const watches = typeof IntersectionObserver !== "undefined";

  useEffect(() => {
    const mark = markRef.current;
    if (!mark || !more || loading || error || !watches) return;
    // Watching starts again after each page: a page shorter than the screen loads the next.
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onMoreRef.current();
      },
      { root: scrollerOf(mark), rootMargin: AHEAD },
    );
    seen.observe(mark);
    return () => seen.disconnect();
  }, [more, loading, error, watches, shown]);

  useEffect(() => {
    const scroller = markRef.current && scrollerOf(markRef.current);
    if (!scroller) return;
    const onScroll = () => setFar(scroller.scrollTop > scroller.clientHeight * 2);
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);

  function toTop() {
    const scroller = markRef.current && scrollerOf(markRef.current);
    if (!scroller) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
    // The button goes away on the way up; the keyboard starts again from the list's page.
    if (!scroller.hasAttribute("tabindex")) scroller.tabIndex = -1;
    scroller.focus({ preventScroll: true });
  }

  /** The pressed button goes away: the keyboard stays here, where the rows arrive. */
  function again() {
    boxRef.current?.focus({ preventScroll: true });
    onMoreRef.current();
  }

  // The way up sits beside the box, not in it: a sticky button cannot leave its parent,
  // so inside the box it would only show at the very end of the list.
  return (
    <>
    <div ref={boxRef} className="ui-endless" tabIndex={-1}>
      <div ref={markRef} className="ui-endless-mark" aria-hidden="true" />
      {error ? (
        <p className="ui-endless-line" role="alert">
          {/* The button says it; the words need not. */}
          {error.replace(/ Try again\.$/, "")}
          <button type="button" className="ui-endless-retry" onClick={again}>
            Try again
          </button>
        </p>
      ) : more && !watches && !loading ? (
        <button type="button" className="ui-endless-retry" onClick={again}>
          Load more {noun}
        </button>
      ) : more ? (
        <p className="ui-endless-line" aria-live="polite">
          {loading ? (
            <>
              <LogoLoader />
              <span className="sr-only">Loading more {noun}…</span>
            </>
          ) : null}
        </p>
      ) : end ? (
        <p className="ui-endless-line">{end}</p>
      ) : null}
    </div>
    {far ? (
      <button type="button" className="ui-to-top" aria-label="Back to the top" onClick={toTop}>
        <ArrowUp size={18} strokeWidth={2} aria-hidden />
      </button>
    ) : null}
    </>
  );
}
