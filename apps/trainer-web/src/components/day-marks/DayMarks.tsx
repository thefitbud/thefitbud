import type { WeekDay } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { X } from "lucide-react";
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

/** Every state has its own shape: a dot, a cross, a dash, a ring, a half (D-WEB-39). */
const SHAPE: Partial<Record<DayMarkKind, string>> = {
  done: "dm-dot",
  skipped: "dm-dash",
  open: "dm-ring",
  none: "dm-speck",
  later: "dm-soon",
};

function MarkGlyph({ mark }: { mark: DayMark }) {
  if (mark.kind === "missed") return <X className="dm-x" size={16} strokeWidth={2} aria-hidden />;
  if (mark.kind === "partial") {
    return mark.count ? (
      <span className="dm-n">{mark.count}</span>
    ) : (
      <span className="dm-half" aria-hidden />
    );
  }
  return <span className={SHAPE[mark.kind]} aria-hidden />;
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
    >
      <MarkGlyph mark={mark} />
    </span>
  );
}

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
  label = "text",
}: {
  domain: MarkDomain;
  days: readonly WeekDay[];
  dates: readonly string[];
  today: string;
  /** One client's rows are named; a list with one row per client is named by its switch. */
  label?: "text" | "none";
}) {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const total = daysTotal(domain, days, today);
  return (
    <div
      className={`dm-track is-${domain}${label === "none" ? " is-bare" : ""}`}
      role="img"
      aria-label={trackSentence(domain, days, today)}
    >
      {label === "none" ? null : <span className="dm-name">{domainTitle(domain)}</span>}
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
  label = "text",
  children,
}: {
  dates: readonly string[];
  today: string;
  /** The same as the rows under it. */
  label?: "text" | "none";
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
