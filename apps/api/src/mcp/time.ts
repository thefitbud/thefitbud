import { formatLocalDate, zonedDateTimeFormat } from "@fitbud/core";

/**
 * Dates as the AI app receives them: "Fri 2026-12-25" and "Fri 2026-12-25 08:25",
 * always in the client's own time zone. A model given a UTC instant repeats the
 * wrong clock time to a trainer in India, and models guess weekdays badly.
 */
export function formatDay(localDate: string): string {
  const weekday = new Date(`${localDate}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    timeZone: "UTC",
  });
  return `${weekday} ${localDate}`;
}

export function formatDayTime(instant: string, timeZone: string): string {
  const date = new Date(instant);
  const time = zonedDateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${formatDay(formatLocalDate(date, timeZone))} ${time}`;
}

/** The day an instant falls on for the client. */
export function dayOfOrNull(instant: string | null | undefined, timeZone: string): string | null {
  return instant ? formatDay(formatLocalDate(new Date(instant), timeZone)) : null;
}

/** The same, for a field that may be empty. */
export function dayOrNull(localDate: string | null | undefined): string | null {
  return localDate ? formatDay(localDate) : null;
}

export function dayTimeOrNull(instant: string | null | undefined, timeZone: string): string | null {
  return instant ? formatDayTime(instant, timeZone) : null;
}
