import {
  operation,
  cursorParameter,
  limitParameter,
} from "../openapi/document";
import { and, asc, eq, getTableColumns, gt, inArray, ne, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  createExerciseLibraryItemRequestSchema,
  createFoodLibraryItemRequestSchema,
  exerciseDifficultySchema,
  exerciseLibraryAlternativesResponseSchema,
  exerciseLibraryDetailResponseSchema,
  type ExerciseLibraryRelated,
  exerciseLibraryItemSchema,
  type ExerciseLibraryItem,
  exerciseLibraryListResponseSchema,
  foodLibraryItemSchema,
  foodLibraryListResponseSchema,
  scaleDecimal,
  updateExerciseLibraryItemRequestSchema,
  updateFoodLibraryItemRequestSchema,
} from "@fitbud/contracts";
import { createDb, type Db } from "../db/client";
import {
  coachingRelationships,
  exerciseLibraryItems,
  exerciseLibraryInstructions,
  exerciseLibraryMedia,
  exerciseLibraryRelations,
  foodLibraryItems,
  foodLibraryServings,
  traineeCustomFoods,
} from "../db/schema";
import { resolveLibraryId } from "../domain/library-redirects.js";
import {
  mapExerciseLibraryItem,
  mapFoodLibraryItem,
  parseLabelList,
} from "../domain/mappers";
import { buildFtsPrefixQuery, foodFtsMatchClause } from "../domain/library-search.js";
import {
  rebuildExerciseSearchFts,
  rebuildFoodSearchFts,
} from "../domain/library-fts.js";
import { createId, nowIso } from "../lib/crypto";
import {
  buildPage,
  decodeCursor,
  decodeKeysetCursor,
  encodeKeysetCursor,
  keysetAfter,
} from "../lib/cursor";
import { isValidExerciseMediaKey, signedExerciseMediaPath } from "./library-media";
import { fail, ok } from "../lib/envelope";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth";
import type { Env, Variables } from "../types";

export const libraryRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

function likeContains(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function nameContains(column: AnyColumn, q: string): SQL {
  return sql`${column} like ${likeContains(q)} escape '\\'`;
}

function jsonListContains(column: AnyColumn, value: string): SQL {
  return sql`exists (select 1 from json_each(${column}) where json_each.value = ${value})`;
}

function scaledOrNull(value: number | null | undefined): number | null {
  if (value == null) return null;
  return scaleDecimal(value);
}

async function servingsByFoodId(db: Db, foodIds: string[]) {
  const grouped = new Map<string, (typeof foodLibraryServings.$inferSelect)[]>();
  if (foodIds.length === 0) return grouped;
  const rows = await db
    .select()
    .from(foodLibraryServings)
    .where(inArray(foodLibraryServings.foodLibraryItemId, foodIds))
    .orderBy(asc(foodLibraryServings.label), asc(foodLibraryServings.id));
  for (const row of rows) {
    const current = grouped.get(row.foodLibraryItemId) ?? [];
    current.push(row);
    grouped.set(row.foodLibraryItemId, current);
  }
  return grouped;
}

type ExerciseMediaFields = Pick<
  ExerciseLibraryItem,
  "media" | "thumbnailMediaId" | "thumbnailUrl"
>;

const NO_EXERCISE_MEDIA: ExerciseMediaFields = {
  media: [],
  thumbnailMediaId: null,
  thumbnailUrl: null,
};

/**
 * Drawings for a page of exercises in one query (no N+1), in sort order, with signed
 * paths and credits. No storage key is read into the payload (Z14-48).
 */
async function mediaByExerciseId(
  db: Db,
  env: Env,
  exerciseIds: string[],
): Promise<Map<string, ExerciseMediaFields>> {
  const grouped = new Map<string, ExerciseMediaFields>();
  if (exerciseIds.length === 0) return grouped;
  const rows = await db
    .select({
      id: exerciseLibraryMedia.id,
      storageKey: exerciseLibraryMedia.storageKey,
      exerciseId: exerciseLibraryMedia.exerciseLibraryItemId,
      kind: exerciseLibraryMedia.kind,
      frame: exerciseLibraryMedia.frame,
      author: exerciseLibraryMedia.author,
      licence: exerciseLibraryMedia.licence,
      licenceUrl: exerciseLibraryMedia.licenceUrl,
      attribution: exerciseLibraryMedia.attribution,
    })
    .from(exerciseLibraryMedia)
    .where(inArray(exerciseLibraryMedia.exerciseLibraryItemId, exerciseIds))
    .orderBy(
      asc(exerciseLibraryMedia.exerciseLibraryItemId),
      asc(exerciseLibraryMedia.sortOrder),
      asc(exerciseLibraryMedia.id),
    );
  for (const row of rows) {
    // A stored key outside the expected shape is never signed; the id-only URL still works.
    const url = await signedExerciseMediaPath(
      env,
      row.id,
      isValidExerciseMediaKey(row.storageKey) ? row.storageKey : undefined,
    );
    const current = grouped.get(row.exerciseId) ?? {
      media: [],
      thumbnailMediaId: null,
      thumbnailUrl: null,
    };
    current.media!.push({
      id: row.id,
      frame: row.frame,
      author: row.author,
      licence: row.licence,
      licenceUrl: row.licenceUrl,
      attribution: row.attribution,
      url,
    });
    if (current.thumbnailMediaId === null && row.kind === "illustration") {
      current.thumbnailMediaId = row.id;
      current.thumbnailUrl = url;
    }
    grouped.set(row.exerciseId, current);
  }
  return grouped;
}

function exerciseWithMedia(
  row: typeof exerciseLibraryItems.$inferSelect,
  media?: ExerciseMediaFields,
): ExerciseLibraryItem {
  return { ...mapExerciseLibraryItem(row), ...(media ?? NO_EXERCISE_MEDIA) };
}

async function insertServings(
  db: Db,
  foodId: string,
  servings: { label: string; unit: string; conversion: number }[],
  now: string,
) {
  for (const serving of servings) {
    await db.insert(foodLibraryServings).values({
      id: createId(),
      foodLibraryItemId: foodId,
      label: serving.label,
      unit: serving.unit,
      conversionScaled: scaleDecimal(serving.conversion),
      createdAt: now,
      updatedAt: now,
    });
  }
}

/**
 * Rank for `sort=suggested`, as text so a keyset cursor can compare it: own
 * exercises, then ones already used in the plan, then names that start with a
 * letter (the base library opens with names like "1 to 2 Box Jump").
 */
export function suggestedExerciseRank(used: string | undefined): SQL<string> {
  const ids = (used ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 50);
  // One parameter for the whole list: the rank is repeated in the query (select,
  // order, cursor) and D1 allows 100 bound parameters per statement.
  const usedCase = ids.length
    ? sql`WHEN ${exerciseLibraryItems.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)})) THEN '1' `
    : sql``;
  return sql<string>`CASE WHEN ${exerciseLibraryItems.ownership} = 'trainer' THEN '0' ${usedCase}WHEN ${exerciseLibraryItems.name} GLOB '[A-Za-z]*' THEN '2' ELSE '3' END`;
}

libraryRoutes.get(
  "/exercises",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for GET /libraries/exercises.",
    description:
      "Active global and trainer-owned exercises. muscleGroup matches a primary or secondary muscle. Archived rows are omitted.",
    roles: ["trainer"],
    parameters: [
      limitParameter({ defaultValue: 50, maximum: 10 }),
      cursorParameter(),
      {
        name: "q",
        in: "query",
        required: false,
        description: "Case-insensitive exercise name search.",
        schema: { type: "string" },
      },
      {
        name: "muscleGroup",
        in: "query",
        required: false,
        description: "Exact match against a primary or secondary muscle group.",
        schema: { type: "string" },
      },
      {
        name: "primaryMuscle",
        in: "query",
        required: false,
        description: "Exact match against a primary muscle group.",
        schema: { type: "string" },
      },
      {
        name: "secondaryMuscle",
        in: "query",
        required: false,
        description: "Exact match against a secondary muscle group.",
        schema: { type: "string" },
      },
      {
        name: "equipment",
        in: "query",
        required: false,
        description: "Exact match against one stored equipment label.",
        schema: { type: "string" },
      },
      {
        name: "difficulty",
        in: "query",
        required: false,
        description: "Exact difficulty: beginner, intermediate, or advanced.",
        schema: {
          type: "string",
          enum: ["beginner", "intermediate", "advanced"],
        },
      },
      {
        name: "sort",
        in: "query",
        required: false,
        description:
          "suggested: own exercises, then the ids in used, then names starting with a letter, then the rest. Ignored with q. Default is by name.",
        schema: { type: "string", enum: ["suggested"] },
      },
      {
        name: "used",
        in: "query",
        required: false,
        description:
          "Comma-separated exercise ids to list early with sort=suggested (at most 50).",
        schema: { type: "string" },
      },
    ],
    response: exerciseLibraryListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const limitParam = c.req.query("limit");
    const limit = Math.min(
      Math.max(Number.parseInt(limitParam ?? "50", 10) || 50, 1),
      100,
    );
    const cursorParam = c.req.query("cursor");
    const cursor = cursorParam ? decodeCursor(cursorParam) : null;
    const q = c.req.query("q")?.trim();
    const muscleGroup = c.req.query("muscleGroup")?.trim();
    const primaryMuscle = c.req.query("primaryMuscle")?.trim();
    const secondaryMuscle = c.req.query("secondaryMuscle")?.trim();
    const equipment = c.req.query("equipment")?.trim();
    const difficultyParam = c.req.query("difficulty")?.trim();
    const difficulty = difficultyParam
      ? exerciseDifficultySchema.safeParse(difficultyParam)
      : null;
    if (difficulty && !difficulty.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Exercise difficulty must be beginner, intermediate, or advanced.",
      );
    }
    const db = createDb(c.env.DB);
    const eitherMuscle = muscleGroup
      ? or(
          jsonListContains(exerciseLibraryItems.primaryMusclesJson, muscleGroup),
          jsonListContains(
            exerciseLibraryItems.secondaryMusclesJson,
            muscleGroup,
          ),
        )
      : undefined;

    const ownershipFilter = or(
      eq(exerciseLibraryItems.ownership, "global"),
      and(
        eq(exerciseLibraryItems.ownership, "trainer"),
        eq(exerciseLibraryItems.trainerUserId, actor.userId),
      ),
    );
    const filters = [
      ownershipFilter,
      eq(exerciseLibraryItems.status, "active"),
      q ? nameContains(exerciseLibraryItems.name, q) : undefined,
      eitherMuscle,
      primaryMuscle
        ? jsonListContains(exerciseLibraryItems.primaryMusclesJson, primaryMuscle)
        : undefined,
      secondaryMuscle
        ? jsonListContains(
            exerciseLibraryItems.secondaryMusclesJson,
            secondaryMuscle,
          )
        : undefined,
      equipment
        ? jsonListContains(exerciseLibraryItems.equipmentJson, equipment)
        : undefined,
      difficulty?.success
        ? eq(exerciseLibraryItems.difficulty, difficulty.data)
        : undefined,
    ].filter((filter): filter is SQL => Boolean(filter));

    // Browsing can put useful rows first; search results stay in name order.
    const rank =
      !q && c.req.query("sort") === "suggested"
        ? suggestedExerciseRank(c.req.query("used"))
        : null;
    let after: SQL | undefined;
    if (rank) {
      const key = cursorParam ? decodeKeysetCursor(cursorParam, 2) : null;
      if (key) {
        after = keysetAfter(
          [
            { column: rank, direction: "asc" },
            { column: exerciseLibraryItems.name, direction: "asc" },
          ],
          exerciseLibraryItems.id,
          key,
        );
      }
    } else if (cursor) {
      after = or(
        gt(exerciseLibraryItems.name, cursor.k),
        and(
          eq(exerciseLibraryItems.name, cursor.k),
          gt(exerciseLibraryItems.id, cursor.id),
        ),
      );
    }

    const ranked = await db
      .select({
        item: getTableColumns(exerciseLibraryItems),
        rank: (rank ?? sql<string>`''`).as("suggested_rank"),
      })
      .from(exerciseLibraryItems)
      .where(and(...filters, after))
      .orderBy(
        ...(rank ? [rank] : []),
        exerciseLibraryItems.name,
        exerciseLibraryItems.id,
      )
      .limit(limit + 1);
    const rows = ranked.map(({ item }) => item);

    const media = await mediaByExerciseId(
      db,
      c.env,
      rows.map((row) => row.id),
    );
    const items = rows.map((row) => exerciseWithMedia(row, media.get(row.id)));
    let page = buildPage(items, limit, (item) => item.name);
    if (rank && page.nextCursor) {
      const last = ranked[limit - 1]!;
      page = {
        items: page.items,
        nextCursor: encodeKeysetCursor([last.rank, last.item.name], last.item.id),
      };
    }
    return ok(c, exerciseLibraryListResponseSchema.parse(page));
  },
);

libraryRoutes.post(
  "/exercises",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for POST /libraries/exercises.",
    description:
      "Creates an independent trainer-owned exercise. Prescription targets are not stored.",
    roles: ["trainer"],
    body: createExerciseLibraryItemRequestSchema,
    successStatus: [201],
    response: exerciseLibraryItemSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const body = await c.req.json().catch(() => null);
    const parsed = createExerciseLibraryItemRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid create exercise library item request.",
        { issues: parsed.error.issues },
      );
    }

    const now = nowIso();
    const id = createId();
    const db = createDb(c.env.DB);
    await db.insert(exerciseLibraryItems).values({
      id,
      ownership: "trainer",
      trainerUserId: actor.userId,
      name: parsed.data.name,
      instructions: parsed.data.instructions ?? null,
      primaryMusclesJson: JSON.stringify(parsed.data.primaryMuscles ?? []),
      secondaryMusclesJson: JSON.stringify(parsed.data.secondaryMuscles ?? []),
      equipmentJson: JSON.stringify(parsed.data.equipment ?? []),
      difficulty: parsed.data.difficulty ?? null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await rebuildExerciseSearchFts(db, id);

    const [row] = await db
      .select()
      .from(exerciseLibraryItems)
      .where(eq(exerciseLibraryItems.id, id))
      .limit(1);
    if (!row) {
      return fail(
        c,
        500,
        "EXERCISE_LIBRARY_PERSIST_FAILED",
        "Exercise library item could not be loaded.",
      );
    }
    return ok(c, exerciseLibraryItemSchema.parse(exerciseWithMedia(row)), 201);
  },
);

libraryRoutes.get(
  "/exercises/:itemId",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for GET /libraries/exercises/:itemId.",
    description:
      "One active global or trainer-owned exercise with its drawings, steps, cues, common mistakes and related exercises (easier, harder, swap for).",
    roles: ["trainer"],
    response: exerciseLibraryDetailResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const visibleTo = (table: typeof exerciseLibraryItems) =>
      and(
        eq(table.status, "active"),
        or(
          eq(table.ownership, "global"),
          and(eq(table.ownership, "trainer"), eq(table.trainerUserId, actor.userId)),
        ),
      );
    const [row] = await db
      .select()
      .from(exerciseLibraryItems)
      .where(and(eq(exerciseLibraryItems.id, itemId), visibleTo(exerciseLibraryItems)))
      .limit(1);
    if (!row) {
      return fail(
        c,
        404,
        "EXERCISE_LIBRARY_ITEM_NOT_FOUND",
        "Exercise library item not found.",
      );
    }

    // One query per table: instructions, then relations joined to the related
    // exercises (ownership and archive filters applied there), then drawings for the
    // item and every related exercise together.
    const instructionRows = await db
      .select({
        kind: exerciseLibraryInstructions.kind,
        text: exerciseLibraryInstructions.text,
      })
      .from(exerciseLibraryInstructions)
      .where(
        and(
          eq(exerciseLibraryInstructions.exerciseLibraryItemId, row.id),
          eq(exerciseLibraryInstructions.lang, "en"),
        ),
      )
      .orderBy(
        asc(exerciseLibraryInstructions.kind),
        asc(exerciseLibraryInstructions.position),
      );
    const relationRows = await db
      .select({
        kind: exerciseLibraryRelations.kind,
        id: exerciseLibraryItems.id,
        name: exerciseLibraryItems.name,
      })
      .from(exerciseLibraryRelations)
      .innerJoin(
        exerciseLibraryItems,
        eq(exerciseLibraryItems.id, exerciseLibraryRelations.relatedExerciseId),
      )
      .where(
        and(
          eq(exerciseLibraryRelations.exerciseLibraryItemId, row.id),
          visibleTo(exerciseLibraryItems),
        ),
      );
    const relatedIds = [...new Set(relationRows.map((r) => r.id))];
    const media = await mediaByExerciseId(db, c.env, [row.id, ...relatedIds]);

    const textsOf = (kind: "step" | "cue" | "mistake") =>
      instructionRows.filter((r) => r.kind === kind).map((r) => r.text);
    const group = (kinds: string[]): ExerciseLibraryRelated[] => {
      const byId = new Map<string, ExerciseLibraryRelated>();
      for (const r of relationRows) {
        if (!kinds.includes(r.kind) || byId.has(r.id)) continue;
        byId.set(r.id, {
          id: r.id,
          name: r.name,
          thumbnailUrl: media.get(r.id)?.thumbnailUrl ?? null,
        });
      }
      return [...byId.values()].sort(
        (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
      );
    };

    return ok(
      c,
      exerciseLibraryDetailResponseSchema.parse({
        item: exerciseWithMedia(row, media.get(row.id)),
        description: row.description?.trim() || null,
        steps: textsOf("step"),
        cues: textsOf("cue"),
        mistakes: textsOf("mistake"),
        related: {
          easier: group(["regression"]),
          harder: group(["progression"]),
          swapFor: group(["alternative", "home_alternative", "gym_alternative"]),
        },
      }),
    );
  },
);

libraryRoutes.get(
  "/exercises/:itemId/alternatives",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for GET /libraries/exercises/:itemId/alternatives.",
    description:
      "Active global and own exercises that train the same movement pattern as this one, with the same equipment first, then by name, each with its equipment. Empty when the exercise has no movement pattern.",
    roles: ["trainer"],
    response: exerciseLibraryAlternativesResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const visible = and(
      eq(exerciseLibraryItems.status, "active"),
      or(
        eq(exerciseLibraryItems.ownership, "global"),
        and(
          eq(exerciseLibraryItems.ownership, "trainer"),
          eq(exerciseLibraryItems.trainerUserId, actor.userId),
        ),
      ),
    );
    const [row] = await db
      .select()
      .from(exerciseLibraryItems)
      .where(and(eq(exerciseLibraryItems.id, itemId), visible))
      .limit(1);
    if (!row) {
      return fail(
        c,
        404,
        "EXERCISE_LIBRARY_ITEM_NOT_FOUND",
        "Exercise library item not found.",
      );
    }
    if (!row.movementPatternCode) {
      return ok(c, exerciseLibraryAlternativesResponseSchema.parse({ items: [] }));
    }
    const rows = await db
      .select()
      .from(exerciseLibraryItems)
      .where(
        and(
          eq(exerciseLibraryItems.movementPatternCode, row.movementPatternCode),
          ne(exerciseLibraryItems.id, row.id),
          visible,
        ),
      )
      .orderBy(exerciseLibraryItems.name, exerciseLibraryItems.id)
      .limit(200);
    // Same equipment first (a swap that needs no new kit), then by name.
    const own = new Set(parseLabelList(row.equipmentJson));
    const sameKit = (r: (typeof rows)[number]): number => {
      const kit = parseLabelList(r.equipmentJson);
      return kit.length === own.size && kit.every((k) => own.has(k)) ? 0 : 1;
    };
    const chosen = rows
      .map((r, index) => ({ r, index, rank: sameKit(r) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .slice(0, 30)
      .map(({ r }) => r);
    const media = await mediaByExerciseId(
      db,
      c.env,
      chosen.map((r) => r.id),
    );
    return ok(
      c,
      exerciseLibraryAlternativesResponseSchema.parse({
        items: chosen.map((r) => exerciseWithMedia(r, media.get(r.id))),
      }),
    );
  },
);

libraryRoutes.put(
  "/exercises/:itemId",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for PUT /libraries/exercises/:itemId.",
    description: "Updates a trainer-owned exercise. Global rows stay immutable.",
    roles: ["trainer"],
    body: updateExerciseLibraryItemRequestSchema,
    response: exerciseLibraryItemSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const body = await c.req.json().catch(() => null);
    const parsed = updateExerciseLibraryItemRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid update exercise library item request.",
        { issues: parsed.error.issues },
      );
    }

    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(exerciseLibraryItems)
      .where(eq(exerciseLibraryItems.id, itemId))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      row.ownership !== "trainer" ||
      row.trainerUserId !== actor.userId
    ) {
      return fail(
        c,
        404,
        "EXERCISE_LIBRARY_ITEM_NOT_FOUND",
        "Exercise library item not found.",
      );
    }

    await db
      .update(exerciseLibraryItems)
      .set({
        name: parsed.data.name,
        instructions: parsed.data.instructions ?? null,
        primaryMusclesJson: JSON.stringify(parsed.data.primaryMuscles ?? []),
        secondaryMusclesJson: JSON.stringify(parsed.data.secondaryMuscles ?? []),
        equipmentJson: JSON.stringify(parsed.data.equipment ?? []),
        difficulty: parsed.data.difficulty ?? null,
        updatedAt: nowIso(),
      })
      .where(eq(exerciseLibraryItems.id, itemId));

    const [updated] = await db
      .select()
      .from(exerciseLibraryItems)
      .where(eq(exerciseLibraryItems.id, itemId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "EXERCISE_LIBRARY_PERSIST_FAILED",
        "Exercise library item could not be loaded.",
      );
    }
    return ok(
      c,
      exerciseLibraryItemSchema.parse(exerciseWithMedia(updated)),
    );
  },
);

libraryRoutes.delete(
  "/exercises/:itemId",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for DELETE /libraries/exercises/:itemId.",
    description:
      "Archives a trainer-owned exercise. Existing plan and template snapshots stay.",
    roles: ["trainer"],
    response: exerciseLibraryItemSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(exerciseLibraryItems)
      .where(eq(exerciseLibraryItems.id, itemId))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      row.ownership !== "trainer" ||
      row.trainerUserId !== actor.userId
    ) {
      return fail(
        c,
        404,
        "EXERCISE_LIBRARY_ITEM_NOT_FOUND",
        "Exercise library item not found.",
      );
    }

    await db
      .update(exerciseLibraryItems)
      .set({ status: "archived", updatedAt: nowIso() })
      .where(eq(exerciseLibraryItems.id, itemId));
    const [updated] = await db
      .select()
      .from(exerciseLibraryItems)
      .where(eq(exerciseLibraryItems.id, itemId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "EXERCISE_LIBRARY_PERSIST_FAILED",
        "Exercise library item could not be loaded.",
      );
    }
    return ok(c, exerciseLibraryItemSchema.parse(exerciseWithMedia(updated)));
  },
);

/** Marks a cursor that goes on through the best matches of a food search. */
const FOOD_MATCH_CURSOR = "match";

libraryRoutes.get(
  "/foods",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for GET /libraries/foods.",
    description:
      "Active global and trainer-owned foods with their servings. Archived rows are omitted.",
    roles: ["trainer"],
    parameters: [
      limitParameter({ defaultValue: 50, maximum: 10 }),
      cursorParameter(),
      {
        name: "q",
        in: "query",
        required: false,
        description: "Case-insensitive food name search.",
        schema: { type: "string" },
      },
    ],
    response: foodLibraryListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const limitParam = c.req.query("limit");
    const limit = Math.min(
      Math.max(Number.parseInt(limitParam ?? "50", 10) || 50, 1),
      100,
    );
    const cursorParam = c.req.query("cursor");
    const cursor = cursorParam ? decodeCursor(cursorParam) : null;
    const q = c.req.query("q")?.trim();
    const db = createDb(c.env.DB);

    const ownershipFilter = or(
      eq(foodLibraryItems.ownership, "global"),
      and(
        eq(foodLibraryItems.ownership, "trainer"),
        eq(foodLibraryItems.trainerUserId, actor.userId),
      ),
    );
    const ftsQuery = q && q.length >= 2 ? buildFtsPrefixQuery(q) : null;
    // Best matches come first, so a search has no name to carry on from: its cursor says how
    // many rows were read. One made by the name order below carries on in that order.
    const matchCursor = cursorParam ? decodeKeysetCursor(cursorParam, 2) : null;
    const matchesRead =
      matchCursor?.values[0] === FOOD_MATCH_CURSOR
        ? Math.max(Number.parseInt(matchCursor.values[1]!, 10) || 0, 0)
        : 0;
    const byMatch = Boolean(ftsQuery) && (!cursor || matchesRead > 0);
    const filters = [
      ownershipFilter,
      eq(foodLibraryItems.status, "active"),
      ftsQuery ? foodFtsMatchClause(ftsQuery) : undefined,
    ].filter((filter): filter is SQL => Boolean(filter));

    let rows: (typeof foodLibraryItems.$inferSelect)[] = [];
    if (byMatch) {
      rows = await db
        .select({ item: foodLibraryItems })
        .from(foodLibraryItems)
        .innerJoin(
          sql`food_search_fts`,
          sql`food_search_fts.food_id = ${foodLibraryItems.id}`,
        )
        .where(and(...filters))
        .orderBy(
          sql`bm25(food_search_fts, 0, 10, 4, 1)`,
          foodLibraryItems.name,
          foodLibraryItems.id,
        )
        .limit(limit + 1)
        .offset(matchesRead)
        .then((joined) => joined.map((row) => row.item));
    }
    const matched = byMatch && (rows.length > 0 || matchesRead > 0);
    if (!matched) {
      const likeFilters = [
        ownershipFilter,
        eq(foodLibraryItems.status, "active"),
        q ? nameContains(foodLibraryItems.name, q) : undefined,
        cursor
          ? or(
              gt(foodLibraryItems.name, cursor.k),
              and(
                eq(foodLibraryItems.name, cursor.k),
                gt(foodLibraryItems.id, cursor.id),
              ),
            )
          : undefined,
      ].filter((filter): filter is SQL => Boolean(filter));
      rows = await db
        .select()
        .from(foodLibraryItems)
        .where(and(...likeFilters))
        .orderBy(foodLibraryItems.name, foodLibraryItems.id)
        .limit(limit + 1);
    }
    const servings = await servingsByFoodId(
      db,
      rows.map((row) => row.id),
    );

    const page = buildPage(
      rows.map((row) => mapFoodLibraryItem(row, servings.get(row.id) ?? [])),
      limit,
      (item) => item.name,
    );
    const last = page.items.at(-1);
    if (matched && page.nextCursor && last) {
      page.nextCursor = encodeKeysetCursor(
        [FOOD_MATCH_CURSOR, String(matchesRead + page.items.length)],
        last.id,
      );
    }
    return ok(c, foodLibraryListResponseSchema.parse(page));
  },
);

const foodLibraryItemDetailSchema = foodLibraryItemSchema.extend({
  redirectedFrom: z.string().uuid().optional(),
});

const customLoggedFoodSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      kcalScaled: z.number().int(),
      servingLabel: z.string(),
      createdAt: z.string(),
    }),
  ),
});

libraryRoutes.get(
  "/foods/custom-logged",
  operation({
    tag: "Libraries",
    summary: "Trainee custom foods for a relationship",
    description: "Trainer-visible custom foods logged by the trainee.",
    roles: ["trainer"],
    parameters: [
      {
        name: "rid",
        in: "query",
        required: true,
        description: "Coaching relationship id",
        schema: { type: "string", format: "uuid" },
      },
    ],
    response: customLoggedFoodSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const rid = c.req.query("rid")?.trim();
    if (!rid) {
      return fail(c, 400, "INVALID_REQUEST", "rid query parameter is required.");
    }
    const db = createDb(c.env.DB);
    const rel = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, rid))
      .limit(1);
    if (!rel[0] || rel[0].trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const rows = await db
      .select()
      .from(traineeCustomFoods)
      .where(eq(traineeCustomFoods.relationshipId, rid));
    return ok(
      c,
      customLoggedFoodSchema.parse({
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          kcalScaled: row.kcalScaled,
          servingLabel: row.servingLabel,
          createdAt: row.createdAt,
        })),
      }),
    );
  },
);

libraryRoutes.get(
  "/foods/:itemId",
  operation({
    tag: "Libraries",
    summary: "Get one food library item",
    description: "Resolves legacy ids through library_id_redirects.",
    roles: ["trainer"],
    response: foodLibraryItemDetailSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const resolved = await resolveLibraryId(db, itemId);
    const rows = await db
      .select()
      .from(foodLibraryItems)
      .where(
        and(
          eq(foodLibraryItems.id, resolved.id),
          eq(foodLibraryItems.status, "active"),
          or(
            eq(foodLibraryItems.ownership, "global"),
            and(
              eq(foodLibraryItems.ownership, "trainer"),
              eq(foodLibraryItems.trainerUserId, actor.userId),
            ),
          ),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row) {
      return fail(c, 404, "FOOD_NOT_FOUND", "Food not found.");
    }
    const servings = await servingsByFoodId(db, [row.id]);
    const item = mapFoodLibraryItem(row, servings.get(row.id) ?? []);
    return ok(
      c,
      foodLibraryItemDetailSchema.parse({
        ...item,
        ...(resolved.redirectedFrom
          ? { redirectedFrom: resolved.redirectedFrom }
          : {}),
      }),
    );
  },
);

libraryRoutes.post(
  "/foods",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for POST /libraries/foods.",
    description:
      "Creates a trainer-owned food with a classification, canonical basis, and at least one serving.",
    roles: ["trainer"],
    body: createFoodLibraryItemRequestSchema,
    successStatus: [201],
    response: foodLibraryItemSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const body = await c.req.json().catch(() => null);
    const parsed = createFoodLibraryItemRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid create food library item request.",
        { issues: parsed.error.issues },
      );
    }

    const now = nowIso();
    const id = createId();
    const db = createDb(c.env.DB);
    await db.insert(foodLibraryItems).values({
      id,
      ownership: "trainer",
      trainerUserId: actor.userId,
      name: parsed.data.name,
      cuisineRegion: "indian",
      classification: parsed.data.classification,
      nutritionBasis: parsed.data.basis,
      energyKcalScaled: scaledOrNull(parsed.data.energyKcal),
      proteinScaled: scaledOrNull(parsed.data.proteinGrams),
      carbsScaled: scaledOrNull(parsed.data.carbsGrams),
      fatScaled: scaledOrNull(parsed.data.fatGrams),
      notes: parsed.data.notes ?? null,
      description: parsed.data.description ?? null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await insertServings(db, id, parsed.data.servings, now);
    await rebuildFoodSearchFts(db, id);

    const [row] = await db
      .select()
      .from(foodLibraryItems)
      .where(eq(foodLibraryItems.id, id))
      .limit(1);
    if (!row) {
      return fail(
        c,
        500,
        "FOOD_LIBRARY_PERSIST_FAILED",
        "Food library item could not be loaded.",
      );
    }
    const servings = await servingsByFoodId(db, [id]);
    return ok(
      c,
      foodLibraryItemSchema.parse(mapFoodLibraryItem(row, servings.get(id) ?? [])),
      201,
    );
  },
);

libraryRoutes.put(
  "/foods/:itemId",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for PUT /libraries/foods/:itemId.",
    description:
      "Replaces a trainer-owned food definition. Saved plan snapshots are not rewritten.",
    roles: ["trainer"],
    body: updateFoodLibraryItemRequestSchema,
    response: foodLibraryItemSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const body = await c.req.json().catch(() => null);
    const parsed = updateFoodLibraryItemRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid update food library item request.",
        { issues: parsed.error.issues },
      );
    }

    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(foodLibraryItems)
      .where(eq(foodLibraryItems.id, itemId))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      row.ownership !== "trainer" ||
      row.trainerUserId !== actor.userId
    ) {
      return fail(
        c,
        404,
        "FOOD_LIBRARY_ITEM_NOT_FOUND",
        "Food library item not found.",
      );
    }

    const now = nowIso();
    await db
      .update(foodLibraryItems)
      .set({
        name: parsed.data.name,
        classification: parsed.data.classification,
        nutritionBasis: parsed.data.basis,
        energyKcalScaled: scaledOrNull(parsed.data.energyKcal),
        proteinScaled: scaledOrNull(parsed.data.proteinGrams),
        carbsScaled: scaledOrNull(parsed.data.carbsGrams),
        fatScaled: scaledOrNull(parsed.data.fatGrams),
        notes: parsed.data.notes ?? null,
        description: parsed.data.description ?? null,
        updatedAt: now,
      })
      .where(eq(foodLibraryItems.id, itemId));
    await rebuildFoodSearchFts(db, itemId);
    await db
      .delete(foodLibraryServings)
      .where(eq(foodLibraryServings.foodLibraryItemId, itemId));
    await insertServings(db, itemId, parsed.data.servings, now);

    const [updated] = await db
      .select()
      .from(foodLibraryItems)
      .where(eq(foodLibraryItems.id, itemId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "FOOD_LIBRARY_PERSIST_FAILED",
        "Food library item could not be loaded.",
      );
    }
    const servings = await servingsByFoodId(db, [itemId]);
    return ok(
      c,
      foodLibraryItemSchema.parse(
        mapFoodLibraryItem(updated, servings.get(itemId) ?? []),
      ),
    );
  },
);

libraryRoutes.delete(
  "/foods/:itemId",
  operation({
    tag: "Libraries",
    summary: "Libraries operation for DELETE /libraries/foods/:itemId.",
    description:
      "Archives a trainer-owned food. Existing plan and template snapshots stay.",
    roles: ["trainer"],
    response: foodLibraryItemSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const itemId = c.req.param("itemId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(foodLibraryItems)
      .where(eq(foodLibraryItems.id, itemId))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      row.ownership !== "trainer" ||
      row.trainerUserId !== actor.userId
    ) {
      return fail(
        c,
        404,
        "FOOD_LIBRARY_ITEM_NOT_FOUND",
        "Food library item not found.",
      );
    }

    await db
      .update(foodLibraryItems)
      .set({ status: "archived", updatedAt: nowIso() })
      .where(eq(foodLibraryItems.id, itemId));
    await rebuildFoodSearchFts(db, itemId);
    const [updated] = await db
      .select()
      .from(foodLibraryItems)
      .where(eq(foodLibraryItems.id, itemId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "FOOD_LIBRARY_PERSIST_FAILED",
        "Food library item could not be loaded.",
      );
    }
    const servings = await servingsByFoodId(db, [itemId]);
    return ok(
      c,
      foodLibraryItemSchema.parse(
        mapFoodLibraryItem(updated, servings.get(itemId) ?? []),
      ),
    );
  },
);
