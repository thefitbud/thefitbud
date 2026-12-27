import type { WeekDay } from "@fitbud/contracts";
import { addDaysToLocalDate, formatCivilDate } from "@fitbud/core";

/**
 * One client's day as a single mark (D-WEB-18). The API decides the day's state;
 * this file only chooses how it looks and reads, so Home, Clients, the client's
 * Overview and a check-in always say the same thing about the same day.
 */
export type DayMarkKind =
  | "done"
  | "partial"
  | "missed"
  | "skipped"
  | "open"
  | "none"
  | "later";

export type DayMark = {
  kind: DayMarkKind;
  /** "2/4" for a day of several meals; the other kinds use an icon. */
  count?: string;
  /** How much of a partly followed day was done, 0 to 1. Only sets the fill. */
  fill?: number;
  /** Plain words for the tooltip and screen readers. */
  label: string;
};

export type MarkDomain = "workouts" | "meals";

export function workoutMark(day: WeekDay, today: string): DayMark {
  if (day.workoutSkipped) return { kind: "skipped", label: "Skipped" };
  switch (day.state) {
    case "done":
      return { kind: "done", label: "Completed" };
    case "partial":
      return { kind: "partial", fill: 0.5, label: "Started, not finished" };
    case "missed":
      return { kind: "missed", label: "Missed" };
    case "due":
      return { kind: "open", label: "Not logged yet" };
    case "future":
      return { kind: "later", label: "Planned" };
    default:
      return day.date > today
        ? { kind: "none", label: "No workout planned" }
        : { kind: "none", label: "Rest day" };
  }
}

/** Meals eaten that day; a meal logged as skipped is not eaten. */
function mealsEaten(day: WeekDay): number {
  return Math.max(0, (day.mealsLogged ?? 0) - (day.mealsSkipped ?? 0));
}

export function mealsMark(day: WeekDay, today: string): DayMark {
  const planned = day.mealsAssigned ?? 0;
  if (planned === 0) return { kind: "none", label: "No meals planned" };
  if (day.date > today) return { kind: "later", label: `${planned} planned` };
  const eaten = mealsEaten(day);
  const skipped = day.mealsSkipped ?? 0;
  const detail = `${eaten} of ${planned} ${planned === 1 ? "meal" : "meals"}${
    skipped > 0 ? `, ${skipped} skipped` : ""
  }`;
  if (eaten === planned) return { kind: "done", label: detail };
  if (eaten > 0) {
    return {
      kind: "partial",
      count: `${eaten}/${planned}`,
      fill: eaten / planned,
      label: detail,
    };
  }
  // Nothing eaten: today can still change, and a skip is not the same as silence.
  const missed = (day.mealSlots ?? []).filter((slot) => slot === "missed").length;
  if (day.date === today && missed === 0 && skipped === 0) {
    return { kind: "open", label: "Nothing logged yet" };
  }
  if (skipped > 0 && missed === 0) return { kind: "skipped", label: detail };
  return { kind: "missed", label: detail };
}

export function markFor(domain: MarkDomain, day: WeekDay, today: string): DayMark {
  return domain === "workouts" ? workoutMark(day, today) : mealsMark(day, today);
}

/**
 * "3 of 4" for the days shown. Anything still open today, or planned for later,
 * is not counted against the client yet.
 */
export function daysTotal(
  domain: MarkDomain,
  days: readonly WeekDay[],
  today: string,
): { done: number; of: number } {
  let done = 0;
  let of = 0;
  for (const day of days) {
    if (domain === "workouts") {
      const mark = workoutMark(day, today);
      if (mark.kind === "none" || mark.kind === "later" || mark.kind === "open") continue;
      of += 1;
      if (mark.kind === "done") done += 1;
      continue;
    }
    if (day.date > today) continue;
    const slots = day.mealSlots;
    const planned = slots
      ? slots.filter((slot) => slot === "logged" || slot === "missed").length
      : (day.mealsAssigned ?? 0);
    of += planned;
    done += mealsEaten(day);
  }
  return { done, of };
}

const UNIT: Record<MarkDomain, { one: string; many: string; title: string }> = {
  workouts: { one: "workout day", many: "workout days", title: "Workouts" },
  meals: { one: "meal", many: "meals", title: "Meals" },
};

export function domainTitle(domain: MarkDomain): string {
  return UNIT[domain].title;
}

/** One sentence that says what the row of marks shows. */
export function trackSentence(
  domain: MarkDomain,
  days: readonly WeekDay[],
  today: string,
): string {
  const { done, of } = daysTotal(domain, days, today);
  const unit = UNIT[domain];
  const marks = days.map((day) => ({ day, mark: markFor(domain, day, today) }));
  if (marks.every(({ mark }) => mark.kind === "none")) {
    return `${unit.title}: none planned`;
  }
  const named = (kind: DayMarkKind) =>
    marks
      .filter(({ mark }) => mark.kind === kind)
      .map(({ day }) => formatCivilDate(day.date))
      .join(", ");
  const parts = [
    of > 0
      ? `${unit.title}: ${done} of ${of} ${of === 1 ? unit.one : unit.many} done`
      : `${unit.title}: nothing due yet`,
  ];
  const missed = named("missed");
  if (missed) parts.push(`missed ${missed}`);
  const skipped = named("skipped");
  if (skipped) parts.push(`skipped ${skipped}`);
  if (named("open")) parts.push("today still open");
  return parts.join("; ");
}

/** The 7 dates that end on `today`, oldest first: the columns of every list. */
export function lastSevenDates(today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysToLocalDate(today, i - 6));
}
