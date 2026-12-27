import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import "./plan-view.css";

export type StripItem = {
  id: string;
  /** "Mon" */
  title: string;
  /** "Upper body A", or "Rest". */
  name: string;
  /** "12 sets" */
  meta?: string;
  /** One small bar per exercise or meal. */
  bars?: number;
  /** Something on this day needs a look; read out, and marked with a dot. */
  flag?: string;
};

/**
 * The week as cards, one selected. Used wherever a plan is read or edited, so a
 * trainer always moves between days the same way. Arrow keys move, as in tabs.
 */
export function WeekStrip({
  items,
  value,
  onChange,
  label,
  tone = "workout",
  controls,
}: {
  items: readonly StripItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  tone?: "workout" | "meal";
  /** Id of the panel the selected card shows. */
  controls?: string;
}) {
  const base = useId();
  const strip = useRef<HTMLDivElement>(null);
  // On a narrow screen the week scrolls sideways: keep the chosen day in view.
  // Only the strip moves, never the page.
  useEffect(() => {
    const box = strip.current;
    const card = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !card || box.scrollWidth <= box.clientWidth) return;
    const left = card.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + card.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = left - (box.clientWidth - card.offsetWidth) / 2;
    }
  }, [value]);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const at = items.findIndex((item) => item.id === value);
    const last = items.length - 1;
    const next = {
      ArrowRight: Math.min(last, at + 1),
      ArrowLeft: Math.max(0, at - 1),
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const item = items[next];
    if (!item) return;
    onChange(item.id);
    document.getElementById(`${base}-${item.id}`)?.focus();
  }
  return (
    <div
      ref={strip}
      className={`pv-strip is-${tone}`}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            id={`${base}-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={selected ? controls : undefined}
            tabIndex={selected ? 0 : -1}
            className={`pv-day${selected ? " is-on" : ""}${item.bars ? "" : " is-empty"}`}
            onClick={() => onChange(item.id)}
          >
            <span className="pv-day-t">
              {item.title}
              {item.flag ? <span className="pv-day-flag" title={item.flag} /> : null}
            </span>
            <span className="pv-day-n">{item.name}</span>
            {item.meta ? <span className="pv-day-m">{item.meta}</span> : null}
            {item.flag ? <span className="sr-only">. {item.flag}</span> : null}
            <span className="pv-bars" aria-hidden>
              {Array.from({ length: Math.min(8, item.bars ?? 0) }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
