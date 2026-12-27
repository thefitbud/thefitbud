import { z } from "zod";
import {
  operation,
  cursorParameter,
  limitParameter,
} from "../openapi/document";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  createPlanTemplateFromVersionRequestSchema,
  createPlanTemplateRequestSchema,
  forkPlanTemplateRequestSchema,
  planTemplateListResponseSchema,
  planTemplateSchema,
  planTemplateTypeSchema,
  updatePlanTemplateRequestSchema,
  type PlanContent,
} from "@fitbud/contracts";
import {
  copyPlanContent,
  planContentMatchesTemplateType,
  unscaleNutrient,
} from "@fitbud/core";
import { createDb } from "../db/client";
import {
  coachingRelationships,
  plans,
  planTemplates,
  planVersions,
} from "../db/schema";
import { prepareWritablePlanContent } from "../domain/library-snapshots";
import { loadTemplateUsedBy, usedByFor } from "../domain/template-used-by";
import {
  mapPlanTemplate,
  mapPlanTemplateSummary,
  parsePlanContentJson,
} from "../domain/mappers";
import { addDaysIso, createId, nowIso, sha256Hex } from "../lib/crypto";
import { buildPage, decodeCursor } from "../lib/cursor";
import { fail, ok } from "../lib/envelope";
import {
  findIdempotencyRecord,
  saveIdempotencyRecord,
} from "../lib/idempotency";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth";
import type { Env, Variables } from "../types";

const CREATE_TEMPLATE_OPERATION = "template.create";
const CREATE_TEMPLATE_FROM_VERSION_OPERATION = "template.create_from_version";
const FORK_TEMPLATE_OPERATION = "template.fork";

function canTrainerReadPlanTemplate(
  row: { ownership: "global" | "trainer"; trainerUserId: string | null },
  trainerUserId: string,
): boolean {
  return row.ownership === "global" || row.trainerUserId === trainerUserId;
}

export const templateRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

/**
 * Counts from the row already loaded by the list query; no extra query.
 * Returns undefined (summary omitted) when the row's content cannot be parsed.
 */
function structureSummaryFor(contentJson: string) {
  let content: ReturnType<typeof parsePlanContentJson>;
  try {
    content = parsePlanContentJson(contentJson);
  } catch {
    // Malformed or legacy row: omit the optional summary, keep serving the list.
    return undefined;
  }
  const exercises = content.workoutDays.flatMap((day) => day.exercises);
  return {
    workoutDays: content.workoutDays.length,
    exercises: exercises.length,
    meals: content.mealPrescriptions.length,
    sets: exercises.reduce((sum, exercise) => sum + exercise.setTargets.length, 0),
    trainingWeekdays: [
      ...new Set(content.workoutDays.flatMap((day) => day.weekday ?? [])),
    ].sort((a, b) => a - b),
    ...mealDayRanges(content.mealPrescriptions),
  };
}

/** Meals and planned kcal per weekday, as the lowest and highest day that has meals. */
function mealDayRanges(meals: PlanContent["mealPrescriptions"]) {
  const days = [0, 1, 2, 3, 4, 5, 6]
    .map((weekday) =>
      meals.filter((meal) => (meal.applicableWeekdays ?? []).includes(weekday)),
    )
    .filter((day) => day.length > 0);
  if (days.length === 0) return { mealsPerDay: null, kcalPerDay: null };
  const counts = days.map((day) => day.length);
  const energy = days.map((day) => {
    let scaled = 0;
    for (const item of day.flatMap((meal) => meal.items ?? [])) {
      const value = item.calculated?.energyKcalScaled;
      if (value == null) return null;
      scaled += value;
    }
    return unscaleNutrient(scaled);
  });
  const known = energy.filter((value): value is number => value != null);
  return {
    mealsPerDay: { min: Math.min(...counts), max: Math.max(...counts) },
    kcalPerDay:
      known.length === energy.length && Math.max(...known) > 0
        ? { min: Math.min(...known), max: Math.max(...known) }
        : null,
  };
}

templateRoutes.get(
  "/",
  operation({
    tag: "Templates",
    summary: "Templates operation for GET /templates.",
    description: "Templates operation for GET /templates.",
    roles: ["trainer"],
    parameters: [
      limitParameter({ defaultValue: 20, maximum: 10 }),
      cursorParameter(),
    ],
    response: planTemplateListResponseSchema,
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
      Math.max(Number.parseInt(limitParam ?? "20", 10) || 20, 1),
      50,
    );
    const cursorParam = c.req.query("cursor");
    const cursor = cursorParam ? decodeCursor(cursorParam) : null;
    const db = createDb(c.env.DB);

    const scope = c.req.query("scope") ?? "all";
    const templateTypeRaw = c.req.query("templateType")?.trim();
    const templateTypeParsed = templateTypeRaw
      ? planTemplateTypeSchema.safeParse(templateTypeRaw)
      : null;
    if (templateTypeParsed && !templateTypeParsed.success) {
      return fail(
        c,
        400,
        "VALIDATION_ERROR",
        "templateType must be a valid plan template type.",
      );
    }
    const templateType = templateTypeParsed?.success
      ? templateTypeParsed.data
      : undefined;
    const q = c.req.query("q")?.trim().toLowerCase();
    const visibleToActor =
      scope === "bases"
        ? eq(planTemplates.ownership, "global")
        : scope === "mine"
          ? eq(planTemplates.trainerUserId, actor.userId)
          : or(
              eq(planTemplates.ownership, "global"),
              eq(planTemplates.trainerUserId, actor.userId),
            );
    const filters = [visibleToActor];
    if (templateType) {
      filters.push(eq(planTemplates.templateType, templateType));
    }
    if (q && q.length >= 1) {
      filters.push(sql`lower(${planTemplates.title}) LIKE ${`%${q}%`}`);
    }
    const visibilityFilter = and(...filters);
    const rows = await db
      .select()
      .from(planTemplates)
      .where(
        cursor
          ? and(
              visibilityFilter,
              or(
                lt(planTemplates.updatedAt, cursor.k),
                and(
                  eq(planTemplates.updatedAt, cursor.k),
                  lt(planTemplates.id, cursor.id),
                ),
              ),
            )
          : visibilityFilter,
      )
      .orderBy(desc(planTemplates.updatedAt), desc(planTemplates.id))
      .limit(limit + 1);

    const usage = await loadTemplateUsedBy(
      db,
      actor.userId,
      rows.map((row) => row.id),
      nowIso(),
    );
    const page = buildPage(
      rows.map((row) => ({
        ...mapPlanTemplateSummary(row),
        usedBy: usedByFor(usage, row.id),
        structureSummary: structureSummaryFor(row.contentJson),
      })),
      limit,
      (item) => item.updatedAt,
    );
    return ok(c, planTemplateListResponseSchema.parse(page));
  },
);

templateRoutes.post(
  "/",
  operation({
    tag: "Templates",
    summary: "Templates operation for POST /templates.",
    description: "Templates operation for POST /templates.",
    roles: ["trainer"],
    idempotency: true,
    body: createPlanTemplateRequestSchema,
    successStatus: [201],
    response: planTemplateSchema,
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
    const parsed = createPlanTemplateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid create template request.",
        { issues: parsed.error.issues },
      );
    }

    if (
      !planContentMatchesTemplateType(
        parsed.data.content,
        parsed.data.templateType,
      )
    ) {
      return fail(
        c,
        422,
        "TEMPLATE_CONTENT_MISMATCH",
        "Template content does not match the selected template type.",
      );
    }

    const idempotencyKey = c.req.header("Idempotency-Key");
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const db = createDb(c.env.DB);
    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_TEMPLATE_OPERATION,
      idempotencyKey,
    });
    if (prior) {
      if (prior.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request payload.",
        );
      }
      return c.json(
        JSON.parse(prior.responseBody),
        prior.responseStatus as 201,
      );
    }

    const prepared = await prepareWritablePlanContent(
      db,
      actor.userId,
      parsed.data.content,
    );
    if ("code" in prepared) {
      return fail(c, prepared.status, prepared.code, prepared.message);
    }

    const now = nowIso();
    const id = createId();
    // Store a copied snapshot so later edits to the request payload cannot
    // mutate the persisted template through shared object references.
    const content = copyPlanContent(prepared.content, createId);
    await db.insert(planTemplates).values({
      id,
      ownership: "trainer",
      trainerUserId: actor.userId,
      title: parsed.data.title,
      templateType: parsed.data.templateType,
      contentJson: JSON.stringify(content),
      recordVersion: 1,
      createdAt: now,
      updatedAt: now,
    });

    const [row] = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, id))
      .limit(1);
    if (!row) {
      return fail(
        c,
        500,
        "TEMPLATE_PERSIST_FAILED",
        "Template could not be loaded.",
      );
    }

    const data = planTemplateSchema.parse(mapPlanTemplate(row));
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_TEMPLATE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 201,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data, 201);
  },
);

templateRoutes.post(
  "/from-plan-version",
  operation({
    tag: "Templates",
    summary: "Templates operation for POST /templates/from-plan-version.",
    description: "Templates operation for POST /templates/from-plan-version.",
    roles: ["trainer"],
    idempotency: true,
    body: createPlanTemplateFromVersionRequestSchema,
    successStatus: [201],
    response: planTemplateSchema,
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
    const parsed = createPlanTemplateFromVersionRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid create template from plan version request.",
        { issues: parsed.error.issues },
      );
    }

    const idempotencyKey = c.req.header("Idempotency-Key");
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const db = createDb(c.env.DB);
    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_TEMPLATE_FROM_VERSION_OPERATION,
      idempotencyKey,
    });
    if (prior) {
      if (prior.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request payload.",
        );
      }
      return c.json(
        JSON.parse(prior.responseBody),
        prior.responseStatus as 201,
      );
    }

    const owned = await db
      .select({
        plan: plans,
        relationship: coachingRelationships,
        version: planVersions,
      })
      .from(plans)
      .innerJoin(
        coachingRelationships,
        eq(plans.coachingRelationshipId, coachingRelationships.id),
      )
      .innerJoin(planVersions, eq(planVersions.planId, plans.id))
      .where(
        and(
          eq(plans.id, parsed.data.planId),
          eq(planVersions.id, parsed.data.versionId),
          eq(coachingRelationships.trainerUserId, actor.userId),
        ),
      )
      .limit(1);
    const source = owned[0];
    if (!source) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }

    const content = copyPlanContent(
      parsePlanContentJson(source.version.contentJson),
      createId,
    );
    if (
      !planContentMatchesTemplateType(content, parsed.data.templateType)
    ) {
      return fail(
        c,
        422,
        "TEMPLATE_CONTENT_MISMATCH",
        "Plan version content does not match the selected template type.",
      );
    }

    const now = nowIso();
    const id = createId();
    await db.insert(planTemplates).values({
      id,
      ownership: "trainer",
      trainerUserId: actor.userId,
      title: parsed.data.title,
      templateType: parsed.data.templateType,
      contentJson: JSON.stringify(content),
      recordVersion: 1,
      createdAt: now,
      updatedAt: now,
    });

    const [row] = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, id))
      .limit(1);
    if (!row) {
      return fail(
        c,
        500,
        "TEMPLATE_PERSIST_FAILED",
        "Template could not be loaded.",
      );
    }

    const data = planTemplateSchema.parse(mapPlanTemplate(row));
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_TEMPLATE_FROM_VERSION_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 201,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data, 201);
  },
);

templateRoutes.get(
  "/:templateId",
  operation({
    tag: "Templates",
    summary: "Templates operation for GET /templates/:templateId.",
    description: "Templates operation for GET /templates/:templateId.",
    roles: ["trainer"],
    response: planTemplateSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const templateId = c.req.param("templateId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, templateId))
      .limit(1);
    const row = rows[0];
    if (!row || !canTrainerReadPlanTemplate(row, actor.userId)) {
      return fail(c, 404, "TEMPLATE_NOT_FOUND", "Template not found.");
    }
    return ok(c, planTemplateSchema.parse(mapPlanTemplate(row)));
  },
);

templateRoutes.post(
  "/:templateId/fork",
  operation({
    tag: "Templates",
    summary: "Templates operation for POST /templates/:templateId/fork.",
    description:
      "Copies a global plan template into a new trainer-owned template. Applying a template does not fork it.",
    roles: ["trainer"],
    idempotency: true,
    body: forkPlanTemplateRequestSchema,
    successStatus: [201],
    response: planTemplateSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const body = await c.req.json().catch(() => ({}));
    const parsed = forkPlanTemplateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid fork template request.", {
        issues: parsed.error.issues,
      });
    }

    const idempotencyKey = c.req.header("Idempotency-Key");
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const templateId = c.req.param("templateId");
    const fingerprint = await sha256Hex(
      JSON.stringify({ templateId, title: parsed.data.title ?? null }),
    );
    const db = createDb(c.env.DB);
    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: FORK_TEMPLATE_OPERATION,
      idempotencyKey,
    });
    if (prior) {
      if (prior.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request payload.",
        );
      }
      return c.json(JSON.parse(prior.responseBody), prior.responseStatus as 201);
    }

    const rows = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, templateId))
      .limit(1);
    const source = rows[0];
    if (!source || !canTrainerReadPlanTemplate(source, actor.userId)) {
      return fail(c, 404, "TEMPLATE_NOT_FOUND", "Template not found.");
    }
    if (source.ownership !== "global") {
      return fail(
        c,
        409,
        "TEMPLATE_NOT_FORKABLE",
        "Only a global plan template can be forked.",
      );
    }

    const content = copyPlanContent(
      parsePlanContentJson(source.contentJson),
      createId,
    );
    const now = nowIso();
    const id = createId();
    await db.insert(planTemplates).values({
      id,
      ownership: "trainer",
      trainerUserId: actor.userId,
      title: parsed.data.title ?? source.title,
      templateType: source.templateType,
      contentJson: JSON.stringify(content),
      recordVersion: 1,
      createdAt: now,
      updatedAt: now,
    });

    const [row] = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, id))
      .limit(1);
    if (!row) {
      return fail(
        c,
        500,
        "TEMPLATE_PERSIST_FAILED",
        "Template could not be loaded.",
      );
    }

    const data = planTemplateSchema.parse(mapPlanTemplate(row));
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: FORK_TEMPLATE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 201,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data, 201);
  },
);

templateRoutes.put(
  "/:templateId",
  operation({
    tag: "Templates",
    summary: "Templates operation for PUT /templates/:templateId.",
    description: "Templates operation for PUT /templates/:templateId.",
    roles: ["trainer"],
    body: updatePlanTemplateRequestSchema,
    response: planTemplateSchema,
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
    const parsed = updatePlanTemplateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid update template request.",
        { issues: parsed.error.issues },
      );
    }

    const templateType = parsed.data.templateType;
    if (
      templateType &&
      !planContentMatchesTemplateType(parsed.data.content, templateType)
    ) {
      return fail(
        c,
        422,
        "TEMPLATE_CONTENT_MISMATCH",
        "Template content does not match the selected template type.",
      );
    }

    const templateId = c.req.param("templateId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, templateId))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      (row.ownership !== "global" && row.trainerUserId !== actor.userId)
    ) {
      return fail(c, 404, "TEMPLATE_NOT_FOUND", "Template not found.");
    }
    if (row.ownership === "global") {
      return fail(
        c,
        403,
        "GLOBAL_TEMPLATE_IMMUTABLE",
        "Global plan templates cannot be edited.",
      );
    }

    if (row.recordVersion !== parsed.data.expectedRecordVersion) {
      return fail(
        c,
        409,
        "TEMPLATE_VERSION_CONFLICT",
        "The template was changed after this version was loaded.",
      );
    }

    const nextType = templateType ?? row.templateType;
    if (!planContentMatchesTemplateType(parsed.data.content, nextType)) {
      return fail(
        c,
        422,
        "TEMPLATE_CONTENT_MISMATCH",
        "Template content does not match the selected template type.",
      );
    }

    const prepared = await prepareWritablePlanContent(
      db,
      actor.userId,
      parsed.data.content,
      parsePlanContentJson(row.contentJson),
    );
    if ("code" in prepared) {
      return fail(c, prepared.status, prepared.code, prepared.message);
    }

    const content = copyPlanContent(prepared.content, createId);
    const now = nowIso();
    await db
      .update(planTemplates)
      .set({
        title: parsed.data.title ?? row.title,
        templateType: nextType,
        contentJson: JSON.stringify(content),
        recordVersion: row.recordVersion + 1,
        updatedAt: now,
      })
      .where(eq(planTemplates.id, templateId));

    const [updated] = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, templateId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "TEMPLATE_PERSIST_FAILED",
        "Template could not be loaded.",
      );
    }
    return ok(c, planTemplateSchema.parse(mapPlanTemplate(updated)));
  },
);

templateRoutes.delete(
  "/:templateId",
  operation({
    tag: "Templates",
    summary: "Templates operation for DELETE /templates/:templateId.",
    description: "Templates operation for DELETE /templates/:templateId.",
    roles: ["trainer"],
    response: z.object({ deleted: z.literal(true) }),
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const templateId = c.req.param("templateId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, templateId))
      .limit(1);
    const row = rows[0];
    if (
      !row ||
      (row.ownership !== "global" && row.trainerUserId !== actor.userId)
    ) {
      return fail(c, 404, "TEMPLATE_NOT_FOUND", "Template not found.");
    }
    if (row.ownership === "global") {
      return fail(
        c,
        403,
        "GLOBAL_TEMPLATE_IMMUTABLE",
        "Global plan templates cannot be deleted.",
      );
    }

    await db.delete(planTemplates).where(eq(planTemplates.id, templateId));
    return ok(c, { deleted: true });
  },
);
