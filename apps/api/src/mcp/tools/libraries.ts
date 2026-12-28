import type {
  CreateExerciseLibraryItemRequest,
  CreateFoodLibraryItemRequest,
  ExerciseLibraryItem,
  FoodLibraryItem,
} from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { cursor, detailLevel, libraryRow, pageLimit } from "./shared.js";

type ExerciseList = { items: ExerciseLibraryItem[]; nextCursor: string | null };
type FoodList = { items: FoodLibraryItem[]; nextCursor: string | null };

const exerciseFields = z.object({
  name: z.string().trim().min(1).max(120),
  instructions: z.string().trim().max(2000).nullable().optional(),
  primaryMuscles: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  secondaryMuscles: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  equipment: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).nullable().optional(),
});

const foodServing = z.object({
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(40),
  conversion: z.number().positive().max(5000).describe("Grams or millilitres in one serving."),
});

const foodFields = z.object({
  name: z.string().trim().min(1).max(120),
  classification: z
    .enum(["raw_ingredient", "generic_food", "prepared_food", "branded_product"])
    .optional()
    .describe("Required for a new food."),
  basis: z.enum(["per_100_g", "per_100_ml"]).optional().describe("Required for a new food."),
  notes: z.string().trim().max(2000).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  energyKcal: z.number().nonnegative().max(2000).nullable().optional(),
  proteinGrams: z.number().nonnegative().max(100).nullable().optional(),
  carbsGrams: z.number().nonnegative().max(100).nullable().optional(),
  fatGrams: z.number().nonnegative().max(100).nullable().optional(),
  servings: z
    .array(foodServing)
    .min(1)
    .max(12)
    .optional()
    .describe("Required for a new food. On an edit it replaces every serving, so leave it out to keep them."),
});

const unscaled = (value: number | null) => (value === null ? null : value / NUTRIENT_SCALE);

function exerciseSummary(item: ExerciseLibraryItem) {
  return {
    id: item.id,
    name: item.name,
    ownership: item.ownership,
    primaryMuscles: item.primaryMuscles,
    equipment: item.equipment,
    difficulty: item.difficulty,
  };
}

function foodSummary(item: FoodLibraryItem) {
  return {
    id: item.id,
    name: item.name,
    ownership: item.ownership,
    classification: item.classification,
    cuisineRegion: item.cuisineRegion,
  };
}

function exerciseFull(item: ExerciseLibraryItem) {
  return { ...exerciseSummary(item), secondaryMuscles: item.secondaryMuscles, instructions: item.instructions };
}

function foodFull(item: FoodLibraryItem) {
  return {
    ...foodSummary(item),
    basis: item.basis,
    energyKcal: unscaled(item.energyKcalScaled),
    proteinGrams: unscaled(item.proteinScaled),
    carbsGrams: unscaled(item.carbsScaled),
    fatGrams: unscaled(item.fatScaled),
    servings: item.servings
      .filter((serving) => serving.conversionScaled !== null)
      .map((serving) => ({
        servingId: serving.id,
        label: serving.label,
        unit: serving.unit,
        conversion: unscaled(serving.conversionScaled),
      })),
  };
}

export const searchLibrary = defineTool({
  name: "search_library",
  title: "Search exercises and foods",
  description:
    "Search the trainer's exercise and food libraries (global plus own). Returns id, name, ownership and key labels. detail=full adds food servings and exercise instructions. No media URLs. Default 15.",
  input: {
    kind: z.enum(["exercise", "food", "both"]).default("both"),
    query: z.string().trim().min(1).max(120).optional().describe("Name search."),
    muscle: z.string().trim().min(1).max(80).optional().describe("Exercise primary muscle filter."),
    cuisine: z
      .enum(["indian", "indian_pantry", "global"])
      .optional()
      .describe("Foods only. Filters each page, so a page can be short; follow nextCursor."),
    limit: pageLimit(15),
    cursor,
    detail: detailLevel,
  },
  access: "read",
  capability: "libraries",
  run: async ({ rest }, args) => {
    const out: {
      exercises?: Array<ReturnType<typeof exerciseSummary>>;
      foods?: Array<ReturnType<typeof foodSummary>>;
      nextCursor?: string | null;
    } = {};
    if (args.kind === "exercise" || args.kind === "both") {
      const page = await rest.get<ExerciseList>("/libraries/exercises", {
        q: args.query,
        primaryMuscle: args.muscle,
        limit: args.limit,
        cursor: args.cursor,
      });
      out.exercises = page.items.map(args.detail === "full" ? exerciseFull : exerciseSummary);
      out.nextCursor = page.nextCursor;
    }
    if (args.kind === "food" || args.kind === "both") {
      const page = await rest.get<FoodList>("/libraries/foods", {
        q: args.query,
        limit: args.limit,
        cursor: args.kind === "food" ? args.cursor : undefined,
      });
      out.foods = page.items
        .filter((item) => !args.cuisine || item.cuisineRegion === args.cuisine)
        .map(args.detail === "full" ? foodFull : foodSummary);
      if (args.kind === "food") out.nextCursor = page.nextCursor;
    }
    return out;
  },
});

const libraryItemInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("exercise"),
    id: z.guid().optional().describe("Set to edit an existing trainer-owned exercise."),
    ...exerciseFields.shape,
  }),
  z.object({
    kind: z.literal("food"),
    id: z.guid().optional().describe("Set to edit an existing trainer-owned food."),
    ...foodFields.shape,
  }),
]);

type LibraryItemInput = z.infer<typeof libraryItemInput>;
type LibraryRow = ExerciseLibraryItem | FoodLibraryItem;

const LIBRARIES = { exercise: "exercises", food: "foods" } as const;
const ROUTES = { exercise: "/libraries/exercises", food: "/libraries/foods" } as const;
const WORDS = { exercise: ["Exercise", "exercises"], food: ["Food", "foods"] } as const;

/** The row an edit is for, checked before the first write so a refusal changes nothing. */
async function rowToEdit(ctx: McpToolContext, item: LibraryItemInput): Promise<LibraryRow | null> {
  if (!item.id) return null;
  const [one, many] = WORDS[item.kind];
  const row = await libraryRow(ctx, LIBRARIES[item.kind], item.id);
  if (!row) throw new McpToolError(`Nothing was changed. ${one} not found.`, "denied");
  if (row.ownership === "global") {
    throw new McpToolError(`Nothing was changed. Global ${many} cannot be edited.`, "denied");
  }
  return row;
}

/** Null when a serving has no weight yet, because REST would refuse it back. */
function keptServings(row: FoodLibraryItem | null) {
  if (!row || row.servings.length === 0) return null;
  const servings = row.servings.flatMap(({ label, unit, conversionScaled }) =>
    conversionScaled === null ? [] : [{ label, unit, conversion: conversionScaled / NUTRIENT_SCALE }],
  );
  return servings.length === row.servings.length ? servings : null;
}

/** REST replaces the whole row, so an edit keeps every field the trainer did not mention. */
function libraryBody(
  item: LibraryItemInput,
  current: LibraryRow | null,
): CreateExerciseLibraryItemRequest | CreateFoodLibraryItemRequest {
  if (item.kind === "exercise") {
    const row = current as ExerciseLibraryItem | null;
    return {
      name: item.name,
      instructions: item.instructions === undefined ? row?.instructions : item.instructions,
      primaryMuscles: item.primaryMuscles ?? row?.primaryMuscles,
      secondaryMuscles: item.secondaryMuscles ?? row?.secondaryMuscles,
      equipment: item.equipment ?? row?.equipment,
      difficulty: item.difficulty === undefined ? row?.difficulty : item.difficulty,
    };
  }
  const row = current as FoodLibraryItem | null;
  const keep = <T>(value: T | undefined, before: T | undefined) => (value === undefined ? before : value);
  const classification = item.classification ?? row?.classification;
  const basis = item.basis ?? row?.basis;
  const servings = item.servings ?? keptServings(row);
  if (!classification || !basis || !servings) {
    throw new McpToolError(
      `Nothing was changed. ${item.name} needs classification, basis and servings. Ask the trainer; do not guess them.`,
    );
  }
  return {
    name: item.name,
    classification,
    basis,
    servings,
    notes: keep(item.notes, row?.notes),
    description: keep(item.description, row?.description),
    energyKcal: keep(item.energyKcal, row ? unscaled(row.energyKcalScaled) : undefined),
    proteinGrams: keep(item.proteinGrams, row ? unscaled(row.proteinScaled) : undefined),
    carbsGrams: keep(item.carbsGrams, row ? unscaled(row.carbsScaled) : undefined),
    fatGrams: keep(item.fatGrams, row ? unscaled(row.fatScaled) : undefined),
  };
}

/** These routes take no Idempotency-Key, so a create first looks for the same name (D-AIMCPV2-16). */
async function sameNameRow(ctx: McpToolContext, item: LibraryItemInput): Promise<LibraryRow | undefined> {
  const found = await ctx.rest.get<{ items: LibraryRow[] }>(ROUTES[item.kind], { q: item.name, limit: 50 });
  return found.items.find((row) => row.ownership === "trainer" && row.name.toLowerCase() === item.name.toLowerCase());
}

export const upsertLibraryItems = defineTool({
  name: "upsert_library_items",
  title: "Add or edit library items",
  description:
    "Creates or edits up to 10 of the trainer's own exercises or foods in one call. An item with the same name is not added twice. Global rows cannot be edited. Deletes stay in FitBud. Show the trainer the names first. Read each item's result.",
  input: {
    items: z.array(libraryItemInput).min(1).max(10),
  },
  access: "write",
  capability: "libraries",
  minLevel: "write",
  run: async (ctx, args) => {
    const bodies: Array<ReturnType<typeof libraryBody>> = [];
    for (const item of args.items) bodies.push(libraryBody(item, await rowToEdit(ctx, item)));

    const items: Array<{ id: string | null; name: string; result: string }> = [];
    for (const [index, item] of args.items.entries()) {
      try {
        if (item.id) {
          const saved = await ctx.rest.put<LibraryRow>(`${ROUTES[item.kind]}/${item.id}`, bodies[index]);
          items.push({ id: saved.id, name: saved.name, result: "Updated." });
          continue;
        }
        const existing = await sameNameRow(ctx, item);
        if (existing) {
          items.push({ id: existing.id, name: existing.name, result: "Already in your library. Nothing new was added." });
          continue;
        }
        const saved = await ctx.rest.post<LibraryRow>(ROUTES[item.kind], bodies[index]);
        items.push({ id: saved.id, name: saved.name, result: "Added." });
      } catch (error) {
        // Earlier items are saved by now, so one bad item must not hide them.
        if (!(error instanceof McpRestError) || args.items.length === 1) throw error;
        items.push({ id: null, name: item.name, result: "Not saved. Check this item's values and try it again." });
      }
    }
    return { items };
  },
});
