import {
  operation,
  cursorParameter,
  limitParameter,
  planFilterParameters,
} from "../openapi/document";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  acknowledgePlanConsistencyRequestSchema,
  createPlanDraftFromVersionRequestSchema,
  createPlanRequestSchema,
  createPlanResponseSchema,
  applyPlanTemplateRequestSchema,
  applyPlanTemplateResponseSchema,
  effectivePlanResponseSchema,
  planConsistencyResponseSchema,
  planContentSchema,
  planListFilterSchema,
  planListResponseSchema,
  planVersionSchema,
  planWithVersionsSchema,
  type PlanContent,
  publishPlanRequestSchema,
  updatePlanDraftRequestSchema,
  assignPlanVersionRequestSchema,
  assignPlanVersionResponseSchema,
  planVersionDiffResponseSchema,
} from "@fitbud/contracts";
import {
  canEditPlanVersion,
  canPromoteScheduledPlanVersion,
  canPublishPlanVersion,
  consistencyFingerprint,
  applyTemplateToPlan,
  isPastOnboardingReview,
  planConsistencyWarnings,
  planScheduleGaps,
} from "@fitbud/core";
import { onboardingStatusForRelationship } from "../domain/client-status";
import { prepareWritablePlanContent } from "../domain/library-snapshots";
import {
  loadAssignmentPolicy,
  reconcilePublishedPlan,
  saveAssignmentPolicy,
} from "../domain/assignment-schedule";
import {
  assignPlanVersion,
  computePlanVersionDiff,
  stableAssignFingerprint,
} from "../domain/plan-version-assign";
import { storeInboxNotification } from "../domain/inbox-notify";
import { requireWritableRelationship } from "../lib/relationship-write-guard";
import { createDb } from "../db/client";
import {
  coachingConfigurations,
  coachingRelationships,
  nutritionExpectations,
  planAssignmentPolicies,
  plans,
  planTemplates,
  planVersions,
  workoutExpectations,
} from "../db/schema";
import {
  mapPlan,
  mapPlanVersion,
  mapPlanVersionSummary,
  parsePlanContentJson,
} from "../domain/mappers";
import { appendChangeLog } from "../domain/sync";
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
import { queueRealtimeHint } from "../realtime/emit";
import { canAccessRelationship } from "./relationships";
import type { Env, Variables } from "../types";

const CREATE_PLAN_OPERATION = "plan.create";
const PUBLISH_PLAN_OPERATION = "plan.publish";
const CREATE_DRAFT_FROM_VERSION_OPERATION = "plan.draft_from_version";
const APPLY_TEMPLATE_OPERATION = "plan.apply_template";
const ASSIGN_PLAN_OPERATION = "plan.assign";

export const planRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

type Db = ReturnType<typeof createDb>;

async function loadOwnedPlan(
  db: Db,
  planId: string,
  trainerUserId: string,
) {
  const rows = await db
    .select({
      plan: plans,
      relationship: coachingRelationships,
    })
    .from(plans)
    .innerJoin(
      coachingRelationships,
      eq(plans.coachingRelationshipId, coachingRelationships.id),
    )
    .where(eq(plans.id, planId))
    .limit(1);
  const row = rows[0];
  if (!row || row.relationship.trainerUserId !== trainerUserId) {
    return null;
  }
  return row;
}

async function loadAccessiblePlan(
  db: Db,
  planId: string,
  actorUserId: string,
  selectedRole: "trainer" | "trainee",
) {
  const rows = await db
    .select({
      plan: plans,
      relationship: coachingRelationships,
    })
    .from(plans)
    .innerJoin(
      coachingRelationships,
      eq(plans.coachingRelationshipId, coachingRelationships.id),
    )
    .where(eq(plans.id, planId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (
    selectedRole === "trainer" &&
    row.relationship.trainerUserId === actorUserId
  ) {
    return row;
  }
  if (
    selectedRole === "trainee" &&
    row.relationship.traineeUserId === actorUserId
  ) {
    return row;
  }
  return null;
}

type PlanVersionFilter = {
  versionStatus?: (typeof planVersions.$inferSelect)["status"];
  effectiveFrom?: string;
  effectiveTo?: string;
};

function versionIntervalOverlap(filter: PlanVersionFilter | undefined) {
  if (!filter?.effectiveFrom && !filter?.effectiveTo) return undefined;
  const parts = [isNotNull(planVersions.effectiveFrom)];
  if (filter.effectiveTo) {
    parts.push(lte(planVersions.effectiveFrom, filter.effectiveTo));
  }
  if (filter.effectiveFrom) {
    parts.push(
      or(
        isNull(planVersions.effectiveTo),
        gte(planVersions.effectiveTo, filter.effectiveFrom),
      )!,
    );
  }
  return and(...parts);
}

async function listVersionsForPlan(
  db: Db,
  planId: string,
  filter?: PlanVersionFilter,
) {
  const conditions = [eq(planVersions.planId, planId)];
  if (filter?.versionStatus) {
    conditions.push(eq(planVersions.status, filter.versionStatus));
  }
  const overlap = versionIntervalOverlap(filter);
  if (overlap) conditions.push(overlap);
  return db
    .select()
    .from(planVersions)
    .where(and(...conditions))
    .orderBy(desc(planVersions.versionNumber));
}

/**
 * D-WEB-10: a plan whose workouts have no weekday, or whose meals have no day,
 * would publish and give the client nothing. Returns the error to send, if any.
 */
function scheduleError(content: PlanContent) {
  const gaps = planScheduleGaps(content);
  if (gaps.workouts) {
    return {
      code: "PLAN_WORKOUTS_UNSCHEDULED",
      message: "Pick a weekday for at least one workout.",
    };
  }
  if (gaps.meals) {
    return {
      code: "PLAN_MEALS_UNSCHEDULED",
      message: "Pick days for at least one meal.",
    };
  }
  return null;
}

/**
 * D-WEB-9: the plan a template is applied to. The open draft if there is one,
 * otherwise the effective published version, otherwise the newest plan (or none)
 * with no content to keep.
 */
async function loadTemplateTarget(db: Db, relationshipId: string) {
  const rows = await db
    .select({ plan: plans, version: planVersions })
    .from(planVersions)
    .innerJoin(plans, eq(planVersions.planId, plans.id))
    .where(
      and(
        eq(plans.coachingRelationshipId, relationshipId),
        inArray(planVersions.status, ["draft", "effective"]),
      ),
    );
  const newest = (key: (row: (typeof rows)[number]) => string, status: string) =>
    rows
      .filter((row) => row.version.status === status)
      .sort((a, b) => key(b).localeCompare(key(a)))[0];
  const draft = newest((row) => row.version.updatedAt, "draft");
  if (draft) {
    return { plan: draft.plan, draft: draft.version, current: draft.version };
  }
  const effective = newest((row) => row.version.effectiveFrom ?? "", "effective");
  if (effective) {
    return { plan: effective.plan, draft: null, current: effective.version };
  }
  const [latest] = await db
    .select()
    .from(plans)
    .where(eq(plans.coachingRelationshipId, relationshipId))
    .orderBy(desc(plans.createdAt))
    .limit(1);
  return { plan: latest ?? null, draft: null, current: null };
}

async function supersedeEffectiveVersions(
  db: Db,
  planId: string,
  now: string,
  exceptVersionId?: string,
) {
  const effectiveRows = await db
    .select()
    .from(planVersions)
    .where(
      and(eq(planVersions.planId, planId), eq(planVersions.status, "effective")),
    );
  const superseded = [];
  for (const row of effectiveRows) {
    if (exceptVersionId && row.id === exceptVersionId) continue;
    await db
      .update(planVersions)
      .set({
        status: "superseded",
        effectiveTo: now,
        updatedAt: now,
      })
      .where(eq(planVersions.id, row.id));
    superseded.push(row);
  }
  return superseded;
}

export async function promoteDueScheduledVersions(
  db: Db,
  relationshipId: string,
  now: string,
  env?: Env,
): Promise<void> {
  const scheduled = await db
    .select({
      version: planVersions,
      plan: plans,
    })
    .from(planVersions)
    .innerJoin(plans, eq(planVersions.planId, plans.id))
    .where(
      and(
        eq(plans.coachingRelationshipId, relationshipId),
        eq(planVersions.status, "scheduled"),
      ),
    );

  for (const row of scheduled) {
    if (
      !canPromoteScheduledPlanVersion(row.version.status) ||
      !row.version.effectiveFrom ||
      row.version.effectiveFrom > now
    ) {
      continue;
    }
    const relationships = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const relationship = relationships[0];
    if (!relationship || relationship.status === "ended") continue;
    const previous = await supersedeEffectiveVersions(db, row.plan.id, now);
    await db
      .update(planVersions)
      .set({
        status: "effective",
        updatedAt: now,
      })
      .where(eq(planVersions.id, row.version.id));
    const policy = await loadAssignmentPolicy(db, row.version.id);
    const [updated] = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.id, row.version.id))
      .limit(1);
    if (updated) {
      await reconcilePublishedPlan(db, {
        relationshipId,
        traineeUserId: relationship.traineeUserId,
        newVersion: updated,
        previousVersions: previous,
        dietScope: policy?.dietAdjustmentScope ?? "today_onward",
        now,
      });
    }
    if (env) {
      queueRealtimeHint(env, {
        eventType: "effective_plan_changed",
        entityType: "plan_version",
        entityId: row.version.id,
        coachingRelationshipId: relationshipId,
        serverVersion: row.version.recordVersion,
      });
    }
  }
}

planRoutes.get(
  "/relationships/:relationshipId",
  operation({
    tag: "Plans",
    summary: "Plans operation for GET /plans/relationships/:relationshipId.",
    description:
      "Plans operation for GET /plans/relationships/:relationshipId. Optional versionStatus, effectiveFrom, and effectiveTo select versions whose status matches and whose effective interval overlaps the date window. Omitted filters keep the unfiltered list, including drafts. The effective plan remains the version with status effective.",
    roles: ["trainer", "trainee"],
    parameters: [
      ...planFilterParameters(),
      limitParameter({ defaultValue: 20, maximum: 1 }),
      cursorParameter(),
    ],
    response: planListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const relationshipId = c.req.param("relationshipId");
    const db = createDb(c.env.DB);
    const relationships = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const relationship = relationships[0];
    if (!relationship || !canAccessRelationship(actor, relationship)) {
      return fail(
        c,
        404,
        "RELATIONSHIP_NOT_FOUND",
        "Coaching relationship not found.",
      );
    }

    await promoteDueScheduledVersions(db, relationshipId, nowIso(), c.env);

    const limitRaw = Number(c.req.query("limit") ?? "20");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 50)
      : 20;
    const cursor = c.req.query("cursor");
    const decoded = cursor ? decodeCursor(cursor) : null;
    if (cursor && !decoded) {
      return fail(c, 400, "INVALID_CURSOR", "Cursor is invalid.");
    }

    const filterParsed = planListFilterSchema.safeParse({
      versionStatus: c.req.query("versionStatus") || undefined,
      effectiveFrom: c.req.query("effectiveFrom") || undefined,
      effectiveTo: c.req.query("effectiveTo") || undefined,
    });
    if (!filterParsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid plan filter.", {
        issues: filterParsed.error.issues,
      });
    }
    const versionFilter: PlanVersionFilter = {
      versionStatus: filterParsed.data.versionStatus,
      effectiveFrom: filterParsed.data.effectiveFrom
        ? new Date(filterParsed.data.effectiveFrom).toISOString()
        : undefined,
      effectiveTo: filterParsed.data.effectiveTo
        ? new Date(filterParsed.data.effectiveTo).toISOString()
        : undefined,
    };
    const hasVersionFilter = Boolean(
      versionFilter.versionStatus ||
        versionFilter.effectiveFrom ||
        versionFilter.effectiveTo,
    );

    const conditions = [eq(plans.coachingRelationshipId, relationshipId)];
    if (hasVersionFilter) {
      const versionConditions = [
        eq(plans.coachingRelationshipId, relationshipId),
      ];
      if (versionFilter.versionStatus) {
        versionConditions.push(eq(planVersions.status, versionFilter.versionStatus));
      }
      const overlap = versionIntervalOverlap(versionFilter);
      if (overlap) versionConditions.push(overlap);
      const matching = await db
        .select({ planId: planVersions.planId })
        .from(planVersions)
        .innerJoin(plans, eq(planVersions.planId, plans.id))
        .where(and(...versionConditions));
      const matchingIds = [...new Set(matching.map((row) => row.planId))];
      if (matchingIds.length === 0) {
        return ok(c, planListResponseSchema.parse({ items: [], nextCursor: null }));
      }
      conditions.push(inArray(plans.id, matchingIds));
    }
    if (decoded) {
      conditions.push(
        or(
          lt(plans.createdAt, decoded.k),
          and(eq(plans.createdAt, decoded.k), lt(plans.id, decoded.id)),
        )!,
      );
    }

    const rows = await db
      .select()
      .from(plans)
      .where(and(...conditions))
      .orderBy(desc(plans.createdAt), desc(plans.id))
      .limit(limit + 1);

    const page = buildPage(rows, limit, (item) => item.createdAt);
    const items = [];
    for (const plan of page.items) {
      const versions = await listVersionsForPlan(
        db,
        plan.id,
        hasVersionFilter ? versionFilter : undefined,
      );
      items.push(
        planWithVersionsSchema.parse({
          plan: mapPlan(plan),
          versions: versions.map(mapPlanVersionSummary),
        }),
      );
    }

    return ok(
      c,
      planListResponseSchema.parse({
        items,
        nextCursor: page.nextCursor,
      }),
    );
  },
);

planRoutes.get(
  "/relationships/:relationshipId/effective",
  operation({
    tag: "Plans",
    summary: "Plans operation for GET /plans/relationships/:relationshipId/effective.",
    description: "Plans operation for GET /plans/relationships/:relationshipId/effective.",
    roles: ["trainer", "trainee"],
    response: effectivePlanResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const relationshipId = c.req.param("relationshipId");
    const db = createDb(c.env.DB);
    const relationships = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const relationship = relationships[0];
    if (!relationship || !canAccessRelationship(actor, relationship)) {
      return fail(
        c,
        404,
        "RELATIONSHIP_NOT_FOUND",
        "Coaching relationship not found.",
      );
    }

    const now = nowIso();
    await promoteDueScheduledVersions(db, relationshipId, now, c.env);

    const rows = await db
      .select({
        plan: plans,
        version: planVersions,
      })
      .from(planVersions)
      .innerJoin(plans, eq(planVersions.planId, plans.id))
      .where(
        and(
          eq(plans.coachingRelationshipId, relationshipId),
          eq(planVersions.status, "effective"),
        ),
      )
      .orderBy(desc(planVersions.effectiveFrom), desc(planVersions.versionNumber))
      .limit(1);

    const row = rows[0];
    // Closed horizon (end coaching) leaves status=effective but effectiveTo in
    // the past — treat as no live plan so reactivation shows the waiting state.
    const closed =
      row?.version.effectiveTo != null &&
      Date.parse(row.version.effectiveTo) <= Date.parse(now);
    if (!row || closed) {
      return ok(
        c,
        effectivePlanResponseSchema.parse({ plan: null, version: null }),
      );
    }

    return ok(
      c,
      effectivePlanResponseSchema.parse({
        plan: mapPlan(row.plan),
        version: mapPlanVersion(row.version),
      }),
    );
  },
);

planRoutes.post(
  "/relationships/:relationshipId",
  operation({
    tag: "Plans",
    summary: "Plans operation for POST /plans/relationships/:relationshipId.",
    description: "Plans operation for POST /plans/relationships/:relationshipId.",
    roles: ["trainer"],
    idempotency: true,
    body: createPlanRequestSchema,
    successStatus: [201],
    response: createPlanResponseSchema,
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
    const parsed = createPlanRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid create plan request.", {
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

    const relationshipId = c.req.param("relationshipId");
    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const db = createDb(c.env.DB);

    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_PLAN_OPERATION,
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

    const relationships = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const relationship = relationships[0];
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(
        c,
        404,
        "RELATIONSHIP_NOT_FOUND",
        "Coaching relationship not found.",
      );
    }

    const onboardingStatus = await onboardingStatusForRelationship(
      db,
      relationship,
    );
    if (!isPastOnboardingReview(onboardingStatus)) {
      return fail(
        c,
        409,
        "PLAN_NOT_ALLOWED",
        "Plans require a coaching-ready or active client.",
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
    const planId = createId();
    const versionId = createId();
    await db.insert(plans).values({
      id: planId,
      coachingRelationshipId: relationshipId,
      title: parsed.data.title,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(planVersions).values({
      id: versionId,
      planId,
      versionNumber: 1,
      status: "draft",
      recordVersion: 1,
      contentJson: JSON.stringify(prepared.content),
      creationSource: "blank",
      sourceTemplateId: null,
      publishedAt: null,
      effectiveFrom: null,
      effectiveTo: null,
      createdAt: now,
      updatedAt: now,
    });

    const [plan] = await db.select().from(plans).where(eq(plans.id, planId)).limit(1);
    const [version] = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.id, versionId))
      .limit(1);
    if (!plan || !version) {
      return fail(c, 500, "PLAN_PERSIST_FAILED", "Plan could not be loaded.");
    }

    const data = createPlanResponseSchema.parse({
      plan: mapPlan(plan),
      version: mapPlanVersion(version),
    });
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_PLAN_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 201,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data, 201);
  },
);

planRoutes.post(
  "/relationships/:relationshipId/from-template",
  operation({
    tag: "Plans",
    summary: "Plans operation for POST /plans/relationships/:relationshipId/from-template.",
    description: "Plans operation for POST /plans/relationships/:relationshipId/from-template.",
    roles: ["trainer"],
    idempotency: true,
    body: applyPlanTemplateRequestSchema,
    response: applyPlanTemplateResponseSchema,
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
    const parsed = applyPlanTemplateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid apply template request.",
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

    const relationshipId = c.req.param("relationshipId");
    const fingerprint = await sha256Hex(
      JSON.stringify({ relationshipId, ...parsed.data }),
    );
    const db = createDb(c.env.DB);

    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: APPLY_TEMPLATE_OPERATION,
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
        prior.responseStatus as 200 | 201,
      );
    }

    const relationships = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const relationship = relationships[0];
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(
        c,
        404,
        "RELATIONSHIP_NOT_FOUND",
        "Coaching relationship not found.",
      );
    }
    const onboardingStatus = await onboardingStatusForRelationship(
      db,
      relationship,
    );
    if (!isPastOnboardingReview(onboardingStatus)) {
      return fail(
        c,
        409,
        "PLAN_NOT_ALLOWED",
        "Plans require a coaching-ready or active client.",
      );
    }

    const templates = await db
      .select()
      .from(planTemplates)
      .where(eq(planTemplates.id, parsed.data.templateId))
      .limit(1);
    const template = templates[0];
    if (
      !template ||
      (template.ownership !== "global" &&
        template.trainerUserId !== actor.userId)
    ) {
      return fail(c, 404, "TEMPLATE_NOT_FOUND", "Template not found.");
    }

    await promoteDueScheduledVersions(db, relationshipId, nowIso(), c.env);
    const target = await loadTemplateTarget(db, relationshipId);
    // Only the half the template covers gets fresh copies (D-WEB-9), so a later
    // template edit never changes this draft and the other half is kept as is.
    const content = applyTemplateToPlan(
      target.current ? parsePlanContentJson(target.current.contentJson) : null,
      parsePlanContentJson(template.contentJson),
      template.templateType,
      createId,
    );
    const title = parsed.data.title ?? template.title;
    const now = nowIso();

    let plan = target.plan;
    let updatedExistingDraft = false;
    let versionId: string;
    let responseStatus: 200 | 201 = 201;

    if (!plan) {
      const planId = createId();
      versionId = createId();
      await db.insert(plans).values({
        id: planId,
        coachingRelationshipId: relationshipId,
        title,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(planVersions).values({
        id: versionId,
        planId,
        versionNumber: 1,
        status: "draft",
        recordVersion: 1,
        contentJson: JSON.stringify(content),
        creationSource: "template",
        sourceTemplateId: template.id,
        publishedAt: null,
        effectiveFrom: null,
        effectiveTo: null,
        createdAt: now,
        updatedAt: now,
      });
      const [createdPlan] = await db
        .select()
        .from(plans)
        .where(eq(plans.id, planId))
        .limit(1);
      plan = createdPlan ?? null;
    } else {
      const draft = target.draft;
      if (draft) {
        if (
          parsed.data.expectedRecordVersion !== undefined &&
          draft.recordVersion !== parsed.data.expectedRecordVersion
        ) {
          return fail(
            c,
            409,
            "PLAN_VERSION_CONFLICT",
            "The plan draft was changed after this version was loaded.",
          );
        }
        await db
          .update(planVersions)
          .set({
            contentJson: JSON.stringify(content),
            creationSource: "template",
            sourceTemplateId: template.id,
            recordVersion: draft.recordVersion + 1,
            updatedAt: now,
          })
          .where(eq(planVersions.id, draft.id));
        // Keep the plan title: Use creates/updates a draft only. The published
        // version card must not rename until the trainer publishes.
        await db
          .update(plans)
          .set({ updatedAt: now })
          .where(eq(plans.id, plan.id));
        versionId = draft.id;
        updatedExistingDraft = true;
        responseStatus = 200;
      } else {
        const latest = await db
          .select()
          .from(planVersions)
          .where(eq(planVersions.planId, plan.id))
          .orderBy(desc(planVersions.versionNumber))
          .limit(1);
        const nextNumber = (latest[0]?.versionNumber ?? 0) + 1;
        versionId = createId();
        await db.insert(planVersions).values({
          id: versionId,
          planId: plan.id,
          versionNumber: nextNumber,
          status: "draft",
          recordVersion: 1,
          contentJson: JSON.stringify(content),
          creationSource: "template",
          sourceTemplateId: template.id,
          publishedAt: null,
          effectiveFrom: null,
          effectiveTo: null,
          createdAt: now,
          updatedAt: now,
        });
        await db
          .update(plans)
          .set({ updatedAt: now })
          .where(eq(plans.id, plan.id));
      }
      const [refreshed] = await db
        .select()
        .from(plans)
        .where(eq(plans.id, plan.id))
        .limit(1);
      plan = refreshed ?? plan;
    }

    if (!plan) {
      return fail(c, 500, "PLAN_PERSIST_FAILED", "Plan could not be loaded.");
    }

    const [version] = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.id, versionId))
      .limit(1);
    if (!version) {
      return fail(
        c,
        500,
        "PLAN_VERSION_PERSIST_FAILED",
        "Plan version could not be loaded.",
      );
    }

    const data = applyPlanTemplateResponseSchema.parse({
      plan: mapPlan(plan),
      version: mapPlanVersion(version),
      updatedExistingDraft,
    });
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: APPLY_TEMPLATE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data, responseStatus);
  },
);

planRoutes.get(
  "/:planId",
  operation({
    tag: "Plans",
    summary: "Plans operation for GET /plans/:planId.",
    description: "Plans operation for GET /plans/:planId.",
    roles: ["trainer", "trainee"],
    response: planWithVersionsSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const planId = c.req.param("planId");
    const db = createDb(c.env.DB);
    const owned = await loadAccessiblePlan(
      db,
      planId,
      actor.userId,
      actor.selectedRole,
    );
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }

    await promoteDueScheduledVersions(
      db,
      owned.plan.coachingRelationshipId,
      nowIso(),
      c.env,
    );
    const versions = await listVersionsForPlan(db, planId);
    return ok(
      c,
      planWithVersionsSchema.parse({
        plan: mapPlan(owned.plan),
        versions: versions.map(mapPlanVersionSummary),
      }),
    );
  },
);

planRoutes.get(
  "/:planId/versions/:versionId",
  operation({
    tag: "Plans",
    summary: "Plans operation for GET /plans/:planId/versions/:versionId.",
    description: "Plans operation for GET /plans/:planId/versions/:versionId.",
    roles: ["trainer", "trainee"],
    response: planVersionSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const planId = c.req.param("planId");
    const versionId = c.req.param("versionId");
    const db = createDb(c.env.DB);
    const owned = await loadAccessiblePlan(
      db,
      planId,
      actor.userId,
      actor.selectedRole,
    );
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }

    const versions = await db
      .select()
      .from(planVersions)
      .where(
        and(eq(planVersions.id, versionId), eq(planVersions.planId, planId)),
      )
      .limit(1);
    const version = versions[0];
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }

    return ok(c, planVersionSchema.parse(mapPlanVersion(version)));
  },
);

planRoutes.put(
  "/:planId/versions/:versionId",
  operation({
    tag: "Plans",
    summary: "Plans operation for PUT /plans/:planId/versions/:versionId.",
    description: "Plans operation for PUT /plans/:planId/versions/:versionId.",
    roles: ["trainer"],
    body: updatePlanDraftRequestSchema,
    response: planVersionSchema,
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
    const parsed = updatePlanDraftRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid plan draft update.", {
        issues: parsed.error.issues,
      });
    }

    const planId = c.req.param("planId");
    const versionId = c.req.param("versionId");
    const db = createDb(c.env.DB);
    const owned = await loadOwnedPlan(db, planId, actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }

    const versions = await db
      .select()
      .from(planVersions)
      .where(
        and(eq(planVersions.id, versionId), eq(planVersions.planId, planId)),
      )
      .limit(1);
    const version = versions[0];
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }

    if (!canEditPlanVersion(version.status)) {
      return fail(
        c,
        409,
        "PLAN_VERSION_IMMUTABLE",
        "Published, effective, scheduled, or superseded plan versions cannot be edited.",
      );
    }

    if (version.recordVersion !== parsed.data.expectedRecordVersion) {
      return fail(
        c,
        409,
        "PLAN_VERSION_CONFLICT",
        "The plan draft was changed after this version was loaded.",
      );
    }

    const prepared = await prepareWritablePlanContent(
      db,
      actor.userId,
      parsed.data.content,
      parsePlanContentJson(version.contentJson),
    );
    if ("code" in prepared) {
      return fail(c, prepared.status, prepared.code, prepared.message);
    }

    const now = nowIso();
    if (parsed.data.title) {
      await db
        .update(plans)
        .set({ title: parsed.data.title, updatedAt: now })
        .where(eq(plans.id, planId));
    }

    await db
      .update(planVersions)
      .set({
        contentJson: JSON.stringify(prepared.content),
        recordVersion: version.recordVersion + 1,
        updatedAt: now,
      })
      .where(
        and(
          eq(planVersions.id, versionId),
          eq(planVersions.recordVersion, parsed.data.expectedRecordVersion),
        ),
      );

    const [updated] = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.id, versionId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "PLAN_VERSION_PERSIST_FAILED",
        "Plan version could not be loaded.",
      );
    }
    return ok(c, planVersionSchema.parse(mapPlanVersion(updated)));
  },
);

planRoutes.delete(
  "/:planId/versions/:versionId",
  operation({
    tag: "Plans",
    summary: "Discard a draft plan version.",
    description:
      "Deletes a draft plan version. Published, scheduled, effective, and superseded versions are immutable. A plan with no remaining versions is removed too.",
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
    const planId = c.req.param("planId");
    const versionId = c.req.param("versionId");
    const db = createDb(c.env.DB);
    const owned = await loadOwnedPlan(db, planId, actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }
    const writable = await requireWritableRelationship(c, db, owned.relationship.id);
    if (!writable.ok) {
      return writable.response;
    }
    const versions = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.planId, planId));
    const version = versions.find((row) => row.id === versionId);
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }
    if (version.status !== "draft") {
      return fail(
        c,
        409,
        "PLAN_VERSION_IMMUTABLE",
        "Only draft plan versions can be discarded.",
      );
    }
    await db
      .delete(planAssignmentPolicies)
      .where(eq(planAssignmentPolicies.planVersionId, versionId));
    await db.delete(planVersions).where(eq(planVersions.id, versionId));
    if (versions.length === 1) {
      await db.delete(plans).where(eq(plans.id, planId));
    }
    return ok(c, { deleted: true as const });
  },
);

planRoutes.post(
  "/:planId/versions/:versionId/preview",
  operation({
    tag: "Plans",
    summary: "Plans operation for POST /plans/:planId/versions/:versionId/preview.",
    description: "Plans operation for POST /plans/:planId/versions/:versionId/preview.",
    roles: ["trainer"],
    response: planVersionSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const planId = c.req.param("planId");
    const versionId = c.req.param("versionId");
    const db = createDb(c.env.DB);
    const owned = await loadOwnedPlan(db, planId, actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }

    const versions = await db
      .select()
      .from(planVersions)
      .where(
        and(eq(planVersions.id, versionId), eq(planVersions.planId, planId)),
      )
      .limit(1);
    const version = versions[0];
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }

    const content = planContentSchema.safeParse(
      JSON.parse(version.contentJson) as unknown,
    );
    if (!content.success) {
      return fail(
        c,
        422,
        "PLAN_CONTENT_INVALID",
        "Plan content failed validation and cannot be previewed.",
        { issues: content.error.issues },
      );
    }

    return ok(
      c,
      planVersionSchema.parse({
        ...mapPlanVersion(version),
        content: content.data,
      }),
    );
  },
);

planRoutes.post(
  "/:planId/versions/:versionId/publish",
  operation({
    tag: "Plans",
    summary: "Plans operation for POST /plans/:planId/versions/:versionId/publish.",
    description: "Plans operation for POST /plans/:planId/versions/:versionId/publish.",
    roles: ["trainer"],
    idempotency: true,
    body: publishPlanRequestSchema,
    response: planVersionSchema,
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
    const parsed = publishPlanRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid publish plan request.", {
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

    const planId = c.req.param("planId");
    const versionId = c.req.param("versionId");
    const fingerprint = await sha256Hex(
      JSON.stringify({ planId, versionId, ...parsed.data }),
    );
    const db = createDb(c.env.DB);

    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: PUBLISH_PLAN_OPERATION,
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
        prior.responseStatus as 200,
      );
    }

    const owned = await loadOwnedPlan(db, planId, actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }
    const writablePublish = await requireWritableRelationship(
      c,
      db,
      owned.relationship.id,
    );
    if (!writablePublish.ok) return writablePublish.response;

    const versions = await db
      .select()
      .from(planVersions)
      .where(
        and(eq(planVersions.id, versionId), eq(planVersions.planId, planId)),
      )
      .limit(1);
    const version = versions[0];
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }

    if (!canPublishPlanVersion(version.status)) {
      return fail(
        c,
        409,
        "INVALID_PLAN_TRANSITION",
        "Only draft plan versions can be published or scheduled.",
      );
    }

    if (version.recordVersion !== parsed.data.expectedRecordVersion) {
      return fail(
        c,
        409,
        "PLAN_VERSION_CONFLICT",
        "The plan draft was changed after this version was loaded.",
      );
    }

    const content = planContentSchema.safeParse(
      JSON.parse(version.contentJson) as unknown,
    );
    if (!content.success) {
      return fail(
        c,
        422,
        "PLAN_CONTENT_INVALID",
        "Plan content failed validation and cannot be published.",
        { issues: content.error.issues },
      );
    }
    const unscheduled = scheduleError(content.data);
    if (unscheduled) {
      return fail(c, 422, unscheduled.code, unscheduled.message);
    }

    const now = nowIso();
    let nextStatus: "effective" | "scheduled" | "published" = "effective";
    let effectiveFrom = now;

    if (parsed.data.mode === "scheduled") {
      if (!parsed.data.effectiveFrom) {
        return fail(
          c,
          400,
          "EFFECTIVE_FROM_REQUIRED",
          "Scheduled publish requires effectiveFrom.",
        );
      }
      if (parsed.data.effectiveFrom <= now) {
        return fail(
          c,
          422,
          "EFFECTIVE_FROM_NOT_FUTURE",
          "Scheduled effectiveFrom must be in the future.",
        );
      }
      nextStatus = "scheduled";
      effectiveFrom = parsed.data.effectiveFrom;
    } else if (parsed.data.effectiveFrom) {
      if (parsed.data.effectiveFrom > now) {
        nextStatus = "scheduled";
        effectiveFrom = parsed.data.effectiveFrom;
      } else {
        nextStatus = "effective";
        effectiveFrom = parsed.data.effectiveFrom;
      }
    }

    let previousVersions: Awaited<ReturnType<typeof supersedeEffectiveVersions>> =
      [];
    if (nextStatus === "effective") {
      previousVersions = await supersedeEffectiveVersions(db, planId, now);
    }

    await db
      .update(planVersions)
      .set({
        status: nextStatus,
        recordVersion: version.recordVersion + 1,
        publishedAt: now,
        effectiveFrom,
        updatedAt: now,
      })
      .where(
        and(
          eq(planVersions.id, versionId),
          eq(planVersions.recordVersion, parsed.data.expectedRecordVersion),
        ),
      );

    await db
      .update(plans)
      .set({ updatedAt: now })
      .where(eq(plans.id, planId));

    const [updated] = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.id, versionId))
      .limit(1);
    if (!updated) {
      return fail(
        c,
        500,
        "PLAN_VERSION_PERSIST_FAILED",
        "Plan version could not be loaded.",
      );
    }

    const dietScope = parsed.data.dietScope ?? "today_onward";
    if (nextStatus === "effective") {
      await reconcilePublishedPlan(db, {
        relationshipId: owned.relationship.id,
        traineeUserId: owned.relationship.traineeUserId,
        newVersion: updated,
        previousVersions,
        dietScope,
        now,
      });
    } else {
      const existingPolicy = await loadAssignmentPolicy(db, updated.id);
      await saveAssignmentPolicy(db, {
        planVersionId: updated.id,
        dietAdjustmentScope: dietScope,
        dietScopeLocalDate: null,
        futureMealPlanVersionId: null,
        consistencyAckFingerprint:
          existingPolicy?.consistencyAckFingerprint ?? null,
      });
    }

    const data = planVersionSchema.parse(mapPlanVersion(updated));
    if (nextStatus === "effective") {
      await appendChangeLog(db, {
        entityType: "effective_plan",
        recordId: data.id,
        changeKind: "upsert",
        serverVersion: data.recordVersion,
        coachingRelationshipId: owned.relationship.id,
        traineeUserId: owned.relationship.traineeUserId,
      });
      queueRealtimeHint(c.env, {
        eventType: "effective_plan_changed",
        entityType: "plan_version",
        entityId: data.id,
        coachingRelationshipId: owned.relationship.id,
        serverVersion: data.recordVersion,
      });
    }
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: PUBLISH_PLAN_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data);
  },
);

planRoutes.post(
  "/:planId/versions",
  operation({
    tag: "Plans",
    summary: "Plans operation for POST /plans/:planId/versions.",
    description: "Plans operation for POST /plans/:planId/versions.",
    roles: ["trainer"],
    idempotency: true,
    body: createPlanDraftFromVersionRequestSchema,
    successStatus: [201],
    response: planVersionSchema,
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
    const parsed = createPlanDraftFromVersionRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid create draft from version request.",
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

    const planId = c.req.param("planId");
    const fingerprint = await sha256Hex(
      JSON.stringify({ planId, ...parsed.data }),
    );
    const db = createDb(c.env.DB);

    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_DRAFT_FROM_VERSION_OPERATION,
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

    const owned = await loadOwnedPlan(db, planId, actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }

    const sources = await db
      .select()
      .from(planVersions)
      .where(
        and(
          eq(planVersions.id, parsed.data.sourceVersionId),
          eq(planVersions.planId, planId),
        ),
      )
      .limit(1);
    const source = sources[0];
    if (!source) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Source plan version not found.");
    }

    const existingDrafts = await db
      .select()
      .from(planVersions)
      .where(
        and(eq(planVersions.planId, planId), eq(planVersions.status, "draft")),
      )
      .limit(1);
    if (existingDrafts[0]) {
      return fail(
        c,
        409,
        "PLAN_DRAFT_EXISTS",
        "A draft version already exists for this plan.",
      );
    }

    const latest = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.planId, planId))
      .orderBy(desc(planVersions.versionNumber))
      .limit(1);
    const nextNumber = (latest[0]?.versionNumber ?? 0) + 1;
    const now = nowIso();
    const versionId = createId();
    await db.insert(planVersions).values({
      id: versionId,
      planId,
      versionNumber: nextNumber,
      status: "draft",
      recordVersion: 1,
      contentJson: source.contentJson,
      creationSource: parsed.data.asAdjustment ? "adjustment" : "previous_version",
      sourceTemplateId: source.sourceTemplateId,
      publishedAt: null,
      effectiveFrom: null,
      effectiveTo: null,
      createdAt: now,
      updatedAt: now,
    });
    await db.update(plans).set({ updatedAt: now }).where(eq(plans.id, planId));

    const [created] = await db
      .select()
      .from(planVersions)
      .where(eq(planVersions.id, versionId))
      .limit(1);
    if (!created) {
      return fail(
        c,
        500,
        "PLAN_VERSION_PERSIST_FAILED",
        "Plan version could not be loaded.",
      );
    }

    const data = planVersionSchema.parse(mapPlanVersion(created));
    const responseBody = { data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: CREATE_DRAFT_FROM_VERSION_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 201,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return ok(c, data, 201);
  },
);

async function loadPlanConsistency(
  db: Db,
  version: typeof planVersions.$inferSelect,
  relationshipId: string,
) {
  const content = parsePlanContentJson(version.contentJson);
  const configRows = await db
    .select({
      sessionsPerWeek: workoutExpectations.sessionsPerWeek,
      mealsPerDay: nutritionExpectations.mealsPerDay,
    })
    .from(coachingConfigurations)
    .innerJoin(
      workoutExpectations,
      eq(workoutExpectations.coachingConfigurationId, coachingConfigurations.id),
    )
    .innerJoin(
      nutritionExpectations,
      eq(
        nutritionExpectations.coachingConfigurationId,
        coachingConfigurations.id,
      ),
    )
    .where(
      and(
        eq(coachingConfigurations.coachingRelationshipId, relationshipId),
        eq(coachingConfigurations.status, "active"),
      ),
    )
    .limit(1);
  const config = configRows[0];
  const warnings = config
    ? planConsistencyWarnings({
        sessionsPerWeek: config.sessionsPerWeek,
        mealsPerDay: config.mealsPerDay,
        workoutDays: content.workoutDays,
        mealPrescriptions: content.mealPrescriptions,
      })
    : [];
  const fingerprint = consistencyFingerprint(warnings);
  const policy = await loadAssignmentPolicy(db, version.id);
  return planConsistencyResponseSchema.parse({
    fingerprint,
    acknowledged:
      fingerprint.length > 0 &&
      policy?.consistencyAckFingerprint === fingerprint,
    warnings,
    dietAdjustmentScope: policy?.dietAdjustmentScope ?? null,
  });
}

planRoutes.get(
  "/:planId/versions/:versionId/consistency",
  operation({
    tag: "Plans",
    summary: "Compare plan content with active configuration expectations.",
    description:
      "Returns an actionable warning when weekday sessions or meal slots disagree with configuration. This is not an adherence exception.",
    roles: ["trainer"],
    response: planConsistencyResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const db = createDb(c.env.DB);
    const owned = await loadOwnedPlan(db, c.req.param("planId"), actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }
    const versions = await db
      .select()
      .from(planVersions)
      .where(
        and(
          eq(planVersions.id, c.req.param("versionId")),
          eq(planVersions.planId, owned.plan.id),
        ),
      )
      .limit(1);
    const version = versions[0];
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }
    return ok(c, await loadPlanConsistency(db, version, owned.relationship.id));
  },
);

planRoutes.post(
  "/:planId/versions/:versionId/consistency-acknowledgement",
  operation({
    tag: "Plans",
    summary: "Acknowledge a plan and configuration difference.",
    description:
      "Records that the trainer accepts the current difference. It does not change plan content, assignments, or exceptions.",
    roles: ["trainer"],
    body: acknowledgePlanConsistencyRequestSchema,
    response: planConsistencyResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const parsed = acknowledgePlanConsistencyRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid acknowledgement.");
    }
    const db = createDb(c.env.DB);
    const owned = await loadOwnedPlan(db, c.req.param("planId"), actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }
    const writablePlan = await requireWritableRelationship(
      c,
      db,
      owned.relationship.id,
    );
    if (!writablePlan.ok) return writablePlan.response;
    const versions = await db
      .select()
      .from(planVersions)
      .where(
        and(
          eq(planVersions.id, c.req.param("versionId")),
          eq(planVersions.planId, owned.plan.id),
        ),
      )
      .limit(1);
    const version = versions[0];
    if (!version) {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }
    const current = await loadPlanConsistency(
      db,
      version,
      owned.relationship.id,
    );
    if (current.warnings.length === 0) {
      return fail(
        c,
        422,
        "NO_CONSISTENCY_WARNING",
        "There is no configuration difference to acknowledge.",
      );
    }
    if (parsed.data.fingerprint !== current.fingerprint) {
      return fail(
        c,
        409,
        "CONSISTENCY_FINGERPRINT_MISMATCH",
        "The plan or configuration changed. Review the warning again.",
      );
    }
    const existing = await loadAssignmentPolicy(db, version.id);
    await saveAssignmentPolicy(db, {
      planVersionId: version.id,
      dietAdjustmentScope: existing?.dietAdjustmentScope ?? null,
      dietScopeLocalDate: existing?.dietScopeLocalDate ?? null,
      futureMealPlanVersionId: existing?.futureMealPlanVersionId ?? null,
      consistencyAckFingerprint: current.fingerprint,
    });
    return ok(
      c,
      await loadPlanConsistency(db, version, owned.relationship.id),
    );
  },
);

planRoutes.post(
  "/:planId/versions/:versionId/assign",
  operation({
    tag: "Plans",
    summary: "Assign plan version",
    description: "Publishes when needed and generates workout and meal assignments.",
    roles: ["trainer"],
    body: assignPlanVersionRequestSchema,
    response: assignPlanVersionResponseSchema,
    idempotency: true,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const idempotencyKey = c.req.header("Idempotency-Key")?.trim();
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }
    const body = await c.req.json().catch(() => null);
    const parsed = assignPlanVersionRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid assign request.");
    }
    if (parsed.data.window > 35) {
      return fail(c, 400, "RANGE_TOO_LARGE", "Assignment window exceeds 35 days.");
    }
    const planId = c.req.param("planId");
    const versionId = c.req.param("versionId");
    const fingerprint = await sha256Hex(
      stableAssignFingerprint(planId, versionId, parsed.data),
    );
    const db = createDb(c.env.DB);
    const prior = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: ASSIGN_PLAN_OPERATION,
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
      return c.json(JSON.parse(prior.responseBody), prior.responseStatus as 200);
    }
    const owned = await loadOwnedPlan(db, planId, actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }
    const writable = await requireWritableRelationship(c, db, owned.relationship.id);
    if (!writable.ok) {
      return writable.response;
    }
    // Only a draft is being published here; an already published version keeps
    // its content and stays assignable.
    if (!parsed.data.dryRun) {
      const [draft] = await db
        .select()
        .from(planVersions)
        .where(
          and(
            eq(planVersions.id, versionId),
            eq(planVersions.planId, planId),
            eq(planVersions.status, "draft"),
          ),
        )
        .limit(1);
      const unscheduled = draft
        ? scheduleError(parsePlanContentJson(draft.contentJson))
        : null;
      if (unscheduled) {
        return fail(c, 422, unscheduled.code, unscheduled.message);
      }
    }
    try {
      const result = await assignPlanVersion(db, {
        planId,
        versionId,
        relationshipId: owned.relationship.id,
        traineeUserId: owned.relationship.traineeUserId,
        request: parsed.data,
        dryRun: parsed.data.dryRun ?? false,
      });
      if (parsed.data.notifyClient && !parsed.data.dryRun) {
        await storeInboxNotification(db, {
          recipientUserId: owned.relationship.traineeUserId,
          relationshipId: owned.relationship.id,
          notificationType: "plan_published",
          domainEntityId: versionId,
          dedupeKey: `plan-published:${versionId}`,
        });
      }
      const data = assignPlanVersionResponseSchema.parse(result);
      const responseBody = { data };
      await saveIdempotencyRecord(db, {
        actorUserId: actor.userId,
        operation: ASSIGN_PLAN_OPERATION,
        idempotencyKey,
        requestFingerprint: fingerprint,
        responseStatus: 200,
        responseBody,
        expiresAt: addDaysIso(7),
      });
      return ok(c, data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "GENERATION_FAILED";
      if (message === "PLAN_VERSION_NOT_FOUND") {
        return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
      }
      // Log the class and driver code only: a Drizzle error message carries the SQL and its bound params.
      const cause = error instanceof Error ? (error as Error & { cause?: { code?: unknown } }).cause : undefined;
      console.error("plan assign failed", {
        errorType: error instanceof Error ? error.name : typeof error,
        code: typeof cause?.code === "string" ? cause.code : undefined,
      });
      return fail(c, 422, "GENERATION_FAILED", "Couldn't create this week's schedule · Retry");
    }
  },
);

planRoutes.get(
  "/:planId/versions/:versionId/diff",
  operation({
    tag: "Plans",
    summary: "Plan version diff",
    description: "Structural diff against the previous published version.",
    roles: ["trainer"],
    response: planVersionDiffResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const db = createDb(c.env.DB);
    const owned = await loadOwnedPlan(db, c.req.param("planId"), actor.userId);
    if (!owned) {
      return fail(c, 404, "PLAN_NOT_FOUND", "Plan not found.");
    }
    try {
      const diff = await computePlanVersionDiff(db, {
        planId: c.req.param("planId"),
        versionId: c.req.param("versionId"),
      });
      return ok(c, planVersionDiffResponseSchema.parse(diff));
    } catch {
      return fail(c, 404, "PLAN_VERSION_NOT_FOUND", "Plan version not found.");
    }
  },
);

