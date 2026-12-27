import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { formatCivilDate } from "@fitbud/core";
import { useLast, usePresence } from "./motion";
import { weekRangeLabel } from "./weekDates";

/** The client app's building blocks, drawn for the web (apps/mobile/src/components). */

const PATHS = {
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  lift: "M6 5v14M3 9v6M18 5v14M21 9v6M6 12h12",
  meal: "M3 11h18c-1 9-17 9-18 0ZM9 7l1-3M14 7l1-3M8 21h8",
  chart: "M4 20v-7m6 7V4m6 16V9m5 11v-5",
  more: "M4 12h.3m7.5 0h.3m7.5 0h.3",
  bell: "M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3ZM10 21h4",
  book: "M5 3h15v18H5q-3-2 0-5h15M4 4v13m5-9h6",
  next: "m9 6 6 6-6 6",
  back: "m15 6-6 6 6 6",
  down: "m6 9 6 6 6-6",
  rest: "M20.5 13.5A8.7 8.7 0 1 1 10.5 3.5a7 7 0 0 0 10 10Z",
  check: "m5 12 4 4L19 6",
  close: "M6 6l12 12M6 18 18 6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
  message: "M4 4h16v12H10l-5 4v-4H4ZM8 8.5h8M8 12h5",
  play: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 8.5v7l5.5-3.5Z",
  edit: "M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2c0-7 16-7 16 0v2",
  camera: "M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  photo: "M3 4h18v16H3ZM10 9.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM4 18l5-5 3 3 4-4 5 5",
  note: "M5 3h14v18H5ZM9 8h6m-6 4h6m-6 4h3",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  up: "m6 15 6-6 6 6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  skip: "M5 5v14l10-7ZM19 5v14",
  pause: "M8 5v14M16 5v14",
  timer: "M20 13.5a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 9v4.5l2.5 2M9.5 2.5h5",
  target: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6",
  store:
    "M4 10v10h16V10M3 10l2-6h14l2 6c0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0ZM10 20v-5h4v5",
  sliders:
    "M4 7h9m5 0h2M4 17h2m5 0h9M18 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  erase: "M9 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-7-7ZM12 9l6 6M18 9l-6 6",
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 21, stroke }: { name: GlyphName; size?: number; stroke?: number }) {
  return (
    <svg className="phn-glyph" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d={PATHS[name]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={stroke ?? (name === "more" ? 4 : 1.8)}
      />
    </svg>
  );
}

export const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(" ");

/** A plain press target. Everything tappable in the app is one of these. */
export function Tap({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cx("phn-tap", className)} {...props} />;
}

export function AppButton({
  label,
  variant = "primary",
  arrow,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  variant?: "primary" | "tint" | "danger" | "dangerQuiet" | "outline" | "text";
  arrow?: boolean;
  icon?: GlyphName;
  /** Left out for a button that leads out of this preview: drawn, not pressable. */
  onPress?: () => void;
  disabled?: boolean;
}) {
  const className = cx("phn-btn", `is-${variant}`, arrow && "has-arrow", icon && "is-sm");
  const inside = (
    <>
      {icon ? <Glyph name={icon} size={16} /> : null}
      {label}
      {arrow ? <Glyph name="arrow" size={20} /> : null}
    </>
  );
  if (!onPress) return <span className={className}>{inside}</span>;
  return (
    <Tap className={className} disabled={disabled} onClick={onPress}>
      {inside}
    </Tap>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  brand,
}: {
  icon: GlyphName;
  label: string;
  /** Left out for a control that leads out of this preview: drawn, not pressable. */
  onPress?: () => void;
  brand?: boolean;
}) {
  const tile = (
    <span className={cx("phn-icontile", brand && "is-brand")}>
      <Glyph name={icon} />
    </span>
  );
  if (!onPress) {
    return (
      <span className="phn-iconbtn" aria-hidden="true">
        {tile}
      </span>
    );
  }
  return (
    <Tap className="phn-iconbtn" aria-label={label} onClick={onPress}>
      {tile}
    </Tap>
  );
}

export function LinkText({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Tap className="phn-link" onClick={onPress}>
      {label}
    </Tap>
  );
}

export function IconTile({ icon, tone }: { icon: GlyphName; tone?: "done" | "solid" }) {
  return (
    <span className={cx("phn-tile", tone && `is-${tone}`)}>
      <Glyph name={icon} size={18} />
    </span>
  );
}

export function Mast({
  title,
  subtitle,
  back,
  onBack,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  back?: string;
  onBack?: () => void;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="phn-mast">
      {onBack ? (
        <Tap className="phn-back" onClick={onBack}>
          <span className="phn-icontile">
            <Glyph name="back" />
          </span>
          {back}
        </Tap>
      ) : null}
      <div className="phn-mast-row">
        <div className="phn-mast-t">
          <p className="phn-h1">{title}</p>
          {subtitle ? <p className="phn-cap">{subtitle}</p> : null}
        </div>
        {right ? <div className="phn-mast-acts">{right}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="phn-sec">
      <p className="phn-h3">{title}</p>
      {typeof right === "string" ? <span className="phn-cap">{right}</span> : right}
    </div>
  );
}

export type Stat = { label: string; value: string };

export function StatRow({ items, small }: { items: Stat[]; small?: boolean }) {
  return (
    <div className={cx("phn-stats", small && "is-sm")}>
      {items.map((item) => (
        <div key={item.label}>
          <strong>{item.value}</strong>
          <span className="phn-cap">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

/** One tick a set (or step); past twelve they join into one bar, as in the app. */
export function Ticks({ done, total, thin, good }: { done: number; total: number; thin?: boolean; good?: boolean }) {
  const className = cx("phn-ticks", thin && "is-thin", good && "is-good");
  if (total > 12) {
    return (
      <span className={className} aria-hidden="true">
        <i className="is-bar" style={{ "--share": done / total } as CSSProperties} />
      </span>
    );
  }
  return (
    <span className={className} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < done ? "is-on" : undefined} />
      ))}
    </span>
  );
}

export function CoachNote({ coachFirst, note }: { coachFirst: string; note: string }) {
  return (
    <div className="phn-card phn-note">
      <IconTile icon="note" />
      <div>
        <p className="phn-strong">From {coachFirst}</p>
        <p className="phn-cap">{note}</p>
      </div>
    </div>
  );
}

export type PlanTab = "workout" | "diet";

const TABS: Array<{ id: PlanTab | "today" | "progress" | "more"; label: string; icon: GlyphName }> = [
  { id: "today", label: "Today", icon: "home" },
  { id: "workout", label: "Workout", icon: "lift" },
  { id: "diet", label: "Diet", icon: "meal" },
  { id: "progress", label: "Progress", icon: "chart" },
  { id: "more", label: "More", icon: "more" },
];

/** Only tabs this preview can fill are pressable. The rest are drawn so the screen reads true. */
export function TabBar({ active, onPick }: { active: PlanTab; onPick?: (tab: PlanTab) => void }) {
  return (
    <div className="phn-tabs">
      {TABS.map(({ id, label, icon }) => {
        const inside = (
          <>
            <Glyph name={icon} />
            {label}
          </>
        );
        const className = cx("phn-tab", id === active && "is-on");
        if (onPick && (id === "workout" || id === "diet")) {
          return (
            <Tap
              key={id}
              className={className}
              aria-current={id === active ? "page" : undefined}
              onClick={() => onPick(id)}
            >
              {inside}
            </Tap>
          );
        }
        return (
          <span key={id} className={className}>
            {inside}
          </span>
        );
      })}
    </div>
  );
}

export function DateStrip({
  week,
  selected,
  onSelect,
  onWeek,
  mark,
  describe,
}: {
  week: string[];
  selected: string;
  onSelect: (localDate: string) => void;
  onWeek: (step: 1 | -1) => void;
  mark: (localDate: string) => ReactNode;
  /** The mark in words: "Workout", "Rest day", "Logged". */
  describe: (localDate: string) => string;
}) {
  return (
    <div className="phn-dates">
      <div className="phn-dates-h">
        <Tap aria-label="Previous week" onClick={() => onWeek(-1)}>
          ‹
        </Tap>
        <span>{weekRangeLabel(week)}</span>
        <Tap aria-label="Next week" onClick={() => onWeek(1)}>
          ›
        </Tap>
      </div>
      <div className="phn-days">
        {week.map((date) => {
          const [weekday, day] = formatCivilDate(date).split(" ");
          return (
            <Tap
              key={date}
              className={cx("phn-day", date === selected && "is-on")}
              aria-current={date === selected ? "date" : undefined}
              aria-label={[formatCivilDate(date), describe(date)].filter(Boolean).join(", ")}
              onClick={() => onSelect(date)}
            >
              <span>{weekday}</span>
              <b>{day}</b>
              <i>{mark(date)}</i>
            </Tap>
          );
        })}
      </div>
    </div>
  );
}

/** One app page: what scrolls, and a footer or tab bar that stays put. */
export function Screen({
  fixed,
  mast,
  dock,
  footer,
  tabs,
  children,
  scrollRef,
  className,
}: {
  /** Header that does not scroll (the set log and the intake form). */
  fixed?: ReactNode;
  mast?: ReactNode;
  /** Floats over the foot of the page: the rest bar and the keypad. */
  dock?: ReactNode;
  footer?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
  scrollRef?: RefObject<HTMLDivElement>;
  className?: string;
}) {
  return (
    <div className={cx("phn-page", !fixed && !mast && "is-plain", className)}>
      {fixed ? <div className="phn-fixed">{fixed}</div> : null}
      <div className="phn-scroll" data-phone-scroll ref={scrollRef} tabIndex={0} role="group" aria-label="Phone screen">
        {mast}
        <div className="phn-body">{children}</div>
      </div>
      {dock}
      {footer ? <div className="phn-foot">{footer}</div> : null}
      {tabs}
    </div>
  );
}

const inertWhen = (on: boolean) => (on ? { inert: true } : {}) as object;

/** Focus follows what opens and goes back to what opened it. */
function useFocusOn(open: boolean, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, [open, ref]);
}

/** A screen pushed over the one below, from the right. */
export function Push({ open, covered, children }: { open: boolean; covered?: boolean; children: ReactNode }) {
  const state = usePresence(open, 150);
  const shown = useLast(open ? children : null);
  const ref = useRef<HTMLDivElement>(null);
  useFocusOn(open, ref);
  if (!state) return null;
  return (
    <div
      className={cx("phn-push", state === "out" && "is-out")}
      ref={ref}
      tabIndex={-1}
      {...inertWhen(!open || !!covered)}
    >
      {shown}
    </div>
  );
}

/** What a pushed screen sits on. It cannot be reached while covered. */
export function Base({ covered, children }: { covered: boolean; children: ReactNode }) {
  return (
    <div className="phn-base" {...inertWhen(covered)}>
      {children}
    </div>
  );
}

export function Sheet({
  open,
  title,
  subtitle,
  stacked = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  /** The subtitle sits beside the close button, right under the title. */
  stacked?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const state = usePresence(open, 220);
  const shown = useLast(open ? { title, subtitle, children } : null);
  const ref = useRef<HTMLDivElement>(null);
  useFocusOn(open, ref);
  if (!state || !shown) return null;
  const subline = shown.subtitle ? <p className="phn-sub">{shown.subtitle}</p> : null;

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    // Escape closes the app's sheet first, not the dialog the phone may be in.
    event.stopPropagation();
    onClose();
  }

  return (
    <div className={cx("phn-sheet-wrap", state === "out" && "is-out")} onKeyDown={onKeyDown} {...inertWhen(!open)}>
      <Tap className="phn-scrim" aria-label="Dismiss sheet" tabIndex={-1} onClick={onClose} />
      <div className="phn-sheet" role="group" aria-label={shown.title} ref={ref} tabIndex={-1}>
        <div className="phn-sheet-h">
          <div>
            <p className="phn-h2">{shown.title}</p>
            {stacked && subline}
          </div>
          <IconButton icon="close" label="Close" brand onPress={onClose} />
        </div>
        {!stacked && subline}
        <div className="phn-sheet-b" data-phone-scroll>
          {shown.children}
        </div>
      </div>
    </div>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  danger,
  chevron = true,
  onPress,
}: {
  icon: GlyphName;
  title: string;
  subtitle?: string;
  danger?: boolean;
  chevron?: boolean;
  /** Left out when the row leads out of this preview: drawn, not pressable. */
  onPress?: () => void;
}) {
  const inside = (
    <>
      <IconTile icon={icon} />
      <span className="phn-row-t">
        <span className="phn-strong">{title}</span>
        {subtitle ? <span className="phn-cap">{subtitle}</span> : null}
      </span>
      {chevron ? <Glyph name="next" size={18} /> : null}
    </>
  );
  const className = cx("phn-row", danger && "is-danger");
  return onPress ? (
    <Tap className={className} onClick={onPress}>
      {inside}
    </Tap>
  ) : (
    <div className={className}>{inside}</div>
  );
}

export function PhotoSheet({
  open,
  title,
  subtitle,
  added,
  onAdd,
  onRemove,
  onClose,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  added: boolean;
  onAdd: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} title={title} subtitle={subtitle} onClose={onClose}>
      <div>
        <ListRow icon="camera" title="Take photo" chevron={false} onPress={onAdd} />
        <ListRow icon="photo" title="Choose from library" chevron={false} onPress={onAdd} />
        {added ? <ListRow icon="trash" title="Remove photo" danger chevron={false} onPress={onRemove} /> : null}
      </div>
    </Sheet>
  );
}

/** The app's "all done" page: a big tick, a title and one line. */
export function SentMark({ title, body, className }: { title: string; body: string; className?: string }) {
  return (
    <div className={cx("phn-sent", className)}>
      <span className="phn-sent-tick">
        <Glyph name="check" size={40} stroke={2.4} />
      </span>
      <p className="phn-h1">{title}</p>
      <p>{body}</p>
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <p className="phn-error" role="alert">
      {message}
    </p>
  );
}
