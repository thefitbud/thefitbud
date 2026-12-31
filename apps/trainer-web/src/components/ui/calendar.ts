/** Civil-date sums for the calendar, on `2026-10-21` strings only, so no time zone gets in. */

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** Monday first, as in every week strip. */
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** A month as `2026-10`. */
export type Month = string;

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (civil: string) => new Date(`${civil}T00:00:00Z`);
const civilOf = (date: Date) => date.toISOString().slice(0, 10);

export const isCivil = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(utc(text).getTime());

export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function shiftDays(civil: string, days: number): string {
  const date = utc(civil);
  date.setUTCDate(date.getUTCDate() + days);
  return civilOf(date);
}

export const monthOf = (civil: string): Month => civil.slice(0, 7);

export function shiftMonth(month: Month, by: number): Month {
  const date = utc(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return monthOf(civilOf(date));
}

/** The same day in another month, or that month's last day when it is shorter. */
export function shiftMonths(civil: string, by: number): string {
  const month = shiftMonth(monthOf(civil), by);
  return `${month}-${pad(Math.min(Number(civil.slice(8)), daysIn(month)))}`;
}

export function daysIn(month: Month): number {
  const next = utc(`${shiftMonth(month, 1)}-01`);
  next.setUTCDate(0);
  return next.getUTCDate();
}

/** Six weeks, so the calendar never changes height. Null where another month's day would be. */
export function weeksOf(month: Month): (string | null)[][] {
  const lead = (utc(`${month}-01`).getUTCDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = index - lead + 1;
    return day >= 1 && day <= daysIn(month) ? `${month}-${pad(day)}` : null;
  });
  return Array.from({ length: 6 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

export const weekdayIndex = (civil: string) => (utc(civil).getUTCDay() + 6) % 7;

export const monthName = (month: Month) =>
  `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

export function clamp(civil: string, min?: string, max?: string): string {
  if (min && civil < min) return min;
  if (max && civil > max) return max;
  return civil;
}
