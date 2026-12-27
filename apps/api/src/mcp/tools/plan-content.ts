import type {
  ExerciseLibraryItem,
  FoodLibraryItem,
  MealFoodItem,
  MealPrescription,
  PlanContent,
  WorkoutDay,
  WorkoutExercise,
} from "@fitbud/contracts";
import { NUTRIENT_SCALE, planContentSchema } from "@fitbud/contracts";
import {
  LibraryPrescriptionError,
  exercisePrescriptionFromLibrary,
  foodSnapshotFromLibrary,
} from "@fitbud/core";
import { z } from "zod4";
import { createId } from "../../lib/crypto.js";
import { McpToolError, type McpToolContext } from "../tool.js";
import { libraryRow } from "./shared.js";

/** Edit ops shared by templates and client plan drafts (D-AIMCPV2-7). */

const name = z.string().trim().min(1).max(120);
const weekday = z.number().int().min(0).max(6).describe("0 = Sunday … 6 = Saturday.");
const instructions = z.string().trim().max(2000).nullable();

/** One of these picks the day. Names help after a template copy, which gives days new ids. */
const daySelector = { dayId: z.guid().optional(), dayName: name.optional(), weekday: weekday.optional() };

const exercise = {
  libraryItemId: z.guid().describe("From search_library or upsert_library_items."),
  sets: z.number().int().min(1).max(30),
  reps: z.number().int().min(1).max(100).nullable().optional(),
  load: z.string().trim().max(80).nullable().optional().describe('For example "20 kg".'),
  rpe: z.number().min(1).max(10).nullable().optional(),
  restSeconds: z.number().int().min(0).max(3600).nullable().optional(),
};
type ExerciseInput = z.infer<z.ZodObject<typeof exercise>>;

const food = z.object({
  libraryItemId: z.guid(),
  servingId: z.guid().optional().describe("From search_library detail=full. Default: the food's first serving."),
  quantity: z.number().positive().max(100).describe("How many servings."),
});
const exercises = z.array(z.object(exercise)).max(40);
const foods = z.array(food).min(1).max(30);

export const contentOps = [
  z.object({ op: z.literal("add_day"), name, weekday: weekday.optional(), exercises: exercises.default([]) }),
  z.object({ op: z.literal("rename_day"), ...daySelector, name }),
  z.object({ op: z.literal("set_instructions"), ...daySelector, instructions }),
  z.object({ op: z.literal("set_day_exercises"), ...daySelector, exercises }),
  z.object({ op: z.literal("add_exercise"), ...daySelector, ...exercise }),
  z.object({
    op: z.literal("remove_exercise"),
    ...daySelector,
    exerciseId: z.guid().optional(),
    exerciseName: name.optional(),
  }),
  z.object({
    op: z.literal("add_meal"),
    name,
    mealType: z.enum(["breakfast", "lunch", "snack", "dinner", "other"]).optional(),
    weekdays: z.array(weekday).max(7).default([]),
    localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().describe("HH:mm"),
    note: instructions.optional(),
    foods,
  }),
  z.object({
    op: z.literal("set_meal_foods"),
    mealId: z.guid().optional(),
    mealName: name.optional(),
    foods,
    note: instructions.optional(),
  }),
] as const;
export const contentOp = z.discriminatedUnion("op", contentOps);
export type ContentOp = z.infer<typeof contentOp>;

export const EMPTY_CONTENT: PlanContent = { workoutDays: [], mealPrescriptions: [] };

/** Each distinct item is one internal read, so a call stays bounded. */
const MAX_LIBRARY_ITEMS = 40;

type LibraryRows = {
  exercises: Map<string, ExerciseLibraryItem>;
  foods: Map<string, FoodLibraryItem>;
};

async function loadLibraryRows(ctx: McpToolContext, ops: readonly ContentOp[]): Promise<LibraryRows> {
  const exerciseIds = new Set<string>();
  const foodIds = new Set<string>();
  for (const op of ops) {
    if (op.op === "add_exercise") exerciseIds.add(op.libraryItemId);
    if (op.op === "add_day" || op.op === "set_day_exercises") {
      for (const item of op.exercises) exerciseIds.add(item.libraryItemId);
    }
    if (op.op === "add_meal" || op.op === "set_meal_foods") {
      for (const item of op.foods) foodIds.add(item.libraryItemId);
    }
  }
  if (exerciseIds.size + foodIds.size > MAX_LIBRARY_ITEMS) {
    throw new McpToolError("Nothing was changed. That is too many library items for one call. Send fewer ops.");
  }
  const load = async <K extends "exercises" | "foods">(kind: K, ids: Set<string>, missing: string) =>
    new Map(
      await Promise.all(
        [...ids].map(async (id) => {
          const row = await libraryRow(ctx, kind, id);
          if (!row) throw new McpToolError(missing, "denied");
          return [id, row] as const;
        }),
      ),
    );
  const [exerciseRows, foodRows] = await Promise.all([
    load("exercises", exerciseIds, "Nothing was changed. One of those exercises is not in the library."),
    load("foods", foodIds, "Nothing was changed. One of those foods is not in the library."),
  ]);
  return { exercises: exerciseRows, foods: foodRows };
}

const LIBRARY_REFUSALS: Record<string, string> = {
  LIBRARY_ITEM_ARCHIVED: "Nothing was changed. Archived library items cannot be added.",
  LIBRARY_FOOD_INCOMPLETE: "Nothing was changed. One of those foods has no nutrition basis yet. Complete it first.",
  LIBRARY_SERVING_NOT_FOUND: "Nothing was changed. One of those foods does not have that serving.",
};

function fromLibrary<T>(build: () => T): T {
  try {
    return build();
  } catch (error) {
    if (error instanceof LibraryPrescriptionError) {
      throw new McpToolError(LIBRARY_REFUSALS[error.code] ?? "Nothing was changed. A library item could not be used.");
    }
    throw error;
  }
}

function buildExercise(input: ExerciseInput, order: number, rows: LibraryRows): WorkoutExercise {
  const built = fromLibrary(() =>
    exercisePrescriptionFromLibrary(
      rows.exercises.get(input.libraryItemId)!,
      order,
      createId,
      Array.from({ length: input.sets }, (_, index) => ({
        order: index + 1,
        reps: input.reps ?? null,
        loadLabel: input.load ?? null,
        rpe: input.rpe ?? null,
      })),
    ),
  );
  return {
    ...built,
    setTargets: built.setTargets.map((set) => ({ ...set, restSeconds: input.restSeconds ?? null })),
  };
}

function buildFood(input: z.infer<typeof food>, rows: LibraryRows): MealFoodItem {
  const row = rows.foods.get(input.libraryItemId)!;
  const servingId = input.servingId ?? row.servings.find((serving) => serving.conversionScaled !== null)?.id ?? "";
  return fromLibrary(() => foodSnapshotFromLibrary(row, servingId, Math.round(input.quantity * NUTRIENT_SCALE)));
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Exactly one match, or a refusal: editing the wrong day is worse than asking again. */
function only<T>(matches: T[], what: "day" | "meal"): T {
  if (matches.length === 1) return matches[0]!;
  throw new McpToolError(
    matches.length === 0
      ? `Nothing was changed. That ${what} was not found.`
      : `Nothing was changed. More than one ${what} matches. Use its id.`,
  );
}

function findDay(content: PlanContent, op: { dayId?: string; dayName?: string; weekday?: number }): WorkoutDay {
  if (op.dayId === undefined && op.dayName === undefined && op.weekday === undefined) {
    throw new McpToolError("Nothing was changed. Say which day with dayId, dayName or weekday.");
  }
  return only(
    content.workoutDays.filter(
      (day) =>
        (op.dayId === undefined || day.id === op.dayId) &&
        (op.dayName === undefined || sameName(day.name, op.dayName)) &&
        (op.weekday === undefined || day.weekday === op.weekday),
    ),
    "day",
  );
}

function findMeal(content: PlanContent, op: { mealId?: string; mealName?: string }): MealPrescription {
  if (op.mealId === undefined && op.mealName === undefined) {
    throw new McpToolError("Nothing was changed. Say which meal with mealId or mealName.");
  }
  return only(
    content.mealPrescriptions.filter(
      (meal) =>
        (op.mealId === undefined || meal.id === op.mealId) &&
        (op.mealName === undefined || sameName(meal.name, op.mealName)),
    ),
    "meal",
  );
}

function removeExercise(day: WorkoutDay, op: { exerciseId?: string; exerciseName?: string }) {
  if (op.exerciseId === undefined && op.exerciseName === undefined) {
    throw new McpToolError("Nothing was changed. Say which exercise with exerciseId or exerciseName.");
  }
  const kept = day.exercises.filter(
    (item) =>
      !(
        (op.exerciseId === undefined || item.id === op.exerciseId) &&
        (op.exerciseName === undefined || sameName(item.name, op.exerciseName))
      ),
  );
  if (kept.length === day.exercises.length) {
    throw new McpToolError("Nothing was changed. That exercise was not found on that day.");
  }
  day.exercises = kept.map((item, index) => ({ ...item, order: index + 1 }));
}

function applyOp(content: PlanContent, op: ContentOp, rows: LibraryRows): void {
  switch (op.op) {
    case "add_day":
      content.workoutDays.push({
        id: createId(),
        order: content.workoutDays.length + 1,
        name: op.name,
        weekday: op.weekday ?? null,
        required: true,
        exercises: op.exercises.map((item, index) => buildExercise(item, index + 1, rows)),
      });
      return;
    case "add_meal":
      content.mealPrescriptions.push({
        id: createId(),
        order: content.mealPrescriptions.length + 1,
        name: op.name,
        mealType: op.mealType ?? null,
        applicableWeekdays: [...new Set(op.weekdays)],
        localTime: op.localTime ?? null,
        required: true,
        scheduleHint: null,
        instructions: op.note ?? null,
        photoRequired: false,
        items: op.foods.map((item) => buildFood(item, rows)),
      });
      return;
    case "set_meal_foods": {
      const meal = findMeal(content, op);
      meal.items = op.foods.map((item) => buildFood(item, rows));
      if (op.note !== undefined) meal.instructions = op.note;
      return;
    }
    case "rename_day":
      findDay(content, op).name = op.name;
      return;
    case "set_instructions":
      findDay(content, op).instructions = op.instructions;
      return;
    case "remove_exercise":
      removeExercise(findDay(content, op), op);
      return;
    case "add_exercise": {
      const day = findDay(content, op);
      day.exercises.push(buildExercise(op, day.exercises.length + 1, rows));
      return;
    }
    case "set_day_exercises":
      findDay(content, op).exercises = op.exercises.map((item, index) => buildExercise(item, index + 1, rows));
  }
}

/** Applies every op or none. Names and nutrients come from the library, never from the AI app. */
export async function applyContentOps(
  ctx: McpToolContext,
  content: PlanContent,
  ops: readonly ContentOp[],
): Promise<PlanContent> {
  const rows = await loadLibraryRows(ctx, ops);
  const next = structuredClone(content);
  for (const op of ops) applyOp(next, op, rows);
  // Checked here so callers can refuse before they save a copy. Empty content is theirs to explain.
  const empty = next.workoutDays.length + next.mealPrescriptions.length === 0;
  if (!empty && !planContentSchema.safeParse(next).success) {
    throw new McpToolError(
      "Nothing was changed. The result is more than a plan can hold: 14 days, 12 meals, and a limited number of exercises or foods in each.",
    );
  }
  return next;
}

const MAX_BODY_BYTES = 64 * 1024;

export function assertBodyFits(body: unknown): void {
  if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_BODY_BYTES) {
    throw new McpToolError("Nothing was changed. The result is too large for one call. Send fewer ops.");
  }
}

/** Days and meals in enough detail to show the trainer before they agree. */
export function contentDetail(content: PlanContent) {
  return {
    workoutDays: content.workoutDays.map((day) => ({
      id: day.id,
      name: day.name,
      weekday: day.weekday ?? null,
      exercises: day.exercises.map((item) => ({
        id: item.id,
        name: item.name,
        libraryId: item.sourceExerciseLibraryItemId ?? null,
        sets: item.setTargets.length,
        reps: item.setTargets[0]?.reps ?? null,
        load: item.setTargets[0]?.loadLabel ?? null,
      })),
    })),
    meals: content.mealPrescriptions.map((meal) => ({
      id: meal.id,
      name: meal.name,
      weekdays: meal.applicableWeekdays ?? [],
      foods: meal.items.map((item) => ({
        name: item.name,
        quantity: item.quantityScaled / NUTRIENT_SCALE,
        serving: item.serving.label,
      })),
    })),
  };
}
