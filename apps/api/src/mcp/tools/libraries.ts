import type {
  CreateExerciseLibraryItemRequest,
  CreateFoodLibraryItemRequest,
  ExerciseLibraryItem,
  FoodLibraryItem,
} from "@fitbud/contracts";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { defineTool, McpToolError } from "../tool.js";
import { derivedKey } from "./derived-key.js";
import { cursor, detailLevel, pageLimit } from "./shared.js";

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
  conversion: z.number().positive().max(5000),
});

const foodFields = z.object({
  name: z.string().trim().min(1).max(120),
  classification: z.enum(["raw_ingredient", "generic_food", "prepared_food", "branded_product"]),
  basis: z.enum(["per_100_g", "per_100_ml"]),
  notes: z.string().trim().max(2000).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  energyKcal: z.number().nonnegative().max(2000).nullable().optional(),
  proteinGrams: z.number().nonnegative().max(100).nullable().optional(),
  carbsGrams: z.number().nonnegative().max(100).nullable().optional(),
  fatGrams: z.number().nonnegative().max(100).nullable().optional(),
  servings: z.array(foodServing).min(1).max(12),
});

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

export const searchLibrary = defineTool({
  name: "search_library",
  title: "Search exercises and foods",
  description:
    "Search the trainer's exercise and food libraries (global plus own). Returns id, name, ownership and key labels. No media URLs. Default 15.",
  input: {
    kind: z.enum(["exercise", "food", "both"]).default("both"),
    query: z.string().trim().min(1).max(120).optional().describe("Name search."),
    muscle: z.string().trim().min(1).max(80).optional().describe("Exercise primary muscle filter."),
    cuisine: z.enum(["indian", "indian_pantry", "global"]).optional(),
    limit: pageLimit(15),
    cursor,
    detail: detailLevel,
  },
  access: "read",
  capability: "libraries",
  run: async ({ rest }, args) => {
    const out: {
      exercises?: ReturnType<typeof exerciseSummary>[];
      foods?: ReturnType<typeof foodSummary>[];
      nextCursor?: string | null;
    } = {};
    if (args.kind === "exercise" || args.kind === "both") {
      const page = await rest.get<ExerciseList>("/libraries/exercises", {
        q: args.query,
        primaryMuscle: args.muscle,
        limit: args.limit,
        cursor: args.cursor,
      });
      out.exercises = page.items.map(exerciseSummary);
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
        .map(foodSummary);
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

export const upsertLibraryItems = defineTool({
  name: "upsert_library_items",
  title: "Add or edit library items",
  description:
    "Creates or edits up to 10 trainer-owned exercises or foods in one call. Global rows cannot be edited. Deletes stay in FitBud. Show the trainer the names first. Retrying the same creates the same day does not duplicate.",
  input: {
    items: z.array(libraryItemInput).min(1).max(10),
  },
  access: "write",
  capability: "libraries",
  minLevel: "write",
  run: async (ctx, args) => {
    const results: Array<{ id: string; name: string; result: string }> = [];
    for (const item of args.items) {
      if (item.kind === "exercise") {
        const body: CreateExerciseLibraryItemRequest = {
          name: item.name,
          instructions: item.instructions,
          primaryMuscles: item.primaryMuscles,
          secondaryMuscles: item.secondaryMuscles,
          equipment: item.equipment,
          difficulty: item.difficulty,
        };
        if (item.id) {
          const existing = await ctx.rest.get<ExerciseLibraryItem>(`/libraries/exercises/${item.id}`).catch((error: unknown) => {
            if (error instanceof McpRestError && (error.status === 404 || error.status === 403)) {
              throw new McpToolError("Exercise not found.", "denied");
            }
            throw error;
          });
          if (existing.ownership === "global") {
            throw new McpToolError("Nothing was changed. Global exercises cannot be edited.", "denied");
          }
          const saved = await ctx.rest.put<ExerciseLibraryItem>(`/libraries/exercises/${item.id}`, body);
          results.push({ id: saved.id, name: saved.name, result: "Updated." });
        } else {
          // Content lookup for retry safety when REST has no Idempotency-Key (D-AIMCPV2-16).
          const found = await ctx.rest.get<ExerciseList>("/libraries/exercises", {
            q: item.name,
            limit: 20,
          });
          const match = found.items.find(
            (row) => row.ownership === "trainer" && row.name.toLowerCase() === item.name.toLowerCase(),
          );
          if (match) {
            results.push({ id: match.id, name: match.name, result: "Already in your library. Nothing new was added." });
            continue;
          }
          await derivedKey(ctx, "upsert_library_items", ["exercise", item.name]);
          const saved = await ctx.rest.post<ExerciseLibraryItem>("/libraries/exercises", body);
          results.push({ id: saved.id, name: saved.name, result: "Added." });
        }
      } else {
        const body: CreateFoodLibraryItemRequest = {
          name: item.name,
          classification: item.classification,
          basis: item.basis,
          notes: item.notes,
          description: item.description,
          energyKcal: item.energyKcal,
          proteinGrams: item.proteinGrams,
          carbsGrams: item.carbsGrams,
          fatGrams: item.fatGrams,
          servings: item.servings,
        };
        if (item.id) {
          const existing = await ctx.rest.get<FoodLibraryItem>(`/libraries/foods/${item.id}`).catch((error: unknown) => {
            if (error instanceof McpRestError && (error.status === 404 || error.status === 403)) {
              throw new McpToolError("Food not found.", "denied");
            }
            throw error;
          });
          if (existing.ownership === "global") {
            throw new McpToolError("Nothing was changed. Global foods cannot be edited.", "denied");
          }
          const saved = await ctx.rest.put<FoodLibraryItem>(`/libraries/foods/${item.id}`, body);
          results.push({ id: saved.id, name: saved.name, result: "Updated." });
        } else {
          const found = await ctx.rest.get<FoodList>("/libraries/foods", {
            q: item.name,
            limit: 20,
          });
          const match = found.items.find(
            (row) => row.ownership === "trainer" && row.name.toLowerCase() === item.name.toLowerCase(),
          );
          if (match) {
            results.push({ id: match.id, name: match.name, result: "Already in your library. Nothing new was added." });
            continue;
          }
          await derivedKey(ctx, "upsert_library_items", ["food", item.name]);
          const saved = await ctx.rest.post<FoodLibraryItem>("/libraries/foods", body);
          results.push({ id: saved.id, name: saved.name, result: "Added." });
        }
      }
    }
    return { items: results };
  },
});
