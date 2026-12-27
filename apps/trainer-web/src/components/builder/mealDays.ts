import type { MealPrescription, PlanContent } from "@fitbud/contracts";
import { WEEK_ORDER } from "./weekdays";

/** Which meals the builder lists: every meal, or those on training or rest days. */
export type MealDay = "all" | "training" | "rest";

/** Weekdays that carry a scheduled workout day, from the plan itself. */
export function trainingWeekdays(content: PlanContent): number[] {
  return Array.from(
    new Set(
      content.workoutDays
        .map((day) => day.weekday)
        .filter((weekday): weekday is number => weekday != null),
    ),
  );
}

/**
 * A meal shows under Training days (or Rest days) when it applies on at least
 * one of those weekdays, so a meal set for one weekday never disappears from
 * both views.
 */
export function appliesOn(
  meal: MealPrescription,
  day: MealDay,
  training: readonly number[] = [],
): boolean {
  if (day === "all") return true;
  const applicable = meal.applicableWeekdays ?? [];
  if (day === "training") return applicable.some((weekday) => training.includes(weekday));
  return applicable.some((weekday) => !training.includes(weekday));
}

/**
 * A meal counts toward the "Every day" totals only when it applies on all seven
 * days. A meal with no day list at all has no restriction, so it counts.
 */
export function appliesEveryDay(meal: MealPrescription): boolean {
  const applicable = meal.applicableWeekdays;
  if (applicable == null) return true;
  return WEEK_ORDER.every((weekday) => applicable.includes(weekday));
}

/**
 * The meals behind the day's totals: the Every day view counts only the meals that
 * apply every day (D-W13-29); Training days and Rest days count what is listed.
 * `narrowed` is true when the Every day view leaves a listed meal out.
 */
export function tileMeals(
  visible: readonly MealPrescription[],
  day: MealDay,
): { meals: readonly MealPrescription[]; narrowed: boolean } {
  if (day !== "all") return { meals: visible, narrowed: false };
  const meals = visible.filter(appliesEveryDay);
  return { meals, narrowed: meals.length < visible.length };
}
