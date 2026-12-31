import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useFloating } from "./useFloating";
import "./InfoTip.css";

const OPEN_MS = 180;
const CLOSE_MS = 160;

/**
 * A short explanation beside a word that can be read two ways (D-WEB-52). Opens when the
 * pointer rests on it, on focus and on a press; says it in one or two sentences, and can
 * lead to the handbook. Never for something the trainer must know to go on.
 */
export function InfoTip({
  label,
  children,
  more,
}: {
  /** What it explains, for a screen reader: "About open for". */
  label: string;
  children: ReactNode;
  /** A page of the handbook, such as "needs-attention#noted". */
  more?: string;
}) {
  const [open, setOpen] = useState(false);
  /** As big as the mark that is seen; the button around it is bigger. */
  const mark = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** Opened with a press: it stays until a press elsewhere, so a finger can reach the link. */
  const pinned = useRef(false);
  const id = useId();

  const shut = useCallback(() => {
    window.clearTimeout(timer.current);
    pinned.current = false;
    setOpen(false);
  }, []);
  useFloating(open, shut, mark, bubble, { maxHeight: 260 });
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // Only the tip closes, not the panel or dialog it is in.
      event.preventDefault();
      event.stopPropagation();
      shut();
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, shut]);

  function rest(next: boolean) {
    window.clearTimeout(timer.current);
    if (pinned.current) return;
    timer.current = window.setTimeout(() => setOpen(next), next ? OPEN_MS : CLOSE_MS);
  }

  return (
    <span
      ref={mark}
      className="ui-tip"
      onPointerEnter={(event) => event.pointerType !== "touch" && rest(true)}
      onPointerLeave={(event) => event.pointerType !== "touch" && rest(false)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) shut();
      }}
    >
      <button
        type="button"
        className="ui-tip-b"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={(event) => event.currentTarget.matches(":focus-visible") && setOpen(true)}
        onClick={(event) => {
          event.stopPropagation();
          window.clearTimeout(timer.current);
          pinned.current = !pinned.current;
          setOpen(pinned.current);
        }}
      />
      {open ? (
        <div ref={bubble} id={id} role="tooltip" className="ui-tip-t">
          {children}
          {more ? <Link to={`/settings/help/${more}`}>Read more</Link> : null}
        </div>
      ) : null}
    </span>
  );
}
