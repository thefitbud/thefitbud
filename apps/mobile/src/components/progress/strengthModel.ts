/** Wording for the client's lifts and weekly workout counts (strength read model). */
import type { StrengthExercise, StrengthPoint, StrengthReadModel } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { addDays } from "../../lib/dates";

/** How many weeks the consistency card compares, this week included. */
export const CONSISTENCY_WEEKS = 4;

export type ConsistencyWeek = {
  weekStart: string;
  /** "7 Dec" */
  label: string;
  count: number;
  planned: number;
  current: boolean;
};

/** The last four weeks, oldest first. `currentWeekStart` marks the week still running. */
export function consistencyWeeks(
  weeks: StrengthReadModel["workoutsPerWeek"],
  currentWeekStart: string,
): ConsistencyWeek[] {
  return weeks.slice(-CONSISTENCY_WEEKS).map((week) => ({
    weekStart: week.weekStart,
    label: shortDate(week.weekStart),
    count: week.count,
    planned: week.planned,
    current: week.weekStart === currentWeekStart,
  }));
}

/** "10 Dec" */
export function shortDate(date: string): string {
  return formatCivilDate(date).split(" ").slice(1).join(" ");
}

/** "21 – 27 Dec", "28 Dec – 3 Jan" */
export function weekSpan(weekStart: string): string {
  const [fromDay, fromMonth] = shortDate(weekStart).split(" ");
  const [toDay, toMonth] = shortDate(addDays(weekStart, 6)).split(" ");
  return fromMonth === toMonth
    ? `${fromDay} – ${toDay} ${toMonth}`
    : `${fromDay} ${fromMonth} – ${toDay} ${toMonth}`;
}

/** The day's best set: "42.5 kg × 8", "12 reps", or "Bodyweight × 10" on a day without kg. */
export function topSetText(point: StrengthPoint, chartBy: StrengthExercise["chartBy"]): string {
  const reps = point.reps;
  if (chartBy === "reps") return reps == null ? "–" : `${reps} reps`;
  if (point.topLoadKg == null) return reps == null ? "Bodyweight" : `Bodyweight × ${reps}`;
  const load = `${formatNumber(point.topLoadKg)} kg`;
  return reps == null ? load : `${load} × ${reps}`;
}

/** What the line plots: the top set's kg, or its reps for lifts without a load. */
export function chartSeries(exercise: StrengthExercise): Array<{ date: string; value: number }> {
  return exercise.points.flatMap((point) => {
    const value = exercise.chartBy === "reps" ? point.reps : point.topLoadKg;
    return value == null ? [] : [{ date: point.localDate, value }];
  });
}

/** "14 exercises logged · last 12 weeks" */
export function exercisesLoggedText(count: number): string {
  return `${count} ${count === 1 ? "exercise" : "exercises"} logged · last 12 weeks`;
}

/**
 * Whether a client has weeks worth comparing: something planned in the weeks
 * the card shows, and at least one workout finished in the whole read. A
 * client who has only just been given a plan has neither chart nor zeros.
 */
export function hasConsistency(weeks: StrengthReadModel["workoutsPerWeek"]): boolean {
  return (
    weeks.slice(-CONSISTENCY_WEEKS).some((week) => week.planned > 0) &&
    weeks.some((week) => week.count > 0)
  );
}

export function sessionsText(count: number): string {
  return `${count} ${count === 1 ? "session" : "sessions"}`;
}
