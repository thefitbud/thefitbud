import { describe, expect, it } from "vitest";
import type {
  ExerciseLibraryItem,
  FoodLibraryItem,
  MealFoodItem,
  PlanContent,
  WorkoutExercise,
} from "@fitbud/contracts";
import { planChanges } from "./planChanges";
import {
  blankContent,
  contentProblem,
  copySession,
  firstPortion,
  fitsServing,
  inServing,
  isLastPart,
  kgLabel,
  kgOf,
  newMeal,
  newSession,
  publishChecks,
  putExercise,
  putMeal,
  putSession,
  removeExercise,
  removeMeal,
  removeSession,
  setsMatch,
  swapExercise,
  withQuantity,
  withSetCount,
} from "./planEdit";
import { foodPortion } from "./planModel";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function exercise(n: number, name: string, order: number, load: string | null = "12 kg"): WorkoutExercise {
  return {
    id: uuid(n),
    order,
    name,
    instructions: null,
    primaryMuscles: ["chest"],
    secondaryMuscles: [],
    equipment: ["dumbbell"],
    difficulty: null,
    setTargets: [1, 2, 3].map((set) => ({
      id: uuid(n * 10 + set),
      order: set,
      reps: 10,
      loadLabel: load,
      rpe: null,
      restSeconds: 60,
    })),
  };
}

const content: PlanContent = {
  workoutDays: [
    {
      id: uuid(1),
      order: 1,
      name: "Upper body A",
      weekday: 1,
      required: true,
      instructions: null,
      exercises: [exercise(11, "Dumbbell press", 1), exercise(12, "Seated row", 2)],
    },
    {
      id: uuid(2),
      order: 2,
      name: "Lower body A",
      weekday: 4,
      required: true,
      instructions: null,
      exercises: [exercise(21, "Goblet squat", 1)],
    },
  ],
  mealPrescriptions: [
    {
      id: uuid(3),
      order: 1,
      name: "Breakfast",
      mealType: "breakfast",
      applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
      localTime: "08:00",
      required: true,
      scheduleHint: null,
      instructions: null,
      photoRequired: false,
      items: [],
    },
  ],
};
const [upper, lower] = content.workoutDays as [
  PlanContent["workoutDays"][number],
  PlanContent["workoutDays"][number],
];
const lines = (after: PlanContent) =>
  planChanges(content, after).items.map((item) => `${item.title} | ${item.line}`);

describe("editing a plan", () => {
  it("swaps the days of two sessions when one moves to a taken weekday", () => {
    const next = putSession(content, { ...upper, weekday: 4 });
    expect(next.workoutDays.map((day) => [day.name, day.weekday])).toEqual([
      ["Upper body A", 4],
      ["Lower body A", 1],
    ]);
    expect(content.workoutDays[0]?.weekday).toBe(1);
  });

  it("leaves the other session alone when a new one is added on its day", () => {
    const next = putSession(content, { ...newSession(content), name: "Extra", weekday: 1 });
    expect(next.workoutDays.map((day) => day.weekday)).toEqual([1, 4, 1]);
  });

  it("puts a new session on the first free day and copies with new ids", () => {
    expect(newSession(content).weekday).toBe(2);
    const copy = copySession(content, upper);
    expect(copy.weekday).toBe(2);
    expect(copy.id).not.toBe(upper.id);
    expect(copy.exercises[0]?.id).not.toBe(upper.exercises[0]?.id);
    expect(copy.exercises[0]?.setTargets[0]?.id).not.toBe(
      upper.exercises[0]?.setTargets[0]?.id,
    );
  });

  it("moves an exercise to its new place and renumbers the rest", () => {
    const next = putExercise(content, upper.id, upper.exercises[1]!, 1);
    expect(next.workoutDays[0]?.exercises.map((item) => [item.order, item.name])).toEqual([
      [1, "Seated row"],
      [2, "Dumbbell press"],
    ]);
  });

  it("adds sets like the last one and never goes below one", () => {
    const sets = upper.exercises[0]!.setTargets;
    const five = withSetCount(sets, 5);
    expect(five.map((set) => [set.order, set.reps, set.loadLabel])).toEqual(
      [1, 2, 3, 4, 5].map((order) => [order, 10, "12 kg"]),
    );
    expect(new Set(five.map((set) => set.id)).size).toBe(5);
    expect(withSetCount(sets, 0)).toHaveLength(1);
  });

  it("clears the weight on a swap and keeps sets, reps and rest", () => {
    const item: ExerciseLibraryItem = {
      id: uuid(90),
      ownership: "global",
      trainerUserId: null,
      name: "Barbell bench press",
      instructions: null,
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      equipment: ["barbell"],
      difficulty: null,
      status: "active",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };
    const next = swapExercise(upper.exercises[0]!, item);
    expect(next).toMatchObject({
      id: upper.exercises[0]!.id,
      name: "Barbell bench press",
      sourceExerciseLibraryItemId: uuid(90),
    });
    expect(next.setTargets.map((set) => [set.reps, set.loadLabel, set.restSeconds])).toEqual([
      [10, null, 60],
      [10, null, 60],
      [10, null, 60],
    ]);
  });

  it("reads kilos only from a plain weight", () => {
    expect(["12 kg", "12.5kg", "Moderate", "2 x 12 kg", null].map(kgOf)).toEqual([
      12, 12.5, null, null, null,
    ]);
    expect(kgLabel(12.5)).toBe("12.5 kg");
  });

  it("knows when sets differ", () => {
    const sets = upper.exercises[0]!.setTargets;
    expect(setsMatch(sets)).toBe(true);
    expect(setsMatch([{ ...sets[0]!, reps: 8 }, sets[1]!])).toBe(false);
  });

  it("makes blank plans the API accepts, and names what is missing", () => {
    for (const type of ["workout", "nutrition", "combined"] as const) {
      expect(contentProblem("New", blankContent(type))).toBeNull();
    }
    expect(contentProblem(" ", content)).toBe("Give the plan a name.");
    expect(contentProblem("New", { workoutDays: [], mealPrescriptions: [] })).toBe(
      "A plan needs at least one session or meal.",
    );
    expect(contentProblem("New", putSession(content, { ...upper, name: "" }))).toBe(
      "Every session, exercise, meal and food needs a name.",
    );
  });

  it("keeps the last part of a plan", () => {
    expect(isLastPart(content)).toBe(false);
    const one = removeSession(removeMeal(content, uuid(3)), lower.id);
    expect(isLastPart(one)).toBe(true);
  });

  it("suggests the first kind of meal the plan does not have", () => {
    expect(newMeal(content)).toMatchObject({ name: "Lunch", localTime: "13:00" });
  });

  it("blocks a meal without a time and only notes the rest", () => {
    const meal = { ...newMeal(content), name: "Pre-workout", localTime: null };
    const checks = publishChecks("Plan", putMeal(content, meal), {
      sessionsPerWeek: 3,
      mealsPerDay: 2,
    });
    expect(checks.blocking).toEqual(["Set a time for Pre-workout so reminders work."]);
    expect(checks.notes).toEqual([
      "Breakfast has no foods yet.",
      "Pre-workout has no foods yet.",
      "Coaching is set to 3 sessions a week; this plan has 2.",
    ]);
  });
});

describe("publishing a plan with nothing on the calendar", () => {
  const unscheduled: PlanContent = {
    workoutDays: content.workoutDays.map((day) => ({ ...day, weekday: null })),
    mealPrescriptions: content.mealPrescriptions.map((meal) => ({
      ...meal,
      applicableWeekdays: [],
    })),
  };

  it("is blocked for workouts and for meals, said once each", () => {
    const checks = publishChecks("Plan", unscheduled, null);
    expect(checks.blocking).toEqual([
      "Pick a weekday for at least one workout.",
      "Pick days for at least one meal.",
    ]);
    expect(checks.notes.join(" ")).not.toContain("scheduled");
  });

  it("is only noted while something is scheduled", () => {
    const [first, ...rest] = unscheduled.workoutDays;
    const checks = publishChecks(
      "Plan",
      { ...content, workoutDays: [{ ...first!, weekday: 1 }, ...rest] },
      null,
    );
    expect(checks.blocking).toEqual([]);
    expect(checks.notes).toContain(`${rest[0]!.name} has no day, so it won’t be scheduled.`);
  });
});

describe("food amounts", () => {
  const rice: FoodLibraryItem = {
    id: uuid(80),
    ownership: "global",
    trainerUserId: null,
    name: "Rice, boiled",
    cuisineRegion: "global",
    classification: "generic_food",
    basis: "per_100_g",
    energyKcalScaled: 130_000_000,
    proteinScaled: 2_700_000,
    carbsScaled: 28_000_000,
    fatScaled: 300_000,
    servings: [
      // As the library stores it: named 100 g, one gram.
      { id: uuid(81), label: "100 g", unit: "g", conversionScaled: 1_000_000 },
      { id: uuid(82), label: "1 katori (150 g)", unit: "katori", conversionScaled: 150_000_000 },
    ],
    notes: null,
    description: null,
    status: "active",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  };
  const kcal = (item: MealFoodItem) => Math.round(item.calculated.energyKcalScaled! / 1_000_000);

  it("starts with a katori, and keeps the amount when the coach picks grams", () => {
    const katori = firstPortion(rice)!;
    expect([foodPortion(katori), kcal(katori)]).toEqual(["1 katori (150 g)", 195]);
    const half = withQuantity(katori, 0.5);
    const grams = inServing(half, rice, uuid(81));
    expect([foodPortion(grams), kcal(grams)]).toEqual(["75 g", 98]);
    expect(foodPortion(inServing(grams, rice, uuid(82)))).toBe("½ × 1 katori (150 g)");
  });

  it("knows a portion too big for plain grams", () => {
    const [grams, katori] = [uuid(81), uuid(82)];
    const one = firstPortion(rice)!;
    expect(fitsServing(withQuantity(one, 0.5), rice, grams)).toBe(true);
    expect(fitsServing(withQuantity(one, 2), rice, grams)).toBe(false);
    expect(fitsServing(withQuantity(one, 2), rice, katori)).toBe(true);
  });

  it("starts at 100 g for a food that is only weighed", () => {
    const item = firstPortion({ ...rice, servings: rice.servings.slice(0, 1) })!;
    expect([foodPortion(item), kcal(item)]).toEqual(["100 g", 130]);
  });
});

describe("what a draft changes", () => {
  it("says nothing when nothing differs", () => {
    expect(planChanges(content, content)).toEqual({ whole: false, items: [] });
  });

  it("puts old and new work side by side", () => {
    const press = upper.exercises[0]!;
    const next = putExercise(
      content,
      upper.id,
      { ...press, setTargets: withSetCount(press.setTargets, 4) },
      1,
    );
    expect(lines(next)).toEqual([
      "Upper body A · Dumbbell press | 3 sets × 10 reps · 12 kg → 4 sets × 10 reps · 12 kg",
    ]);
  });

  it("names only the rest time when nothing else changed", () => {
    const press = upper.exercises[0]!;
    const setTargets = press.setTargets.map((set) => ({ ...set, restSeconds: 90 }));
    expect(lines(putExercise(content, upper.id, { ...press, setTargets }, 1))).toEqual([
      "Upper body A · Dumbbell press | 60 s rest → 90 s rest",
    ]);
  });

  it("lists added, removed, moved and reordered parts", () => {
    expect(lines(removeExercise(content, upper.id, upper.exercises[0]!.id))).toEqual([
      "Upper body A · Dumbbell press | Removed",
    ]);
    expect(lines(putExercise(content, upper.id, upper.exercises[1]!, 1))).toEqual([
      "Upper body A | Exercises in a new order",
    ]);
    expect(lines(putSession(content, { ...upper, weekday: 4 }))).toEqual([
      "Upper body A | Mon → Thu",
      "Lower body A | Thu → Mon",
    ]);
    expect(lines(removeSession(content, lower.id))).toEqual(["Lower body A | Session removed"]);
    expect(lines(putMeal(content, { ...content.mealPrescriptions[0]!, localTime: "09:00" }))).toEqual(
      ["Breakfast | 8:00 am → 9:00 am"],
    );
  });

  it("outlines the plan when a template replaced all of it", () => {
    const other = { workoutDays: [copySession(content, upper)], mealPrescriptions: [] };
    expect(planChanges(content, other)).toEqual({
      whole: true,
      items: [{ title: "Tue · Upper body A copy", line: "2 exercises · 6 sets" }],
    });
  });
});
