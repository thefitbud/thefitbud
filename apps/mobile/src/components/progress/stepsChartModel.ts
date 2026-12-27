/** Days, choice and wording behind the client's daily steps chart. */
import type { StepsDay } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { addDays } from "../../lib/dates";

export const STEPS_RANGES = [
  { id: "1w", label: "1W", days: 7 },
  { id: "1m", label: "1M", days: 30 },
] as const;
export type StepsRangeId = (typeof STEPS_RANGES)[number]["id"];

/** The most days the chart shows, today included: what the page has to read. */
export const STEPS_CHART_DAYS = 30;

/** `steps` is null on a day with nothing saved, which is not the same as 0. */
export type StepsChartDay = { localDate: string; steps: number | null };

/** Every day of the range ending today, oldest first. */
export function stepsChartDays(
  saved: readonly StepsDay[],
  today: string,
  range: StepsRangeId,
): StepsChartDay[] {
  const count = STEPS_RANGES.find((r) => r.id === range)!.days;
  const byDate = new Map(saved.map((day) => [day.localDate, day.steps]));
  return Array.from({ length: count }, (_, index) => {
    const localDate = addDays(today, index - count + 1);
    return { localDate, steps: byDate.get(localDate) ?? null };
  });
}

export function hasSavedSteps(days: readonly StepsChartDay[]): boolean {
  return days.some((day) => day.steps != null);
}

/** The newest day with steps; else the newest saved day; else today. */
export function openingDay(days: readonly StepsChartDay[]): number {
  for (let i = days.length - 1; i >= 0; i -= 1) if ((days[i]!.steps ?? 0) > 0) return i;
  for (let i = days.length - 1; i >= 0; i -= 1) if (days[i]!.steps != null) return i;
  return days.length - 1;
}

/** The day whose column a tap at `x` falls in, or is nearest to. */
export function dayAt(x: number, width: number, count: number): number | null {
  if (!(width > 0) || !Number.isFinite(x)) return null;
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}

/** "8,240 steps", "No steps for this day" */
export function stepsText(steps: number | null): string {
  if (steps == null) return "No steps for this day";
  return `${formatNumber(steps)} ${steps === 1 ? "step" : "steps"}`;
}

/** "Wed 23 Dec · 8,240 steps" */
export function stepsDayText(day: StepsChartDay): string {
  return `${formatCivilDate(day.localDate)} · ${stepsText(day.steps)}`;
}
