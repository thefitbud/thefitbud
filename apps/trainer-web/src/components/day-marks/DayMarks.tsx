import type { CSSProperties } from "react";
import type { WeekDay } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { Check, Clock, Dumbbell, SkipForward, Utensils, X } from "lucide-react";
import {
  daysTotal,
  domainTitle,
  markFor,
  trackSentence,
  type DayMark,
  type DayMarkKind,
  type MarkDomain,
} from "./marks";
import "./day-marks.css";

const GLYPH: Partial<Record<DayMarkKind, typeof Check>> = {
  done: Check,
  missed: X,
  skipped: SkipForward,
  open: Clock,
};

function MarkGlyph({ mark, size = 13 }: { mark: DayMark; size?: number }) {
  const Icon = GLYPH[mark.kind];
  if (Icon) return <Icon size={size} strokeWidth={2.5} aria-hidden />;
  if (mark.count) return <span className="dm-n">{mark.count}</span>;
  if (mark.kind === "none") return <span className="dm-dash" aria-hidden />;
  if (mark.kind === "partial") return <span className="dm-half" aria-hidden />;
  return null;
}

export function DayMarkCell({
  mark,
  title,
  today = false,
}: {
  mark: DayMark;
  title?: string;
  today?: boolean;
}) {
  return (
    <span
      className={`dm-cell is-${mark.kind}${today ? " is-today" : ""}`}
      data-mark={mark.kind}
      title={title ?? mark.label}
      style={
        mark.kind === "partial"
          ? ({ "--dm-fill": `${Math.round((mark.fill ?? 0.5) * 100)}%` } as CSSProperties)
          : undefined
      }
    >
      <MarkGlyph mark={mark} />
    </span>
  );
}

const DOMAIN_ICON: Record<MarkDomain, typeof Dumbbell> = {
  workouts: Dumbbell,
  meals: Utensils,
};

/**
 * A row of marks, one per date. `dates` fixes the columns, so rows of clients in
 * other time zones still line up under the same header; a date a client has not
 * reached yet, or that is outside their window, stays empty.
 */
export function DayTrack({
  domain,
  days,
  dates,
  today,
  label = "icon",
}: {
  domain: MarkDomain;
  days: readonly WeekDay[];
  dates: readonly string[];
  today: string;
  /** A card names the row; a list with one row per client is named by its switch. */
  label?: "icon" | "text" | "none";
}) {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const total = daysTotal(domain, days, today);
  const Icon = DOMAIN_ICON[domain];
  return (
    <div
      className={`dm-track is-${domain}${label === "none" ? " is-bare" : ""}`}
      role="img"
      aria-label={trackSentence(domain, days, today)}
    >
      {label === "none" ? null : (
        <span className="dm-name" title={domainTitle(domain)}>
          <Icon size={15} strokeWidth={1.75} aria-hidden />
          {label === "text" ? <span>{domainTitle(domain)}</span> : null}
        </span>
      )}
      {dates.map((date) => {
        const day = byDate.get(date);
        if (!day) return <span key={date} className="dm-cell is-blank" />;
        const mark = markFor(domain, day, today);
        return (
          <DayMarkCell
            key={date}
            mark={mark}
            today={date === today}
            title={`${formatCivilDate(date)} · ${mark.label}`}
          />
        );
      })}
      <span className="dm-total">
        {total.of > 0 ? (
          <>
            <b>{total.done}</b>
            <span> of {total.of}</span>
          </>
        ) : null}
      </span>
    </div>
  );
}

/** Same shape as a track while the days load, so rows do not jump. */
export function DayTrackSkeleton() {
  return (
    <div className="dm-track is-bare is-loading" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className="dm-cell is-skel" />
      ))}
      <span className="dm-total" />
    </div>
  );
}

/** Weekday and date over each column. Today is named in words, not only colour. */
export function DayTrackHead({
  dates,
  today,
  label = "icon",
  children,
}: {
  dates: readonly string[];
  today: string;
  /** The same as the rows under it. */
  label?: "icon" | "none";
  /** What the last column holds, for a card that names it. */
  children?: string;
}) {
  return (
    <div className={`dm-track dm-head${label === "none" ? " is-bare" : ""}`} aria-hidden>
      {label === "none" ? null : <span className="dm-name" />}
      {dates.map((date) => {
        // "Wed 21 Oct" → weekday, day
        const [weekday, day] = formatCivilDate(date).split(" ");
        return (
          <span key={date} className={`dm-day${date === today ? " is-today" : ""}`}>
            <span>{date === today ? "Today" : weekday}</span>
            <b>{day}</b>
          </span>
        );
      })}
      <span className="dm-total">{children}</span>
    </div>
  );
}

const PART: Record<MarkDomain, { mark: DayMark; text: string }> = {
  workouts: { mark: { kind: "partial", fill: 0.5, label: "" }, text: "Started" },
  meals: { mark: { kind: "partial", count: "2/4", fill: 0.5, label: "" }, text: "Some meals" },
};

const LEGEND: Array<{ mark: DayMark; text: string }> = [
  { mark: { kind: "missed", label: "" }, text: "Missed" },
  { mark: { kind: "skipped", label: "" }, text: "Skipped" },
  { mark: { kind: "open", label: "" }, text: "Still open today" },
  { mark: { kind: "none", label: "" }, text: "Nothing planned" },
];

export function DayMarkLegend({ domain = "meals" }: { domain?: MarkDomain }) {
  const done = { mark: { kind: "done" as const, label: "" }, text: "Done" };
  return (
    <ul className="dm-legend" aria-label="What the marks mean">
      {[done, PART[domain], ...LEGEND].map(({ mark, text }) => (
        <li key={mark.kind}>
          <DayMarkCell mark={mark} title={text} />
          {text}
        </li>
      ))}
    </ul>
  );
}
