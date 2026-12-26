import type { PlanContent, WorkoutExercise, WorkoutSetTarget } from "@fitbud/contracts";
import { PLAN_COMPOSITION_LIMITS, sortedByOrder } from "../plan-composition";

/** A trainer types a rep target between these. */
export const REPS_MIN = 1;
export const REPS_MAX = 100;
export const RPE_MIN = 1;
export const RPE_MAX = 10;
export const REST_MAX_SECONDS = 3600;

/** What every set of an exercise can share. */
export type SharedTargets = Partial<
  Pick<WorkoutSetTarget, "reps" | "loadLabel" | "restSeconds">
>;

function newSet(like: WorkoutSetTarget | undefined): WorkoutSetTarget {
  return {
    id: crypto.randomUUID(),
    order: 1,
    reps: like?.reps ?? null,
    loadLabel: like?.loadLabel ?? null,
    rpe: like?.rpe ?? null,
    restSeconds: like?.restSeconds ?? null,
    notes: null,
  };
}

function mapSets(
  content: PlanContent,
  dayId: string,
  exerciseId: string,
  map: (sets: WorkoutSetTarget[]) => WorkoutSetTarget[],
): PlanContent {
  const update = (exercise: WorkoutExercise): WorkoutExercise => ({
    ...exercise,
    setTargets: map(sortedByOrder(exercise.setTargets)).map((set, index) =>
      set.order === index + 1 ? set : { ...set, order: index + 1 },
    ),
  });
  return {
    ...content,
    workoutDays: content.workoutDays.map((day) =>
      day.id !== dayId
        ? day
        : {
            ...day,
            exercises: day.exercises.map((exercise) =>
              exercise.id === exerciseId ? update(exercise) : exercise,
            ),
          },
    ),
  };
}

/** Fewer sets drops the last ones; more sets repeat the last one's targets. */
export function setSetCount(
  content: PlanContent,
  dayId: string,
  exerciseId: string,
  count: number,
): PlanContent {
  const capped = Math.max(
    1,
    Math.min(PLAN_COMPOSITION_LIMITS.setsPerExercise, Math.round(count) || 1),
  );
  return mapSets(content, dayId, exerciseId, (sets) => {
    const next = sets.slice(0, capped);
    while (next.length < capped) next.push(newSet(next.at(-1)));
    return next;
  });
}

/** Give every set this value. Whatever the patch does not name stays as it was, set by set. */
export function setEverySet(
  content: PlanContent,
  dayId: string,
  exerciseId: string,
  patch: SharedTargets,
): PlanContent {
  return mapSets(content, dayId, exerciseId, (sets) =>
    (sets.length > 0 ? sets : [newSet(undefined)]).map((set) => ({ ...set, ...patch })),
  );
}

/** Repeat set 1's reps, load, RPE and rest on every set. Notes stay with their set. */
export function matchFirstSet(
  content: PlanContent,
  dayId: string,
  exerciseId: string,
): PlanContent {
  return mapSets(content, dayId, exerciseId, (sets) => {
    const first = sets[0];
    if (!first) return sets;
    return sets.map((set) => ({
      ...set,
      reps: first.reps,
      loadLabel: first.loadLabel,
      rpe: first.rpe,
      restSeconds: first.restSeconds,
    }));
  });
}
