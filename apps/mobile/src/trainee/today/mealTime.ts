import { formatHhMmTime } from "@fitbud/core";

/**
 * The clock time to show for a meal, or null when it has none (D-MFX2-1).
 *
 * It is the prescribed trainee-local `HH:mm` (a trainee override is already
 * written into the same field). `windowStartsAt` is only the logging-window
 * open, which is always local midnight, so formatting it made every card read
 * "12:00 am". With no `localTime` we omit the time rather than invent one.
 */
export function mealTimeLabel(meal: {
  prescription: { localTime?: string | null };
}): string | null {
  const localTime = meal.prescription.localTime?.trim();
  return localTime ? formatHhMmTime(localTime) : null;
}
