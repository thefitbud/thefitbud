/**
 * Changes to a plan's content, as plain functions: the editor sheets build a
 * session, exercise or meal and put it back here. The API takes the whole
 * content, so every function returns a complete copy.
 */
import {
  NUTRIENT_SCALE,
  planContentSchema,
  type ExerciseLibraryItem,
  type FoodLibraryItem,
  type MealFoodItem,
  type MealPrescription,
  type MealType,
  type PlanContent,
  type PlanTemplateType,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutSetTarget,
} from "@fitbud/contracts";
import {
  exercisePrescriptionFromLibrary,
  foodSnapshotFromLibrary,
  materializeFoodSnapshot,
  planScheduleGaps,
} from "@fitbud/core";
import { weighedServing } from "../../lib/foodServing";
import { createIdempotencyKey as newId } from "../../lib/idempotency";
import { WEEK_FROM_MONDAY } from "./planModel";

/** The most one plan can hold; the API refuses more. */
export const PLAN_LIMITS = {
  sessions: 14,
  exercises: 40,
  sets: 30,
  meals: 12,
  foods: 30,
  /** Of one serving, for one food. */
  servings: 100,
} as const;

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

function ordered<T extends { order: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.order - b.order);
}

function numbered<T extends { order: number }>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ ...item, order: index + 1 }));
}

// Sessions

export function freeWeekday(content: PlanContent): number {
  const used = new Set(content.workoutDays.map((day) => day.weekday));
  return WEEK_FROM_MONDAY.find((weekday) => !used.has(weekday)) ?? 1;
}

export function newSession(content: PlanContent): WorkoutDay {
  const order = content.workoutDays.length + 1;
  return {
    id: newId(),
    order,
    name: "",
    weekday: freeWeekday(content),
    required: true,
    instructions: null,
    exercises: [],
  };
}

export function sessionOn(
  content: PlanContent,
  weekday: number,
  exceptId?: string,
): WorkoutDay | undefined {
  return content.workoutDays.find((day) => day.weekday === weekday && day.id !== exceptId);
}

/**
 * Adds the session or replaces the one with its id. When it moves to a taken
 * weekday, the session there takes the day it leaves, as on web.
 */
export function putSession(content: PlanContent, session: WorkoutDay): PlanContent {
  const before = content.workoutDays.find((day) => day.id === session.id);
  const moved = before != null && before.weekday != null && before.weekday !== session.weekday;
  const other =
    moved && session.weekday != null ? sessionOn(content, session.weekday, session.id) : undefined;
  const days = content.workoutDays.map((day) => {
    if (day.id === session.id) return session;
    if (day.id === other?.id) return { ...day, weekday: before?.weekday ?? null };
    return day;
  });
  return { ...content, workoutDays: numbered(ordered(before ? days : [...days, session])) };
}

export function removeSession(content: PlanContent, sessionId: string): PlanContent {
  return {
    ...content,
    workoutDays: numbered(ordered(content.workoutDays.filter((day) => day.id !== sessionId))),
  };
}

/** The same session on the next free day. */
export function copySession(content: PlanContent, session: WorkoutDay): WorkoutDay {
  return {
    ...session,
    id: newId(),
    order: content.workoutDays.length + 1,
    name: `${session.name} copy`.slice(0, 120),
    weekday: freeWeekday(content),
    exercises: session.exercises.map((exercise) => ({
      ...exercise,
      id: newId(),
      setTargets: exercise.setTargets.map((set) => ({ ...set, id: newId() })),
    })),
  };
}

// Exercises

/** Adds or replaces the exercise at `place` (1 = first) of its session. */
export function putExercise(
  content: PlanContent,
  sessionId: string,
  exercise: WorkoutExercise,
  place: number,
): PlanContent {
  return {
    ...content,
    workoutDays: content.workoutDays.map((day) => {
      if (day.id !== sessionId) return day;
      const rest = ordered(day.exercises).filter((item) => item.id !== exercise.id);
      rest.splice(Math.max(0, Math.min(rest.length, place - 1)), 0, exercise);
      return { ...day, exercises: numbered(rest) };
    }),
  };
}

export function removeExercise(
  content: PlanContent,
  sessionId: string,
  exerciseId: string,
): PlanContent {
  return {
    ...content,
    workoutDays: content.workoutDays.map((day) =>
      day.id === sessionId
        ? {
            ...day,
            exercises: numbered(ordered(day.exercises).filter((item) => item.id !== exerciseId)),
          }
        : day,
    ),
  };
}

/** A library exercise with three open sets; the coach fills in the numbers. */
export function exerciseFromLibrary(item: ExerciseLibraryItem, order: number): WorkoutExercise {
  const open = { reps: null, loadLabel: null, rpe: null };
  return exercisePrescriptionFromLibrary(item, order, newId, [
    { order: 1, ...open },
    { order: 2, ...open },
    { order: 3, ...open },
  ]);
}

/** Another exercise in the same place: sets, reps and rest stay, the weight is cleared. */
export function swapExercise(exercise: WorkoutExercise, item: ExerciseLibraryItem): WorkoutExercise {
  const next = exercisePrescriptionFromLibrary(item, exercise.order, newId);
  return {
    ...next,
    id: exercise.id,
    setTargets: exercise.setTargets.map((set) => ({ ...set, loadLabel: null })),
  };
}

export function setsMatch(sets: readonly WorkoutSetTarget[]): boolean {
  return (
    new Set(sets.map((set) => `${set.reps ?? ""}|${set.loadLabel?.trim() ?? ""}|${set.restSeconds ?? ""}`))
      .size <= 1
  );
}

/** Grows by repeating the last set, shrinks from the end. */
export function withSetCount(
  sets: readonly WorkoutSetTarget[],
  count: number,
): WorkoutSetTarget[] {
  const target = Math.max(1, Math.min(PLAN_LIMITS.sets, count));
  const next = ordered(sets).slice(0, target);
  while (next.length < target) {
    const last = next[next.length - 1];
    next.push({
      reps: null,
      loadLabel: null,
      rpe: null,
      ...last,
      id: newId(),
      order: next.length + 1,
    });
  }
  return numbered(next);
}

/** 12.5 for "12.5 kg"; null for no weight or one written in words. */
export function kgOf(label: string | null | undefined): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*kg$/i.exec(label?.trim() ?? "");
  return match ? Number(match[1]) : null;
}

export function kgLabel(kg: number): string {
  return `${Math.round(kg * 100) / 100} kg`;
}

// Meals

const MEAL_DEFAULTS: Record<MealType, { name: string; time: string | null }> = {
  breakfast: { name: "Breakfast", time: "08:00" },
  lunch: { name: "Lunch", time: "13:00" },
  snack: { name: "Snack", time: "17:00" },
  dinner: { name: "Dinner", time: "20:00" },
  other: { name: "", time: null },
};
export const MEAL_TYPES: readonly MealType[] = ["breakfast", "lunch", "snack", "dinner", "other"];

export function mealDefaults(type: MealType): { name: string; time: string | null } {
  return MEAL_DEFAULTS[type];
}

/** The first kind of meal the plan does not have yet, at its usual time. */
export function newMeal(content: PlanContent): MealPrescription {
  const used = new Set(content.mealPrescriptions.map((meal) => meal.mealType));
  const mealType = MEAL_TYPES.find((type) => !used.has(type)) ?? "other";
  const { name, time } = mealDefaults(mealType);
  return {
    id: newId(),
    order: content.mealPrescriptions.length + 1,
    name,
    mealType,
    applicableWeekdays: EVERY_DAY,
    localTime: time,
    required: true,
    scheduleHint: null,
    instructions: null,
    photoRequired: false,
    items: [],
  };
}

export function putMeal(content: PlanContent, meal: MealPrescription): PlanContent {
  const known = content.mealPrescriptions.some((item) => item.id === meal.id);
  return {
    ...content,
    mealPrescriptions: numbered(
      ordered(
        known
          ? content.mealPrescriptions.map((item) => (item.id === meal.id ? meal : item))
          : [...content.mealPrescriptions, meal],
      ),
    ),
  };
}

export function removeMeal(content: PlanContent, mealId: string): PlanContent {
  return {
    ...content,
    mealPrescriptions: numbered(
      ordered(content.mealPrescriptions.filter((meal) => meal.id !== mealId)),
    ),
  };
}

/** Servings the food can be planned in: katori, pieces and cups first, then plain grams. */
export function usableServings(food: FoodLibraryItem): FoodLibraryItem["servings"] {
  if (!food.classification || !food.basis) return [];
  const known = food.servings.filter((serving) => serving.conversionScaled != null);
  return [
    ...known.filter((serving) => !weighedServing(serving)),
    ...known.filter((serving) => weighedServing(serving)),
  ];
}

/** One of the food's first serving, or 100 g where it is only weighed. */
export function firstPortion(food: FoodLibraryItem): MealFoodItem | null {
  const [serving] = usableServings(food);
  if (!serving) return null;
  const weighed = weighedServing(serving);
  return foodItem(food, serving.id, weighed ? 100 / weighed.amount : 1);
}

/** The same amount of food in another serving, to the nearest half or whole gram. */
export function inServing(item: MealFoodItem, food: FoodLibraryItem, servingId: string): MealFoodItem {
  const serving = food.servings.find((candidate) => candidate.id === servingId);
  const [was, now] = [item.serving.conversionScaled, serving?.conversionScaled];
  if (!serving || !was || !now) return foodItem(food, servingId, 1);
  const amount = (foodQuantity(item) * was) / now;
  const rounded = weighedServing(serving) ? Math.round(amount) : Math.round(amount * 2) / 2;
  return foodItem(food, servingId, Math.min(PLAN_LIMITS.servings, Math.max(rounded, 0.5)));
}

/** Whether the same amount of food can be planned in another serving: 300 g is over 100 × 1 g. */
export function fitsServing(item: MealFoodItem, food: FoodLibraryItem, servingId: string): boolean {
  const serving = food.servings.find((candidate) => candidate.id === servingId);
  const [was, now] = [item.serving.conversionScaled, serving?.conversionScaled];
  return !was || !now || (foodQuantity(item) * was) / now <= PLAN_LIMITS.servings;
}

export function foodItem(food: FoodLibraryItem, servingId: string, quantity: number): MealFoodItem {
  return foodSnapshotFromLibrary(food, servingId, Math.round(quantity * NUTRIENT_SCALE));
}

export function foodQuantity(item: MealFoodItem): number {
  return item.quantityScaled / NUTRIENT_SCALE;
}

/** A new amount of the same serving; an old free-text food has one fixed portion. */
export function withQuantity(item: MealFoodItem, quantity: number): MealFoodItem {
  if (item.snapshotKind !== "calculated") return item;
  return materializeFoodSnapshot({
    ...item,
    quantityScaled: Math.round(quantity * NUTRIENT_SCALE),
  });
}

// Whole plan

export function blankContent(type: PlanTemplateType): PlanContent {
  const empty: PlanContent = { workoutDays: [], mealPrescriptions: [] };
  return {
    workoutDays: type === "nutrition" ? [] : [{ ...newSession(empty), name: "Session 1" }],
    mealPrescriptions: type === "workout" ? [] : [newMeal(empty)],
  };
}

/** Whether taking one part out would leave the plan with nothing in it. */
export function isLastPart(content: PlanContent): boolean {
  return content.workoutDays.length + content.mealPrescriptions.length <= 1;
}

/** Why the draft can't be saved as it is, in words; null when it can. */
export function contentProblem(title: string, content: PlanContent): string | null {
  if (!title.trim()) return "Give the plan a name.";
  const parsed = planContentSchema.safeParse(content);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const field = String(issue?.path[issue.path.length - 1] ?? "");
  if (field === "name") return "Every session, exercise, meal and food needs a name.";
  if (issue?.path.length === 0) return "A plan needs at least one session or meal.";
  return "Part of this plan is longer than it can be. Shorten it to save.";
}

export type PublishChecks = {
  /** Must be fixed before publishing. */
  blocking: string[];
  /** Worth a look; the coach decides. */
  notes: string[];
};

export function publishChecks(
  title: string,
  content: PlanContent,
  expected: { sessionsPerWeek: number; mealsPerDay: number } | null,
): PublishChecks {
  const blocking: string[] = [];
  const notes: string[] = [];
  const problem = contentProblem(title, content);
  if (problem) blocking.push(problem);
  for (const meal of content.mealPrescriptions) {
    if (!meal.localTime) blocking.push(`Set a time for ${meal.name} so reminders work.`);
  }
  // The client would get nothing, so the API refuses these (D-WEB-10), in the same words.
  const gaps = planScheduleGaps(content);
  if (gaps.workouts) blocking.push("Pick a weekday for at least one workout.");
  if (gaps.meals) blocking.push("Pick days for at least one meal.");
  for (const day of content.workoutDays) {
    if (day.weekday == null && !gaps.workouts) notes.push(`${day.name} has no day, so it won’t be scheduled.`);
    if (day.exercises.length === 0) notes.push(`${day.name} has no exercises yet.`);
  }
  for (const meal of content.mealPrescriptions) {
    if (meal.items.length === 0) notes.push(`${meal.name} has no foods yet.`);
    if (!meal.applicableWeekdays?.length && !gaps.meals) {
      notes.push(`${meal.name} has no days, so it won’t be scheduled.`);
    }
  }
  if (expected) {
    const sessions = content.workoutDays.filter((day) => day.weekday != null).length;
    if (content.workoutDays.length > 0 && sessions !== expected.sessionsPerWeek) {
      notes.push(
        `Coaching is set to ${expected.sessionsPerWeek} sessions a week; this plan has ${sessions}.`,
      );
    }
    const counts = WEEK_FROM_MONDAY.map(
      (weekday) =>
        content.mealPrescriptions.filter((meal) => meal.applicableWeekdays?.includes(weekday)).length,
    );
    const off = counts.find((count) => count > 0 && count !== expected.mealsPerDay);
    if (off != null) {
      notes.push(`Coaching is set to ${expected.mealsPerDay} meals a day; this plan has ${off}.`);
    }
  }
  return { blocking, notes };
}

/**
 * Whether the stored copy lost words the coach typed on an exercise: the API
 * fills a newly added exercise from the library, whatever was sent with it.
 * Compared by place: a saved template comes back with new ids.
 */
export function lostInstructions(sent: PlanContent, stored: PlanContent): boolean {
  return sent.workoutDays.some((day, d) =>
    day.exercises.some((item, e) => {
      const kept = stored.workoutDays[d]?.exercises[e];
      return kept != null && (kept.instructions ?? "") !== (item.instructions ?? "");
    }),
  );
}
