import type {
  Checkin,
  MealAssignment,
  WorkoutAssignment,
} from "@fitbud/contracts";
import { localDateTimeToUtcIso } from "@fitbud/core";
import { isWorkoutDone } from "./workoutHeroState";

export type NextUpHero =
  | { kind: "meal"; meal: MealAssignment; reason: "overdue" | "window" }
  | { kind: "workout"; workout: WorkoutAssignment }
  | { kind: "checkin"; checkin: Checkin };

const WINDOW_MS = 60 * 60 * 1000;

function isLoggedMealStatus(status: MealAssignment["status"]): boolean {
  return (
    status === "confirmed" ||
    status === "modified" ||
    status === "logged_later" ||
    status === "skipped"
  );
}

/** Done by assignment or execution (D-MFX1-4), or skipped / missed. */
function isDoneWorkout(workout: WorkoutAssignment): boolean {
  return (
    isWorkoutDone(workout) ||
    workout.status === "skipped" ||
    workout.status === "missed"
  );
}

/**
 * The instant the meal is planned for (D-MFX2-2): `localDate` + the
 * prescribed `localTime` in the trainee's zone. `windowStartsAt` is only the
 * logging window opening (local midnight), so it is the fallback for a meal
 * with no usable time, or when the zone is unknown.
 */
export function mealPlannedAtMs(meal: MealAssignment, timeZone?: string): number {
  const localTime = meal.prescription?.localTime?.trim();
  const match = timeZone && localTime ? /^(\d{1,2}):(\d{2})$/.exec(localTime) : null;
  if (match && timeZone && meal.localDate) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour <= 23 && minute <= 59) {
      return Date.parse(
        localDateTimeToUtcIso(meal.localDate, timeZone, hour, minute, 0),
      );
    }
  }
  return Date.parse(meal.windowStartsAt);
}

/**
 * Unlogged, past its planned time and past the end of its window. Keyed off
 * `windowEndsAt` (what the server derives `status` from), never off a stale
 * midnight-based `status: "overdue"` (D-MFX2-2).
 */
function isMealOverdue(meal: MealAssignment, timeZone: string | undefined, now: Date): boolean {
  const t = now.getTime();
  if (t < mealPlannedAtMs(meal, timeZone)) return false;
  return t > new Date(meal.windowEndsAt).getTime();
}

/** Minutes until window start (negative = already started). */
function minutesUntil(iso: string, now: Date): number {
  return Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
}

/**
 * Single "next up" hero for Today (TR-06).
 * Priority: overdue required item → meal within ±60 min → unfinished workout → due check-in.
 */
export function nextUp(input: {
  meals: readonly MealAssignment[];
  workout: WorkoutAssignment | null;
  checkin: Checkin | null;
  now?: Date;
  /** Trainee zone; needed to read each meal's planned `localTime`. */
  timeZone?: string;
}): NextUpHero | null {
  const now = input.now ?? new Date();
  const tz = input.timeZone;

  const openMeals = input.meals
    .filter((meal) => !isLoggedMealStatus(meal.status))
    .slice()
    .sort((a, b) => mealPlannedAtMs(a, tz) - mealPlannedAtMs(b, tz));

  // Prefer a meal at its planned time or within ±60 min of now.
  const inWindow = openMeals.find((meal) => {
    const start = mealPlannedAtMs(meal, tz);
    const end = new Date(meal.windowEndsAt).getTime();
    const t = now.getTime();
    return t >= start - WINDOW_MS && t <= end + WINDOW_MS;
  });
  if (inWindow) {
    return {
      kind: "meal",
      meal: inWindow,
      reason: isMealOverdue(inWindow, tz, now) ? "overdue" : "window",
    };
  }

  // Stale overdue: pick the most recently ended window (dinner at 10:50 pm,
  // not breakfast from the morning).
  const overdueMeals = openMeals
    .filter((meal) => isMealOverdue(meal, tz, now))
    .sort(
      (a, b) =>
        new Date(b.windowEndsAt).getTime() - new Date(a.windowEndsAt).getTime(),
    );
  if (overdueMeals[0]) {
    return { kind: "meal", meal: overdueMeals[0], reason: "overdue" };
  }

  if (input.workout && !isDoneWorkout(input.workout)) {
    return { kind: "workout", workout: input.workout };
  }

  if (
    input.checkin &&
    (input.checkin.status === "due" || input.checkin.status === "overdue")
  ) {
    return { kind: "checkin", checkin: input.checkin };
  }

  // Next pending meal later today (by planned time).
  const nextPending = openMeals.find(
    (meal) => mealPlannedAtMs(meal, tz) > now.getTime(),
  );
  if (nextPending) {
    return { kind: "meal", meal: nextPending, reason: "window" };
  }

  void minutesUntil;
  return null;
}

/** Status chip line for a due meal card (TR-07): countdown or "due now" in window. */
export function mealDueStatusLabel(
  meal: MealAssignment,
  timeZone: string,
  now = new Date(),
): string {
  if (isMealOverdue(meal, timeZone, now)) return "Overdue";
  const mins = Math.round(
    (mealPlannedAtMs(meal, timeZone) - now.getTime()) / 60_000,
  );
  // Never "due now" before the planned time (night → next breakfast).
  if (mins > 0) return formatCountdown(mins);
  if (now.getTime() <= new Date(meal.windowEndsAt).getTime()) {
    return "due now";
  }
  return "Later";
}

/** Format a positive minute countdown as "in 2 h 31 min" / "in 45 min". */
export function formatCountdown(totalMinutes: number): string {
  if (totalMinutes <= 0) return "now";
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours <= 0) return `in ${mins} min`;
  if (mins === 0) return `in ${hours} h`;
  return `in ${hours} h ${mins} min`;
}

/** Label for the hero eyebrow, e.g. "Next up · in 2 h 31 min" / "Overdue". */
export function nextUpEyebrow(
  hero: NextUpHero,
  now = new Date(),
  timeZone?: string,
): string {
  if (hero.kind === "meal") {
    if (hero.reason === "overdue") return "Overdue";
    const mins = Math.round(
      (mealPlannedAtMs(hero.meal, timeZone) - now.getTime()) / 60_000,
    );
    if (mins > 0) return `Next up · ${formatCountdown(mins)}`;
    if (mins >= -60) return "Next up · now";
    return "Next up";
  }
  if (hero.kind === "workout") {
    if (hero.workout.status === "in_progress" || hero.workout.status === "paused") {
      return "In progress";
    }
    return "Next up · workout";
  }
  return hero.checkin.status === "overdue" ? "Overdue check-in" : "Check-in due";
}
