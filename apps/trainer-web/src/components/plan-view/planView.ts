import {
  NUTRIENT_SCALE,
  type MealFoodItem,
  type MealPrescription,
  type PlanContent,
  type WorkoutDay,
  type WorkoutExercise,
} from "@fitbud/contracts";
import { dayMacrosFromScaledItems, formatNumber, labelFor } from "@fitbud/core";
import { formatMealTime, formatRestLabel } from "../builder/formatters";

/** Numbers and words for one plan, shared by every screen that shows it (D-WEB-23). */

/** Monday first, as trainers plan. 0 is Sunday. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const weekdayShort = (weekday: number): string => SHORT[weekday] ?? "";
export const weekdayLong = (weekday: number): string => LONG[weekday] ?? "";

export const count = (n: number, one: string, many = `${one}s`): string =>
  `${formatNumber(n)} ${n === 1 ? one : many}`;

export function daySets(day: Pick<WorkoutDay, "exercises">): number {
  return day.exercises.reduce((sum, exercise) => sum + exercise.setTargets.length, 0);
}

export function workoutsOn(content: PlanContent, weekday: number): WorkoutDay[] {
  return content.workoutDays
    .filter((day) => day.weekday === weekday)
    .sort((a, b) => a.order - b.order);
}

/** Sessions the plan holds but has not put on a weekday. */
export function unplacedWorkouts(content: PlanContent): WorkoutDay[] {
  return content.workoutDays.filter((day) => day.weekday == null);
}

const byTime = (a: MealPrescription, b: MealPrescription) =>
  (a.localTime ?? "99").localeCompare(b.localTime ?? "99") || a.order - b.order;

/** Meals as a day runs; ones with no time come last, in the plan's order. */
export function mealsInOrder(meals: readonly MealPrescription[]): MealPrescription[] {
  return [...meals].sort(byTime);
}

export function mealsOn(content: PlanContent, weekday: number): MealPrescription[] {
  return content.mealPrescriptions
    .filter((meal) => (meal.applicableWeekdays ?? []).includes(weekday))
    .sort(byTime);
}

export function unplacedMeals(content: PlanContent): MealPrescription[] {
  return content.mealPrescriptions
    .filter((meal) => (meal.applicableWeekdays ?? []).length === 0)
    .sort(byTime);
}

/** Same meals every day, so one list says it all. */
export function sameMealsEveryDay(content: PlanContent): boolean {
  return (
    content.mealPrescriptions.length > 0 &&
    content.mealPrescriptions.every((meal) => (meal.applicableWeekdays ?? []).length === 7)
  );
}

export type FoodTotals = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** A food without known nutrients makes the totals a lower bound. */
  atLeast: boolean;
};

export function foodTotals(items: readonly MealFoodItem[]): FoodTotals {
  const totals = dayMacrosFromScaledItems(items.map((item) => item.calculated));
  return {
    kcal: totals.kcal,
    proteinG: totals.proteinG,
    carbsG: totals.carbsG,
    fatG: totals.fatG,
    atLeast: items.some((item) => item.calculated?.energyKcalScaled == null),
  };
}

export function kcalText(items: readonly MealFoodItem[]): string {
  if (items.length === 0) return "";
  const totals = foodTotals(items);
  return `${totals.atLeast ? "≥ " : ""}${formatNumber(totals.kcal)} kcal`;
}

export function foodAmount(item: MealFoodItem): string {
  if (item.snapshotKind !== "calculated") return item.serving.label;
  return `${formatNumber(item.quantityScaled / NUTRIENT_SCALE)} × ${item.serving.label}`;
}

export function foodKcal(item: MealFoodItem): string | null {
  const scaled = item.calculated?.energyKcalScaled;
  return scaled == null ? null : `${formatNumber(Math.round(scaled / NUTRIENT_SCALE))} kcal`;
}

export type ExerciseTargets = {
  sets: number;
  /** "10", or "12, 10, 8" when the sets differ. Null when none has reps. */
  reps: string | null;
  load: string | null;
  rest: string | null;
};

/** One value when every set agrees, else each set's own, so nothing is hidden. */
function perSet(values: Array<string | null>): string | null {
  if (values.every((value) => !value)) return null;
  return new Set(values).size === 1 ? values[0]! : values.map((value) => value || "–").join(", ");
}

export function exerciseTargets(exercise: WorkoutExercise): ExerciseTargets {
  const sets = [...exercise.setTargets].sort((a, b) => a.order - b.order);
  return {
    sets: sets.length,
    reps: perSet(sets.map((set) => (set.reps == null ? null : String(set.reps)))),
    load: perSet(sets.map((set) => set.loadLabel?.trim() || null)),
    rest: perSet(sets.map((set) => formatRestLabel(set.restSeconds) || null)),
  };
}

/** "3 × 10 · 12 kg · 60 s rest" */
export function exerciseLine(exercise: WorkoutExercise): string {
  const targets = exerciseTargets(exercise);
  return [
    targets.reps ? `${targets.sets} × ${targets.reps}` : count(targets.sets, "set"),
    targets.load,
    targets.rest ? `${targets.rest} rest` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Mon to Fri", "Every day" or "Mon, Wed, Sat". */
export function weekdaysText(weekdays: readonly number[] | undefined): string {
  const days = WEEK_ORDER.filter((weekday) => (weekdays ?? []).includes(weekday));
  if (days.length === 0) return "Not on a day yet";
  if (days.length === 7) return "Every day";
  const from = WEEK_ORDER.indexOf(days[0]!);
  const inARow = days.every((weekday, i) => WEEK_ORDER[from + i] === weekday);
  if (inARow && days.length > 2) {
    return `${weekdayShort(days[0]!)} to ${weekdayShort(days.at(-1)!)}`;
  }
  return days.map(weekdayShort).join(", ");
}

export function mealMeta(meal: MealPrescription): string {
  return [formatMealTime(meal.localTime), kcalText(meal.items)].filter(Boolean).join(" · ");
}

/** What the plan asks of a week, for a header line. */
export function trainingFacts(content: PlanContent): string[] {
  if (content.workoutDays.length === 0) return [];
  const sets = content.workoutDays.reduce((sum, day) => sum + daySets(day), 0);
  return [
    count(content.workoutDays.length, "training day"),
    `${count(sets, "set")} per week`,
  ];
}

export function nutritionFacts(content: PlanContent): string[] {
  if (content.mealPrescriptions.length === 0) return [];
  const days = WEEK_ORDER.map((weekday) => mealsOn(content, weekday)).filter((d) => d.length > 0);
  if (days.length === 0) return [count(content.mealPrescriptions.length, "meal")];
  const range = (values: number[]) => {
    const min = Math.min(...values);
    const max = Math.max(...values);
    return min === max ? formatNumber(max) : `${formatNumber(min)}–${formatNumber(max)}`;
  };
  const meals = days.map((day) => day.length);
  const totals = days.map((day) => foodTotals(day.flatMap((meal) => meal.items)));
  const facts = [`${range(meals)} ${Math.max(...meals) === 1 ? "meal" : "meals"} a day`];
  if (totals.some((total) => total.kcal > 0)) {
    facts.push(
      `${totals.some((total) => total.atLeast) ? "≥ " : ""}${range(totals.map((t) => t.kcal))} kcal per day`,
    );
  }
  return facts;
}

export function exerciseWhere(exercise: WorkoutExercise): string {
  const muscle = exercise.primaryMuscles[0];
  const kit = exercise.equipment[0];
  return [muscle ? labelFor("body_part", muscle) : null, kit ? labelFor("equipment", kit) : null]
    .filter(Boolean)
    .join(" · ");
}
