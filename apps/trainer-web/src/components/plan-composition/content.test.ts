import { describe, expect, it } from "vitest";
import type { PlanContent, WorkoutDay } from "@fitbud/contracts";
import {
  PLAN_COMPOSITION_LIMITS,
  createMeal,
  createWorkoutDay,
  createWorkoutExercise,
  duplicateWorkoutDay,
  moveExerciseToDay,
  planContentError,
  swapMealOrder,
} from "./content";

function day(order: number, weekday: number | null, names: string[]): WorkoutDay {
  return {
    ...createWorkoutDay(order, weekday),
    exercises: names.map((name, i) => ({ ...createWorkoutExercise(i + 1), name })),
  };
}

const names = (d: WorkoutDay) => d.exercises.map((exercise) => exercise.name);

describe("moveExerciseToDay", () => {
  it("takes the exercise and its sets to the end of the other workout", () => {
    const from = day(1, 1, ["Squat", "Row"]);
    const to = day(2, 3, ["Press"]);
    const content: PlanContent = { workoutDays: [from, to], mealPrescriptions: [] };
    const squat = from.exercises[0]!;
    const next = moveExerciseToDay(content, from.id, squat.id, to.id);
    expect(names(next.workoutDays[0]!)).toEqual(["Row"]);
    expect(names(next.workoutDays[1]!)).toEqual(["Press", "Squat"]);
    expect(next.workoutDays[0]!.exercises[0]!.order).toBe(1);
    expect(next.workoutDays[1]!.exercises[1]).toEqual({ ...squat, order: 2 });
  });

  it("changes nothing when the other workout is full or is not there", () => {
    const from = day(1, 1, ["Squat"]);
    const full = day(
      2,
      3,
      Array.from({ length: PLAN_COMPOSITION_LIMITS.exercisesPerDay }, (_, i) => `Exercise ${i}`),
    );
    const content: PlanContent = { workoutDays: [from, full], mealPrescriptions: [] };
    const id = from.exercises[0]!.id;
    expect(moveExerciseToDay(content, from.id, id, full.id)).toBe(content);
    expect(moveExerciseToDay(content, from.id, id, "nowhere")).toBe(content);
    expect(moveExerciseToDay(content, from.id, id, from.id)).toBe(content);
  });
});

describe("swapMealOrder", () => {
  it("trades the two places and leaves the other meals", () => {
    const meals = [createMeal(1), createMeal(2), createMeal(3)];
    const next = swapMealOrder(
      { workoutDays: [], mealPrescriptions: meals },
      meals[0]!.id,
      meals[2]!.id,
    );
    expect(next.mealPrescriptions.map((meal) => meal.order)).toEqual([3, 2, 1]);
  });
});

describe("duplicateWorkoutDay", () => {
  it("copies the workout's note with it, onto the next free weekday", () => {
    const source = { ...day(1, 1, ["Squat"]), instructions: "Go easy after travel." };
    const next = duplicateWorkoutDay({ workoutDays: [source], mealPrescriptions: [] }, source.id);
    expect(next.workoutDays[1]).toMatchObject({
      name: source.name,
      weekday: 2,
      instructions: "Go easy after travel.",
    });
    expect(next.workoutDays[1]!.exercises[0]!.id).not.toBe(source.exercises[0]!.id);
  });
});

describe("planContentError", () => {
  it("never repeats the validator's own words", () => {
    const workout = day(1, 1, ["Squat"]);
    expect(planContentError({ workoutDays: [], mealPrescriptions: [] })).toMatch(
      /at least one workout day or meal/,
    );
    const broken = { ...workout, order: 99 };
    expect(planContentError({ workoutDays: [broken], mealPrescriptions: [] })).toBe(
      "Something in this plan can't be saved. Undo the last change.",
    );
    expect(planContentError({ workoutDays: [workout], mealPrescriptions: [] })).toBeNull();
  });
});
