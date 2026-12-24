import { formatCivilDate } from "@fitbud/core";

/** Whole days from `today` to `localDate` (both civil dates); null if unreadable. */
export function daysUntil(localDate: string, today: string): number | null {
  const utc = (value: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  };
  const days = Math.round((utc(localDate) - utc(today)) / 86_400_000);
  return Number.isNaN(days) ? null : days;
}

export function localToday(now = new Date()): string {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

/** True when the open check-in's day has passed without an answer. */
export function isCheckinPastDue(localDate: string, today: string): boolean {
  const days = daysUntil(localDate, today);
  return days !== null && days < 0;
}

/**
 * When the next check-in is due. A day that has passed is said as such ("Due
 * since Fri 20 Nov"), never as a "next" date in the past (D-WEB-12).
 */
export function checkinDueText(localDate: string, today: string): string {
  const days = daysUntil(localDate, today);
  if (days === null) return formatCivilDate(localDate);
  if (days < 0) return `Due since ${formatCivilDate(localDate)}`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return formatCivilDate(localDate);
}
