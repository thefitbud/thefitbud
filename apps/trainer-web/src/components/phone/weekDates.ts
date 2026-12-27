import { addDaysToLocalDate, formatCivilDate } from "@fitbud/core";

/** 0 is Sunday, as plans store it. */
export function weekdayOf(localDate: string): number {
  const [year, month, day] = localDate.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
}

/** The Monday to Sunday week that holds this date. */
export function weekOf(localDate: string): string[] {
  const monday = addDaysToLocalDate(localDate, -((weekdayOf(localDate) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDaysToLocalDate(monday, i));
}

export function dateOnWeekday(today: string, weekday: number): string {
  return weekOf(today).find((date) => weekdayOf(date) === weekday)!;
}

/** "21 – 27 Dec 2026", or "28 Dec – 3 Jan 2027" across a month end. */
export function weekRangeLabel(week: readonly string[]): string {
  const last = week[week.length - 1]!;
  const [fromDay, fromMonth] = formatCivilDate(week[0]!).split(" ").slice(1);
  const [toDay, toMonth] = formatCivilDate(last).split(" ").slice(1);
  const from = fromMonth === toMonth ? fromDay : `${fromDay} ${fromMonth}`;
  return `${from} – ${toDay} ${toMonth} ${last.slice(0, 4)}`;
}

/** "Sunday, 27 Dec" */
export function longDate(localDate: string): string {
  const long = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return `${long[weekdayOf(localDate)]}, ${formatCivilDate(localDate).split(" ").slice(1).join(" ")}`;
}
