import { describe, expect, it } from "vitest";
import type { PlanContent, WorkoutSetTarget } from "@fitbud/contracts";
import { matchFirstSet, setEverySet, setSetCount } from "./prescription";

const DAY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EXERCISE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function set(order: number, over: Partial<WorkoutSetTarget> = {}): WorkoutSetTarget {
  return {
    id: `cccccccc-cccc-4ccc-8ccc-cccccccccc${String(order).padStart(2, "0")}`,
    order,
    reps: 8,
    loadLabel: "40 kg",
    rpe: null,
    restSeconds: 90,
    notes: null,
    ...over,
  };
}

function plan(sets: WorkoutSetTarget[]): PlanContent {
  return {
    workoutDays: [
      {
        id: DAY,
        order: 1,
        name: "Lower A",
        weekday: 2,
        required: true,
        exercises: [
          {
            id: EXERCISE,
            order: 1,
            name: "Back squat",
            instructions: "Brace",
            primaryMuscles: ["quads"],
            secondaryMuscles: [],
            equipment: ["barbell"],
            difficulty: null,
            setTargets: sets,
          },
        ],
      },
    ],
    mealPrescriptions: [],
  };
}

const setsOf = (content: PlanContent) => content.workoutDays[0]!.exercises[0]!.setTargets;

const PYRAMID = [
  set(1, { reps: 12, loadLabel: "30 kg", rpe: 7, notes: "Warm up" }),
  set(2, { reps: 10, loadLabel: "35 kg", rpe: 8 }),
  set(3, { reps: 8, loadLabel: "40 kg", rpe: 9 }),
];

describe("setSetCount", () => {
  it("repeats the last set's targets when sets are added", () => {
    const sets = setsOf(setSetCount(plan(PYRAMID), DAY, EXERCISE, 5));
    expect(sets.map((s) => s.reps)).toEqual([12, 10, 8, 8, 8]);
    expect(sets.map((s) => s.loadLabel).at(-1)).toBe("40 kg");
    expect(sets.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(sets.map((s) => s.id)).size).toBe(5);
    expect(sets.at(-1)!.notes).toBeNull();
  });

  it("drops the last sets and leaves the others alone", () => {
    expect(setsOf(setSetCount(plan(PYRAMID), DAY, EXERCISE, 2))).toEqual(PYRAMID.slice(0, 2));
  });

  it("stays between 1 and the limit", () => {
    expect(setsOf(setSetCount(plan(PYRAMID), DAY, EXERCISE, 0))).toHaveLength(1);
    expect(setsOf(setSetCount(plan(PYRAMID), DAY, EXERCISE, 99))).toHaveLength(30);
  });
});

describe("setEverySet", () => {
  it("changes one target on every set and never flattens the others", () => {
    const sets = setsOf(setEverySet(plan(PYRAMID), DAY, EXERCISE, { restSeconds: 120 }));
    expect(sets.map((s) => s.restSeconds)).toEqual([120, 120, 120]);
    expect(sets.map((s) => s.reps)).toEqual([12, 10, 8]);
    expect(sets.map((s) => s.loadLabel)).toEqual(["30 kg", "35 kg", "40 kg"]);
    expect(sets.map((s) => s.rpe)).toEqual([7, 8, 9]);
    expect(sets[0]!.notes).toBe("Warm up");
  });

  it("starts a first set on an exercise that has none", () => {
    const sets = setsOf(setEverySet(plan([]), DAY, EXERCISE, { reps: 10 }));
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ order: 1, reps: 10, loadLabel: null, restSeconds: null });
  });
});

describe("matchFirstSet", () => {
  it("copies set 1 onto every set and keeps each set's note", () => {
    const sets = setsOf(
      matchFirstSet(plan([PYRAMID[0]!, { ...PYRAMID[1]!, notes: "Slow" }]), DAY, EXERCISE),
    );
    expect(sets.map((s) => [s.reps, s.loadLabel, s.rpe, s.notes])).toEqual([
      [12, "30 kg", 7, "Warm up"],
      [12, "30 kg", 7, "Slow"],
    ]);
  });
});
