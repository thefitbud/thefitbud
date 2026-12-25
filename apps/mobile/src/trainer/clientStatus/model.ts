import type {
  MealAssignment,
  ResponsivenessResponse,
  WorkoutAssignment,
} from "@fitbud/contracts";
import { formatCivilDate, formatHhMmTime, labelFor } from "@fitbud/core";
import { weekdayShort } from "../../lib/dates";
import { isMealLoggedForCount } from "../../trainee/nutrition";

const WORKOUT_DONE = new Set<string>(["completed", "modified"]);

export type DayMark = "done" | "missed" | "skipped" | "planned" | "none";

export type WeekDayCell = {
  date: string;
  /** "Mon" */
  name: string;
  letter: string;
  mark: DayMark;
  /** Meals logged of those planned; null on a day without planned meals. */
  meals: { done: number; total: number } | null;
};

type DatedWorkout = { localDate: string; status: WorkoutAssignment["status"] };
type DatedMeal = { localDate: string; status: MealAssignment["status"] };

/** One day's workouts as one mark. A miss shows first; a skip is the client's own answer. */
function dayMark(day: readonly DatedWorkout[]): DayMark {
  if (day.length === 0) return "none";
  if (day.some((item) => item.status === "missed")) return "missed";
  if (day.every((item) => WORKOUT_DONE.has(item.status))) return "done";
  if (day.every((item) => WORKOUT_DONE.has(item.status) || item.status === "skipped")) {
    return "skipped";
  }
  return "planned";
}

/** One cell per date: how its workout went and how many of its meals are logged. */
export function weekDayCells(
  zone: string,
  dates: readonly string[],
  workouts: readonly DatedWorkout[],
  meals: readonly DatedMeal[],
): WeekDayCell[] {
  return dates.map((date) => {
    const name = weekdayShort(zone, date);
    const planned = meals.filter((item) => item.localDate === date);
    return {
      date,
      name,
      letter: name.slice(0, 1),
      mark: dayMark(workouts.filter((item) => item.localDate === date)),
      meals:
        planned.length > 0
          ? {
              done: planned.filter((item) => isMealLoggedForCount(item.status)).length,
              total: planned.length,
            }
          : null,
    };
  });
}

/** One line for the Reminders card, from the responsiveness read (TW-31 summary). */
export function reminderLine(data: ResponsivenessResponse): string {
  const title = labelFor("responsiveness_label", data.label);
  const { sent, opened, loggedAfter, loggedBefore } = data.counts;
  let detail: string;
  switch (data.label) {
    case "logs_on_own":
      detail = `Logged ${loggedBefore} of ${Math.max(sent, loggedBefore + loggedAfter)} before a reminder`;
      break;
    case "responds":
      detail = `Logged ${loggedAfter} of ${sent} after a reminder · ${opened} opened`;
      break;
    case "often_misses":
      detail = `${sent} reminders sent · ${opened} opened · ${loggedAfter} logged after`;
      break;
    case "reminders_paused":
      detail = data.pausedUntil
        ? `Paused until ${formatCivilDate(data.pausedUntil.slice(0, 10))}`
        : "Paused for this client";
      break;
    case "notifications_off":
      detail = sent > 0 ? `${sent} sent · push off` : "Push notifications off";
      break;
    case "not_enough_data":
      detail = sent > 0 ? `${sent} sent · need more history` : "Fewer than 5 reminders in 14 days";
      break;
    default:
      return title;
  }
  return `${title} · ${detail}`;
}

export function quietHoursLine(
  data: Pick<ResponsivenessResponse, "quietHoursStart" | "quietHoursEnd">,
): string | null {
  if (!data.quietHoursStart || !data.quietHoursEnd) return null;
  return `Quiet hours ${formatHhMmTime(data.quietHoursStart)} – ${formatHhMmTime(data.quietHoursEnd)}`;
}
