import {
  operation,
  dateWindowParameters,
  type OpenApiParameter,
} from "../openapi/document";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  buildKeysetPage,
  decodeKeysetCursor,
  keysetAfter,
  optionalPageLimit,
  type KeysetColumn,
} from "../lib/cursor";
import { Hono, type Context } from "hono";
import {
  assignPreferredCheckinFormRequestSchema,
  assignPreferredCheckinFormResponseSchema,
  checkinFormVersionSchema,
  checkinListResponseSchema,
  checkinReviewContextSchema,
  checkinSchema,
  createTrainerNoteRequestSchema,
  deleteTrainerNoteResponseSchema,
  patchTrainerNoteRequestSchema,
  localDateSchema,
  recordCheckinReviewRequestSchema,
  saveCheckinDraftRequestSchema,
  scheduleCheckinRequestSchema,
  scheduleCheckinResponseSchema,
  scheduleNextCheckinRequestSchema,
  submitCheckinRequestSchema,
  trainerCheckinInboxResponseSchema,
  trainerNoteListResponseSchema,
  trainerNoteSchema,
  type CheckinDraftAnswers,
  trainerCheckinInboxSegmentSchema,
  type TrainerCheckinInboxSegment,
} from "@fitbud/contracts";
import {
  GLOBAL_CHECKIN_FORM_V1_VERSION_ID,
  GLOBAL_CHECKIN_FORM_VERSION_ID,
  addDaysToLocalDate,
  canRecordCheckinReview,
  canSaveCheckinDraft,
  canSubmitCheckin,
  canTrainerReadCheckinFormTemplate,
  checkinWindowForLocalDate,
  deriveMealAssignmentStatus,
  deriveWorkoutAssignmentStatus,
  formatLocalDate,
  linkedMeasurementsForCheckin,
  invalidCheckinKeyedAnswers,
  missingRequiredCheckinAnswers,
  nextCheckinLocalDate,
  parseCheckinFormFields,
} from "@fitbud/core";
import { createDb } from "../db/client";
import {
  checkinFormTemplates,
  checkinFormVersions,
  checkinReviews,
  checkinSchedules,
  checkins,
  mediaAssets,
  coachingConfigurations,
  coachingRelationships,
  interventions,
  mealAssignments,
  mealCompliance,
  measurements,
  plans,
  planVersions,
  trainerNotes,
  traineeProfiles,
  users,
  workoutAssignments,
  workoutExecutions,
} from "../db/schema";
import {
  evaluateDueExceptions,
  loadExceptionEvaluationTimes,
  evaluateExceptionsAfterWrite,
  listActiveExceptionsForRelationship,
} from "../domain/exceptions";
import {
  mapActiveExceptionSummary,
  mapCheckin,
  mapCheckinFormVersion,
  mapMediaAsset,
  mapTrainerNote,
} from "../domain/mappers";
import { addDaysIso, createId, nowIso, sha256Hex } from "../lib/crypto";
import { fail, ok } from "../lib/envelope";
import { requireWritableRelationship } from "../lib/relationship-write-guard.js";
import {
  notifyTraineeNoteShared,
  setTrainerNoteVisibility,
} from "../domain/trainer-note-share.js";
import { pushTrainerInboxEvent, storeInboxNotification } from "../domain/inbox-notify.js";
import { resolvePushProviderMode } from "../lib/push-provider.js";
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
import type { ActorContext, Env, Variables } from "../types";

type AppContext = Context<{ Bindings: Env; Variables: Variables }>;
type Db = ReturnType<typeof createDb>;

async function blockIfRelationshipEnded(
  c: AppContext,
  db: Db,
  relationshipId: string,
): Promise<Response | null> {
  const writable = await requireWritableRelationship(c, db, relationshipId);
  return writable.ok ? null : writable.response;
}

const SCHEDULE_OPERATION = "checkin.schedule";
const SCHEDULE_NEXT_OPERATION = "checkin.schedule_next";
const ENSURE_DUE_OPERATION = "checkin.ensure_due";
const SUBMIT_OPERATION = "checkin.submit";
const REVIEW_OPERATION = "checkin.review";
const NOTE_OPERATION = "checkin.note.create";
const NOTE_PATCH_OPERATION = "checkin.note.patch";

export const checkinRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

// Z14-1 / D-W14-8: a successful write re-evaluates its relationship's
// exceptions after the response, so Needs you can read stored rows.
checkinRoutes.use("*", evaluateExceptionsAfterWrite);

async function loadAccessibleRelationship(
  db: Db,
  relationshipId: string,
  actor: ActorContext,
) {
  const rows = await db
    .select()
    .from(coachingRelationships)
    .where(eq(coachingRelationships.id, relationshipId))
    .limit(1);
  const row = rows[0];
  if (!row || !canAccessRelationship(actor, row)) return null;
  return row;
}

// ---------------------------------------------------------------------------
// Z14-20 (D-W14-26): optional cursor pages for the check-in inbox and a
// client's coach notes. Without `limit`/`cursor` (and, for the inbox, without
// `segment`) the handlers keep their original code path and answer exactly as
// before; these helpers only run for paged reads.
// ---------------------------------------------------------------------------

function optionalPageParameters(): OpenApiParameter[] {
  return [
    {
      name: "limit",
      in: "query",
      required: false,
      description:
        "Page size, 1–50. Omit `limit` and `cursor` to get every row (`nextCursor: null`). A non-numeric value falls back to 30; a number is clamped to 1–50 (0 reads 1, 500 reads 50).",
      schema: { type: "integer", minimum: 1, maximum: 50 },
    },
    {
      name: "cursor",
      in: "query",
      required: false,
      description:
        "Opaque cursor from a previous nextCursor (pages 30 at a time when `limit` is omitted).",
      schema: { type: "string" },
    },
  ];
}

/** Sort order per inbox read: the trainer app's order for each segment. */
function inboxOrder(segment: TrainerCheckinInboxSegment | null): KeysetColumn[] {
  switch (segment) {
    case "to_review":
      // Oldest submission first (TM-05a); `submittedAt ?? localDate` as in the app.
      return [
        {
          column: sql`coalesce(${checkins.submittedAt}, ${checkins.localDate})`,
          direction: "asc",
        },
      ];
    case "overdue":
      // Oldest due date first (TM-05b).
      return [{ column: checkins.localDate, direction: "asc" }];
    case "upcoming":
      // Soonest first.
      return [{ column: checkins.localDate, direction: "asc" }];
    case "reviewed":
      // Newest review first (TM-05e).
      return [{ column: checkinReviews.createdAt, direction: "desc" }];
    default:
      // The unpaged inbox order: local date, then created, newest first.
      return [
        { column: checkins.localDate, direction: "desc" },
        { column: checkins.createdAt, direction: "desc" },
      ];
  }
}

/**
 * The status rule of `deriveCheckinStatus` (packages/core) as SQL, for the
 * same `now`: reviewed > submitted > overdue (window ended) > due (window
 * open). Text comparison matches the string comparison in core.
 */
function inboxStatusFilter(
  segment: TrainerCheckinInboxSegment | null,
  now: string,
): SQL {
  const notSubmitted = ne(checkins.recordStatus, "submitted");
  switch (segment) {
    case "to_review":
      return and(isNull(checkinReviews.id), eq(checkins.recordStatus, "submitted"))!;
    case "overdue":
      return and(isNull(checkinReviews.id), notSubmitted, lt(checkins.windowEndsAt, now))!;
    case "upcoming":
      return and(isNull(checkinReviews.id), notSubmitted, gt(checkins.windowStartsAt, now))!;
    case "reviewed":
      return isNotNull(checkinReviews.id);
    default:
      // Unsegmented inbox: due, overdue or submitted (never scheduled or reviewed).
      return and(
        isNull(checkinReviews.id),
        or(
          eq(checkins.recordStatus, "submitted"),
          lte(checkins.windowStartsAt, now),
        ),
      )!;
  }
}

function inboxSortValues(
  segment: TrainerCheckinInboxSegment | null,
  row: {
    checkin: typeof checkins.$inferSelect;
    review: typeof checkinReviews.$inferSelect | null;
  },
): string[] {
  switch (segment) {
    case "to_review":
      return [row.checkin.submittedAt ?? row.checkin.localDate];
    case "overdue":
    case "upcoming":
      return [row.checkin.localDate];
    case "reviewed":
      return [row.review?.createdAt ?? ""];
    default:
      return [row.checkin.localDate, row.checkin.createdAt];
  }
}

async function listTrainerCheckinInboxPage(
  c: AppContext,
  db: Db,
  trainerUserId: string,
  input: {
    segment: TrainerCheckinInboxSegment | null;
    /** Null: the whole segment in one answer (segment given, no page size). */
    limit: number | null;
    cursorParam: string | undefined;
  },
): Promise<Response> {
  const order = inboxOrder(input.segment);
  let cursor: { values: string[]; id: string } | null = null;
  if (input.cursorParam) {
    cursor = decodeKeysetCursor(input.cursorParam, order.length);
    if (!cursor) {
      return fail(c, 400, "INVALID_CURSOR", "Cursor is not valid.");
    }
  }
  const now = nowIso();
  const conditions: SQL[] = [
    eq(coachingRelationships.trainerUserId, trainerUserId),
    // Ended clients stay out of the inbox, as on the unpaged read.
    ne(coachingRelationships.status, "ended"),
    inboxStatusFilter(input.segment, now),
  ];
  if (cursor) conditions.push(keysetAfter(order, checkins.id, cursor));
  const idDirection = order[order.length - 1]!.direction;
  const query = db
    .select({
      checkin: checkins,
      review: checkinReviews,
      relationship: coachingRelationships,
      traineeTimezone: users.timezone,
      traineeDisplayName: traineeProfiles.displayName,
    })
    .from(checkins)
    .innerJoin(
      coachingRelationships,
      eq(coachingRelationships.id, checkins.coachingRelationshipId),
    )
    .leftJoin(checkinReviews, eq(checkinReviews.checkinId, checkins.id))
    .leftJoin(users, eq(users.id, coachingRelationships.traineeUserId))
    .leftJoin(
      traineeProfiles,
      eq(traineeProfiles.userId, coachingRelationships.traineeUserId),
    )
    .where(and(...conditions))
    .orderBy(
      ...order.map((col) =>
        col.direction === "asc" ? asc(col.column as never) : desc(col.column as never),
      ),
      idDirection === "asc" ? asc(checkins.id) : desc(checkins.id),
    );
  const rows = input.limit === null ? await query : await query.limit(input.limit + 1);
  const page =
    input.limit === null
      ? { rows, nextCursor: null }
      : buildKeysetPage(rows, input.limit, (row) => ({
          values: inboxSortValues(input.segment, row),
          id: row.checkin.id,
        }));

  const items = page.rows.map((row) => ({
    checkin: mapCheckin(row.checkin, row.review ?? null, now),
    coachingRelationshipId: row.relationship.id,
    traineeUserId: row.relationship.traineeUserId,
    traineeDisplayName: row.traineeDisplayName ?? "Client",
    traineeTimezone: row.traineeTimezone ?? "UTC",
  }));
  return ok(
    c,
    trainerCheckinInboxResponseSchema.parse({ items, nextCursor: page.nextCursor }),
  );
}

async function listTrainerNotesPage(
  c: AppContext,
  db: Db,
  actor: ActorContext,
  relationshipId: string,
  limit: number,
  cursorParam: string | undefined,
): Promise<Response> {
  let cursor: { values: string[]; id: string } | null = null;
  if (cursorParam) {
    cursor = decodeKeysetCursor(cursorParam, 1);
    if (!cursor) {
      return fail(c, 400, "INVALID_CURSOR", "Cursor is not valid.");
    }
  }
  const order: KeysetColumn[] = [{ column: trainerNotes.createdAt, direction: "desc" }];
  const scope = eq(trainerNotes.coachingRelationshipId, relationshipId);
  // One round trip, as the unpaged read; notes are returned only after the
  // ownership check.
  const [relationshipRows, rows] = await db.batch([
    db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1),
    db
      .select()
      .from(trainerNotes)
      .where(cursor ? and(scope, keysetAfter(order, trainerNotes.id, cursor)) : scope)
      .orderBy(desc(trainerNotes.createdAt), desc(trainerNotes.id))
      .limit(limit + 1),
  ]);
  const relationship = relationshipRows[0];
  if (
    !relationship ||
    !canAccessRelationship(actor, relationship) ||
    relationship.trainerUserId !== actor.userId
  ) {
    return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
  }
  const page = buildKeysetPage(rows, limit, (row) => ({
    values: [row.createdAt],
    id: row.id,
  }));
  return ok(
    c,
    trainerNoteListResponseSchema.parse({
      items: page.rows.map(mapTrainerNote),
      nextCursor: page.nextCursor,
    }),
  );
}

async function loadActiveCheckinSchedule(db: Db, relationshipId: string) {
  const rows = await db
    .select({
      configuration: coachingConfigurations,
      schedule: checkinSchedules,
    })
    .from(coachingConfigurations)
    .innerJoin(
      checkinSchedules,
      eq(checkinSchedules.coachingConfigurationId, coachingConfigurations.id),
    )
    .where(
      and(
        eq(coachingConfigurations.coachingRelationshipId, relationshipId),
        eq(coachingConfigurations.status, "active"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function loadTraineeTimezone(db: Db, traineeUserId: string) {
  const rows = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, traineeUserId))
    .limit(1);
  return rows[0]?.timezone ?? "UTC";
}

async function loadCheckinWithReview(db: Db, checkinId: string) {
  const checkinRows = await db
    .select()
    .from(checkins)
    .where(eq(checkins.id, checkinId))
    .limit(1);
  const checkin = checkinRows[0];
  if (!checkin) return null;

  const reviewRows = await db
    .select()
    .from(checkinReviews)
    .where(eq(checkinReviews.checkinId, checkin.id))
    .limit(1);

  return {
    checkin,
    review: reviewRows[0] ?? null,
  };
}

function requireIdempotencyKey(c: {
  req: { header: (name: string) => string | undefined };
}): string | null {
  const key = c.req.header("Idempotency-Key")?.trim();
  return key && key.length > 0 ? key : null;
}

function serializeAnswers(
  answers: CheckinDraftAnswers | null | undefined,
): string | null {
  if (!answers) return null;
  return JSON.stringify(answers);
}

/**
 * The form version a successor check-in continues from a previous check-in
 * when the schedule has no preference. A previous check-in on global v1 moves
 * to the current global default (v2); a trainer-owned version keeps
 * continuing. The previous check-in itself is never repinned (Z6-2).
 */
function carryForwardFormVersionId(
  previousVersionId: string | null | undefined,
): string | null {
  if (!previousVersionId) return null;
  return previousVersionId === GLOBAL_CHECKIN_FORM_V1_VERSION_ID
    ? GLOBAL_CHECKIN_FORM_VERSION_ID
    : previousVersionId;
}

async function resolveCheckinFormPin(
  db: Db,
  input: {
    trainerUserId: string | null;
    requestedVersionId?: string;
    fallbackVersionId?: string | null;
  },
): Promise<
  | { ok: true; id: string; version: number }
  | { ok: false; status: 404 | 500; code: string; message: string }
> {
  const versionId =
    input.requestedVersionId ??
    input.fallbackVersionId ??
    GLOBAL_CHECKIN_FORM_VERSION_ID;
  const rows = await db
    .select()
    .from(checkinFormVersions)
    .where(eq(checkinFormVersions.id, versionId))
    .limit(1);
  const version = rows[0];
  if (!version) {
    return {
      ok: false,
      status: input.requestedVersionId ? 404 : 500,
      code: input.requestedVersionId
        ? "CHECKIN_FORM_NOT_FOUND"
        : "CHECKIN_FORM_MISSING",
      message: input.requestedVersionId
        ? "Check-in form version not found."
        : "Check-in form version is missing.",
    };
  }
  if (input.requestedVersionId) {
    if (!input.trainerUserId) {
      return {
        ok: false,
        status: 404,
        code: "CHECKIN_FORM_NOT_FOUND",
        message: "Check-in form version not found.",
      };
    }
    const templates = await db
      .select()
      .from(checkinFormTemplates)
      .where(eq(checkinFormTemplates.id, version.templateId))
      .limit(1);
    const template = templates[0];
    if (
      !template ||
      !canTrainerReadCheckinFormTemplate(template, input.trainerUserId)
    ) {
      return {
        ok: false,
        status: 404,
        code: "CHECKIN_FORM_NOT_FOUND",
        message: "Check-in form version not found.",
      };
    }
  }
  return { ok: true, id: version.id, version: version.version };
}

async function loadPinnedCheckinForm(db: Db, versionId: string) {
  const rows = await db
    .select()
    .from(checkinFormVersions)
    .where(eq(checkinFormVersions.id, versionId))
    .limit(1);
  const version = rows[0];
  if (!version) return null;
  const parsed = parseCheckinFormFields(
    (JSON.parse(version.schemaJson) as { fields?: unknown }).fields,
  );
  if (!parsed.ok) return null;
  return { version, fields: parsed.fields };
}

function isUniqueConstraintError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE/i.test(message);
}

async function createCheckinForLocalDate(
  db: Db,
  input: {
    relationshipId: string;
    scheduleId: string;
    localDate: string;
    timeZone: string;
    dueWindowHours: number;
    formVersionId: string;
    definitionVersion: number;
  },
): Promise<{
  row: typeof checkins.$inferSelect;
  created: boolean;
}> {
  const existing = await db
    .select()
    .from(checkins)
    .where(
      and(
        eq(checkins.coachingRelationshipId, input.relationshipId),
        eq(checkins.localDate, input.localDate),
      ),
    )
    .limit(1);
  if (existing[0]) {
    return { row: existing[0], created: false };
  }

  const window = checkinWindowForLocalDate({
    localDate: input.localDate,
    timeZone: input.timeZone,
    dueWindowHours: input.dueWindowHours,
  });
  const now = nowIso();
  const row = {
    id: createId(),
    coachingRelationshipId: input.relationshipId,
    checkinScheduleId: input.scheduleId,
    localDate: input.localDate,
    windowStartsAt: window.windowStartsAt,
    windowEndsAt: window.windowEndsAt,
    recordStatus: "draft" as const,
    recordVersion: 0,
    definitionVersion: input.definitionVersion,
    checkinFormVersionId: input.formVersionId,
    answersJson: null,
    submittedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.insert(checkins).values(row);
    return { row, created: true };
  } catch (err) {
    // Concurrent ensure-due / schedule can race on the relationship+date unique
    // index; re-read the winner instead of surfacing a 500.
    if (!isUniqueConstraintError(err)) throw err;
    const raced = await db
      .select()
      .from(checkins)
      .where(
        and(
          eq(checkins.coachingRelationshipId, input.relationshipId),
          eq(checkins.localDate, input.localDate),
        ),
      )
      .limit(1);
    if (raced[0]) return { row: raced[0], created: false };
    throw err;
  }
}

async function resolveScheduleLocalDate(
  db: Db,
  input: {
    relationshipId: string;
    cadence: "weekly" | "biweekly" | "monthly";
    explicitLocalDate?: string;
    fromCheckinId?: string;
    traineeTimeZone: string;
  },
): Promise<string> {
  if (input.explicitLocalDate) return input.explicitLocalDate;

  if (input.fromCheckinId) {
    const source = await db
      .select()
      .from(checkins)
      .where(eq(checkins.id, input.fromCheckinId))
      .limit(1);
    if (source[0]?.coachingRelationshipId === input.relationshipId) {
      return nextCheckinLocalDate({
        fromLocalDate: source[0].localDate,
        cadence: input.cadence,
      });
    }
  }

  const latest = await db
    .select()
    .from(checkins)
    .where(eq(checkins.coachingRelationshipId, input.relationshipId))
    .orderBy(desc(checkins.localDate), desc(checkins.createdAt))
    .limit(1);
  if (latest[0]) {
    return nextCheckinLocalDate({
      fromLocalDate: latest[0].localDate,
      cadence: input.cadence,
    });
  }

  return formatLocalDate(new Date(), input.traineeTimeZone);
}

checkinRoutes.post(
  "/relationships/:relationshipId/schedule",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for POST /checkins/relationships/:relationshipId/schedule.",
    description: "Checkins operation for POST /checkins/relationships/:relationshipId/schedule.",
    roles: ["trainer"],
    idempotency: true,
    body: scheduleCheckinRequestSchema,
    response: scheduleCheckinResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const parsed = scheduleCheckinRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid schedule request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: SCHEDULE_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const endedSchedule = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedSchedule) return endedSchedule;

    const config = await loadActiveCheckinSchedule(db, relationship.id);
    if (!config) {
      return fail(
        c,
        422,
        "NO_ACTIVE_CONFIGURATION",
        "An active coaching configuration is required to schedule check-ins.",
      );
    }

    const timezone = await loadTraineeTimezone(db, relationship.traineeUserId);
    const formPin = await resolveCheckinFormPin(db, {
      trainerUserId: actor.userId,
      requestedVersionId: parsed.data.checkinFormVersionId,
      fallbackVersionId: config.schedule.preferredCheckinFormVersionId ?? null,
    });
    if (!formPin.ok) {
      return fail(c, formPin.status, formPin.code, formPin.message);
    }
    const { row, created } = await createCheckinForLocalDate(db, {
      relationshipId: relationship.id,
      scheduleId: config.schedule.id,
      localDate: parsed.data.localDate,
      timeZone: timezone,
      dueWindowHours: config.schedule.dueWindowHours,
      formVersionId: formPin.id,
      definitionVersion: formPin.version,
    });

    const responseBody = {
      data: scheduleCheckinResponseSchema.parse({
        checkin: mapCheckin(row, null, nowIso()),
        created,
      }),
    };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: SCHEDULE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return c.json(responseBody, 200);
  },
);

checkinRoutes.post(
  "/relationships/:relationshipId/schedule-next",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for POST /checkins/relationships/:relationshipId/schedule-next.",
    description: "Checkins operation for POST /checkins/relationships/:relationshipId/schedule-next.",
    roles: ["trainer"],
    idempotency: true,
    body: scheduleNextCheckinRequestSchema,
    response: scheduleCheckinResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const parsed = scheduleNextCheckinRequestSchema.safeParse(
      await c.req.json().catch(() => ({})),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid schedule-next request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: SCHEDULE_NEXT_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const endedScheduleNext = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedScheduleNext) return endedScheduleNext;

    const config = await loadActiveCheckinSchedule(db, relationship.id);
    if (!config) {
      return fail(
        c,
        422,
        "NO_ACTIVE_CONFIGURATION",
        "An active coaching configuration is required to schedule check-ins.",
      );
    }

    const timezone = await loadTraineeTimezone(db, relationship.traineeUserId);
    const localDate = await resolveScheduleLocalDate(db, {
      relationshipId: relationship.id,
      cadence: config.schedule.cadence,
      explicitLocalDate: parsed.data.localDate,
      fromCheckinId: parsed.data.fromCheckinId,
      traineeTimeZone: timezone,
    });

    let fallbackVersionId: string | null =
      config.schedule.preferredCheckinFormVersionId ?? null;
    if (!fallbackVersionId && parsed.data.fromCheckinId) {
      const source = await db
        .select({ formVersionId: checkins.checkinFormVersionId })
        .from(checkins)
        .where(eq(checkins.id, parsed.data.fromCheckinId))
        .limit(1);
      if (source[0]) {
        fallbackVersionId = carryForwardFormVersionId(source[0].formVersionId);
      }
    }
    const formPin = await resolveCheckinFormPin(db, {
      trainerUserId: actor.userId,
      requestedVersionId: parsed.data.checkinFormVersionId,
      fallbackVersionId,
    });
    if (!formPin.ok) {
      return fail(c, formPin.status, formPin.code, formPin.message);
    }

    const { row, created } = await createCheckinForLocalDate(db, {
      relationshipId: relationship.id,
      scheduleId: config.schedule.id,
      localDate,
      timeZone: timezone,
      dueWindowHours: config.schedule.dueWindowHours,
      formVersionId: formPin.id,
      definitionVersion: formPin.version,
    });

    const responseBody = {
      data: scheduleCheckinResponseSchema.parse({
        checkin: mapCheckin(row, null, nowIso()),
        created,
      }),
    };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: SCHEDULE_NEXT_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return c.json(responseBody, 200);
  },
);

checkinRoutes.put(
  "/relationships/:relationshipId/preferred-form",
  operation({
    tag: "Checkins",
    summary:
      "Assign a preferred check-in form version for a client's next scheduled check-ins.",
    description:
      "Updates the preferred form on every open or active check-in schedule for the relationship.",
    roles: ["trainer"],
    body: assignPreferredCheckinFormRequestSchema,
    response: assignPreferredCheckinFormResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const parsed = assignPreferredCheckinFormRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Invalid preferred check-in form request.",
        { issues: parsed.error.issues },
      );
    }
    const db = createDb(c.env.DB);
    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const ended = await blockIfRelationshipEnded(c, db, relationship.id);
    if (ended) return ended;

    const formPin = await resolveCheckinFormPin(db, {
      trainerUserId: actor.userId,
      requestedVersionId: parsed.data.checkinFormVersionId,
    });
    if (!formPin.ok) {
      return fail(c, formPin.status, formPin.code, formPin.message);
    }

    const configs = await db
      .select()
      .from(coachingConfigurations)
      .where(eq(coachingConfigurations.coachingRelationshipId, relationship.id));
    const writable = configs.filter((row) =>
      ["draft", "active"].includes(row.status),
    );
    if (writable.length === 0) {
      return fail(
        c,
        422,
        "NO_ACTIVE_CONFIGURATION",
        "Save coaching configuration before assigning a check-in form.",
      );
    }

    const now = nowIso();
    for (const config of writable) {
      await db
        .update(checkinSchedules)
        .set({
          preferredCheckinFormVersionId: formPin.id,
          updatedAt: now,
        })
        .where(eq(checkinSchedules.coachingConfigurationId, config.id));
    }

    return ok(
      c,
      assignPreferredCheckinFormResponseSchema.parse({
        coachingRelationshipId: relationship.id,
        checkinFormVersionId: formPin.id,
      }),
    );
  },
);

checkinRoutes.post(
  "/relationships/:relationshipId/ensure-due",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for POST /checkins/relationships/:relationshipId/ensure-due.",
    description: "Checkins operation for POST /checkins/relationships/:relationshipId/ensure-due.",
    roles: ["trainer", "trainee"],
    idempotency: true,
    response: scheduleCheckinResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(
      JSON.stringify({ relationshipId: c.req.param("relationshipId") }),
    );
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: ENSURE_DUE_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const endedEnsureDue = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedEnsureDue) return endedEnsureDue;

    const config = await loadActiveCheckinSchedule(db, relationship.id);
    if (!config) {
      return fail(
        c,
        422,
        "NO_ACTIVE_CONFIGURATION",
        "An active coaching configuration is required to schedule check-ins.",
      );
    }

    const timezone = await loadTraineeTimezone(db, relationship.traineeUserId);
    const today = formatLocalDate(new Date(), timezone);

    const openDrafts = await db
      .select()
      .from(checkins)
      .where(
        and(
          eq(checkins.coachingRelationshipId, relationship.id),
          eq(checkins.recordStatus, "draft"),
        ),
      )
      .orderBy(asc(checkins.localDate));

    const latestSubmitted = await db
      .select()
      .from(checkins)
      .where(
        and(
          eq(checkins.coachingRelationshipId, relationship.id),
          eq(checkins.recordStatus, "submitted"),
        ),
      )
      .orderBy(desc(checkins.localDate))
      .limit(1);
    // Prefer any open draft after the latest submission. A strict cadence
    // floor (submitted + interval) skipped seeded mid-interval "-next" drafts
    // (e.g. Meera's Thu after a Fri submit), then the old branch returned the
    // submitted row when next > today instead of opening the next slot — which
    // left Today without a "Next check-in" and could 500 under load (F11 dark).
    const submittedLocalDate = latestSubmitted[0]?.localDate ?? null;
    const nextOpenDraft = openDrafts.find(
      (row) => !submittedLocalDate || row.localDate > submittedLocalDate,
    );

    let result: { row: typeof checkins.$inferSelect; created: boolean };
    if (nextOpenDraft) {
      result = { row: nextOpenDraft, created: false };
    } else {
      const latest = await db
        .select()
        .from(checkins)
        .where(eq(checkins.coachingRelationshipId, relationship.id))
        .orderBy(desc(checkins.localDate))
        .limit(1);

      let dueLocalDate = today;
      if (latest[0]) {
        dueLocalDate = nextCheckinLocalDate({
          fromLocalDate: latest[0].localDate,
          cadence: config.schedule.cadence,
        });
      }

      const formPin = await resolveCheckinFormPin(db, {
        trainerUserId:
          actor.selectedRole === "trainer" ? actor.userId : null,
        fallbackVersionId:
          config.schedule.preferredCheckinFormVersionId ??
          carryForwardFormVersionId(latest[0]?.checkinFormVersionId),
      });
      if (!formPin.ok) {
        return fail(c, formPin.status, formPin.code, formPin.message);
      }
      result = await createCheckinForLocalDate(db, {
        relationshipId: relationship.id,
        scheduleId: config.schedule.id,
        localDate: dueLocalDate,
        timeZone: timezone,
        dueWindowHours: config.schedule.dueWindowHours,
        formVersionId: formPin.id,
        definitionVersion: formPin.version,
      });
    }

    const reviewRows = await db
      .select()
      .from(checkinReviews)
      .where(eq(checkinReviews.checkinId, result.row.id))
      .limit(1);

    const mapped = scheduleCheckinResponseSchema.safeParse({
      checkin: mapCheckin(result.row, reviewRows[0] ?? null, nowIso()),
      created: result.created,
    });
    if (!mapped.success) {
      return fail(
        c,
        500,
        "CHECKIN_RESPONSE_INVALID",
        "Could not build the check-in response.",
      );
    }
    const responseBody = { data: mapped.data };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: ENSURE_DUE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return c.json(responseBody, 200);
  },
);

checkinRoutes.get(
  "/relationships/:relationshipId",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for GET /checkins/relationships/:relationshipId.",
    description: "Checkins operation for GET /checkins/relationships/:relationshipId.",
    roles: ["trainer", "trainee"],
    parameters: [
      ...dateWindowParameters(),
    ],
    response: checkinListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const fromDate = c.req.query("fromDate");
    const toDate = c.req.query("toDate");
    if (fromDate) {
      const parsed = localDateSchema.safeParse(fromDate);
      if (!parsed.success) {
        return fail(c, 400, "INVALID_REQUEST", "Invalid fromDate.");
      }
    }
    if (toDate) {
      const parsed = localDateSchema.safeParse(toDate);
      if (!parsed.success) {
        return fail(c, 400, "INVALID_REQUEST", "Invalid toDate.");
      }
    }

    const db = createDb(c.env.DB);
    const relationshipId = c.req.param("relationshipId");
    const conditions = [eq(checkins.coachingRelationshipId, relationshipId)];
    if (fromDate) conditions.push(gte(checkins.localDate, fromDate));
    if (toDate) conditions.push(lte(checkins.localDate, toDate));
    const scope = and(...conditions);

    // One round trip (Z14-1): the relationship, the check-ins and their
    // reviews (one per check-in, unique on checkin_id), paired in memory so
    // the batch never maps two columns of the same name. Nothing is returned
    // before the ownership check below.
    const [relationshipRows, checkinRows, reviewRows] = await db.batch([
      db
        .select()
        .from(coachingRelationships)
        .where(eq(coachingRelationships.id, relationshipId))
        .limit(1),
      db
        .select()
        .from(checkins)
        .where(scope)
        .orderBy(desc(checkins.localDate), desc(checkins.createdAt)),
      db
        .select()
        .from(checkinReviews)
        .where(
          inArray(
            checkinReviews.checkinId,
            db.select({ id: checkins.id }).from(checkins).where(scope),
          ),
        ),
    ]);
    const relationship = relationshipRows[0];
    if (!relationship || !canAccessRelationship(actor, relationship)) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const reviewByCheckin = new Map(reviewRows.map((review) => [review.checkinId, review]));

    const now = nowIso();
    return ok(
      c,
      checkinListResponseSchema.parse({
        items: checkinRows.map((checkin) =>
          mapCheckin(checkin, reviewByCheckin.get(checkin.id) ?? null, now),
        ),
        nextCursor: null,
      }),
    );
  },
);

checkinRoutes.get(
  "/relationships/:relationshipId/notes",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for GET /checkins/relationships/:relationshipId/notes.",
    description:
      "A client's coach notes, newest first. Without `limit` or `cursor` every note is returned with `nextCursor: null`; with them, one page (Z14-20).",
    roles: ["trainer"],
    parameters: optionalPageParameters(),
    response: trainerNoteListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const db = createDb(c.env.DB);
    const relationshipId = c.req.param("relationshipId");
    const cursorParam = c.req.query("cursor");
    const limit = optionalPageLimit(c.req.query("limit"), cursorParam);
    if (limit !== null) {
      return listTrainerNotesPage(c, db, actor, relationshipId, limit, cursorParam);
    }
    // One round trip (Z14-1); notes are returned only after the ownership check.
    const [relationshipRows, rows] = await db.batch([
      db
        .select()
        .from(coachingRelationships)
        .where(eq(coachingRelationships.id, relationshipId))
        .limit(1),
      db
        .select()
        .from(trainerNotes)
        .where(eq(trainerNotes.coachingRelationshipId, relationshipId))
        .orderBy(desc(trainerNotes.createdAt)),
    ]);
    const relationship = relationshipRows[0];
    if (
      !relationship ||
      !canAccessRelationship(actor, relationship) ||
      relationship.trainerUserId !== actor.userId
    ) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }

    return ok(
      c,
      trainerNoteListResponseSchema.parse({
        items: rows.map(mapTrainerNote),
        nextCursor: null,
      }),
    );
  },
);

checkinRoutes.post(
  "/relationships/:relationshipId/notes",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for POST /checkins/relationships/:relationshipId/notes.",
    description: "Checkins operation for POST /checkins/relationships/:relationshipId/notes.",
    roles: ["trainer"],
    idempotency: true,
    body: createTrainerNoteRequestSchema,
    response: trainerNoteSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const parsed = createTrainerNoteRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid note request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: NOTE_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const endedNote = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedNote) return endedNote;

    if (parsed.data.checkinId) {
      const linked = await loadCheckinWithReview(db, parsed.data.checkinId);
      if (
        !linked ||
        linked.checkin.coachingRelationshipId !== relationship.id
      ) {
        return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
      }
    }

    const now = nowIso();
    const visibility = parsed.data.visibility ?? "private";
    const row = {
      id: createId(),
      coachingRelationshipId: relationship.id,
      trainerUserId: actor.userId,
      checkinId: parsed.data.checkinId ?? null,
      body: parsed.data.body,
      visibility,
      subjectType: parsed.data.subjectType ?? null,
      subjectId: parsed.data.subjectId ?? null,
      sharedAt: visibility === "client" ? now : null,
      unsharedAt: null,
      seenAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(trainerNotes).values(row);

    if (visibility === "client") {
      await notifyTraineeNoteShared(db, {
        noteId: row.id,
        relationshipId: relationship.id,
        traineeUserId: relationship.traineeUserId,
      });
    }

    await db.insert(interventions).values({
      id: createId(),
      coachingRelationshipId: relationship.id,
      trainerUserId: actor.userId,
      kind: "note",
      exceptionId: null,
      checkinId: row.checkinId,
      resultingPlanVersionId: null,
      summary: "Trainer note recorded",
      createdAt: now,
      updatedAt: now,
    });

    const responseBody = {
      data: trainerNoteSchema.parse(mapTrainerNote(row)),
    };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: NOTE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return c.json(responseBody, 200);
  },
);

checkinRoutes.patch(
  "/relationships/:relationshipId/notes/:noteId",
  operation({
    tag: "Checkins",
    summary: "Share or unshare a trainer note with the client",
    description:
      "Updates note visibility. Sharing sends a trainer_note_shared notification (not for check-in review notes).",
    roles: ["trainer"],
    idempotency: true,
    body: patchTrainerNoteRequestSchema,
    response: trainerNoteSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const parsed = patchTrainerNoteRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid note patch request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(JSON.stringify(parsed.data));
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: NOTE_PATCH_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const endedPatch = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedPatch) return endedPatch;

    const noteId = c.req.param("noteId");
    const noteRows = await db
      .select()
      .from(trainerNotes)
      .where(
        and(
          eq(trainerNotes.id, noteId),
          eq(trainerNotes.coachingRelationshipId, relationship.id),
        ),
      )
      .limit(1);
    const existingNote = noteRows[0];
    if (!existingNote) {
      return fail(c, 404, "NOTE_NOT_FOUND", "Note not found.");
    }

    if (existingNote.trainerUserId !== actor.userId) {
      return fail(c, 404, "NOTE_NOT_FOUND", "Note not found.");
    }

    if (parsed.data.body !== undefined && parsed.data.body !== existingNote.body) {
      await db
        .update(trainerNotes)
        .set({ body: parsed.data.body, updatedAt: nowIso() })
        .where(eq(trainerNotes.id, noteId));
    }

    let updated: typeof trainerNotes.$inferSelect | null | undefined =
      existingNote;
    if (parsed.data.visibility !== undefined) {
      updated = await setTrainerNoteVisibility(db, {
        noteId,
        relationshipId: relationship.id,
        trainerUserId: actor.userId,
        visibility: parsed.data.visibility,
        skipPush: Boolean(existingNote.checkinId),
      });
    } else if (parsed.data.body !== undefined) {
      const refreshed = await db
        .select()
        .from(trainerNotes)
        .where(eq(trainerNotes.id, noteId))
        .limit(1);
      updated = refreshed[0];
    }
    if (!updated) {
      return fail(c, 404, "NOTE_NOT_FOUND", "Note not found.");
    }

    const responseBody = {
      data: trainerNoteSchema.parse(mapTrainerNote(updated)),
    };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: NOTE_PATCH_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    return c.json(responseBody, 200);
  },
);

checkinRoutes.delete(
  "/relationships/:relationshipId/notes/:noteId",
  operation({
    tag: "Checkins",
    summary: "Delete a trainer note",
    description:
      "Permanently deletes a trainer note owned by the caller. Blocked when coaching has ended.",
    roles: ["trainer"],
    response: deleteTrainerNoteResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const db = createDb(c.env.DB);
    const relationship = await loadAccessibleRelationship(
      db,
      c.req.param("relationshipId"),
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Relationship not found.");
    }
    const ended = await blockIfRelationshipEnded(c, db, relationship.id);
    if (ended) return ended;

    const noteId = c.req.param("noteId");
    const rows = await db
      .select()
      .from(trainerNotes)
      .where(
        and(
          eq(trainerNotes.id, noteId),
          eq(trainerNotes.coachingRelationshipId, relationship.id),
          eq(trainerNotes.trainerUserId, actor.userId),
        ),
      )
      .limit(1);
    if (!rows[0]) {
      return fail(c, 404, "NOTE_NOT_FOUND", "Note not found.");
    }

    await db.delete(trainerNotes).where(eq(trainerNotes.id, noteId));
    return ok(
      c,
      deleteTrainerNoteResponseSchema.parse({ id: noteId, deleted: true }),
    );
  },
);

checkinRoutes.get(
  "/inbox",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for GET /checkins/inbox.",
    description:
      "The trainer's due, overdue and submitted check-ins. Without `limit`, `cursor` or `segment` every row is returned with `nextCursor: null`. With `segment` (to_review, overdue, upcoming, reviewed) or a page size, rows come one page at a time (Z14-20).",
    roles: ["trainer"],
    parameters: [
      {
        name: "segment",
        in: "query",
        required: false,
        description:
          "One trainer Check-ins segment: to_review (submitted, oldest first), overdue (oldest due date first), upcoming (scheduled, window not open yet, soonest first) or reviewed (newest review first). Omit for the whole inbox.",
        schema: { type: "string", enum: ["to_review", "overdue", "upcoming", "reviewed"] },
      },
      ...optionalPageParameters(),
    ],
    response: trainerCheckinInboxResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const db = createDb(c.env.DB);
    const segmentParam = c.req.query("segment");
    const cursorParam = c.req.query("cursor");
    const pageLimit = optionalPageLimit(c.req.query("limit"), cursorParam);
    if (segmentParam !== undefined || pageLimit !== null) {
      const segment =
        segmentParam === undefined
          ? null
          : trainerCheckinInboxSegmentSchema.safeParse(segmentParam);
      if (segment && !segment.success) {
        return fail(c, 400, "INVALID_REQUEST", "Invalid check-in segment.");
      }
      return listTrainerCheckinInboxPage(c, db, actor.userId, {
        segment: segment ? segment.data : null,
        // A segment without `limit`/`cursor` returns that whole segment.
        limit: pageLimit,
        cursorParam,
      });
    }
    const rows = await db
      .select({
        checkin: checkins,
        review: checkinReviews,
        relationship: coachingRelationships,
        traineeTimezone: users.timezone,
        traineeDisplayName: traineeProfiles.displayName,
      })
      .from(checkins)
      .innerJoin(
        coachingRelationships,
        eq(coachingRelationships.id, checkins.coachingRelationshipId),
      )
      .leftJoin(checkinReviews, eq(checkinReviews.checkinId, checkins.id))
      .leftJoin(users, eq(users.id, coachingRelationships.traineeUserId))
      .leftJoin(
        traineeProfiles,
        eq(traineeProfiles.userId, coachingRelationships.traineeUserId),
      )
      .where(eq(coachingRelationships.trainerUserId, actor.userId))
      .orderBy(desc(checkins.localDate), desc(checkins.createdAt));

    const now = nowIso();
    const items = rows
      .filter((row) => row.relationship.status !== "ended")
      .map((row) => ({
        checkin: mapCheckin(row.checkin, row.review ?? null, now),
        coachingRelationshipId: row.relationship.id,
        traineeUserId: row.relationship.traineeUserId,
        traineeDisplayName: row.traineeDisplayName ?? "Client",
        traineeTimezone: row.traineeTimezone ?? "UTC",
      }))
      .filter((item) =>
        ["due", "overdue", "submitted"].includes(item.checkin.status),
      );

    return ok(
      c,
      trainerCheckinInboxResponseSchema.parse({
        items,
        nextCursor: null,
      }),
    );
  },
);

checkinRoutes.get(
  "/:checkinId",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for GET /checkins/:checkinId.",
    description: "Checkins operation for GET /checkins/:checkinId.",
    roles: ["trainer", "trainee"],
    response: checkinSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const db = createDb(c.env.DB);
    const loaded = await loadCheckinWithReview(db, c.req.param("checkinId"));
    if (!loaded) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    const relationship = await loadAccessibleRelationship(
      db,
      loaded.checkin.coachingRelationshipId,
      actor,
    );
    if (!relationship) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    return ok(
      c,
      checkinSchema.parse(mapCheckin(loaded.checkin, loaded.review, nowIso())),
    );
  },
);

checkinRoutes.get(
  "/:checkinId/review-context",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for GET /checkins/:checkinId/review-context.",
    description: "Checkins operation for GET /checkins/:checkinId/review-context.",
    roles: ["trainer"],
    response: checkinReviewContextSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const db = createDb(c.env.DB);
    const loaded = await loadCheckinWithReview(db, c.req.param("checkinId"));
    if (!loaded) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    const relationship = await loadAccessibleRelationship(
      db,
      loaded.checkin.coachingRelationshipId,
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    const pinned = await loadPinnedCheckinForm(
      db,
      loaded.checkin.checkinFormVersionId,
    );
    if (!pinned) {
      return fail(
        c,
        500,
        "CHECKIN_FORM_MISSING",
        "Pinned check-in form version is missing.",
      );
    }

    const now = nowIso();
    const mappedCheckin = mapCheckin(loaded.checkin, loaded.review, now);
    const fromDate = addDaysToLocalDate(loaded.checkin.localDate, -14);
    const toDate = loaded.checkin.localDate;

    const workoutRows = await db
      .select({
        assignment: workoutAssignments,
        execution: workoutExecutions,
      })
      .from(workoutAssignments)
      .leftJoin(
        workoutExecutions,
        eq(workoutExecutions.assignmentId, workoutAssignments.id),
      )
      .where(
        and(
          eq(workoutAssignments.coachingRelationshipId, relationship.id),
          eq(workoutAssignments.scheduleStatus, "scheduled"),
          gte(workoutAssignments.localDate, fromDate),
          lte(workoutAssignments.localDate, toDate),
        ),
      );

    const recentWorkoutAdherence = {
      completed: 0,
      missed: 0,
      modified: 0,
      skipped: 0,
      pending: 0,
    };
    for (const row of workoutRows) {
      const status = deriveWorkoutAssignmentStatus({
        nowIso: now,
        windowEndsAt: row.assignment.windowEndsAt,
        executionStatus: row.execution?.status ?? null,
      });
      if (status === "completed") recentWorkoutAdherence.completed += 1;
      else if (status === "missed") recentWorkoutAdherence.missed += 1;
      else if (status === "modified") recentWorkoutAdherence.modified += 1;
      else if (status === "skipped") recentWorkoutAdherence.skipped += 1;
      else recentWorkoutAdherence.pending += 1;
    }

    const mealRows = await db
      .select({
        assignment: mealAssignments,
        compliance: mealCompliance,
      })
      .from(mealAssignments)
      .leftJoin(
        mealCompliance,
        eq(mealCompliance.assignmentId, mealAssignments.id),
      )
      .where(
        and(
          eq(mealAssignments.coachingRelationshipId, relationship.id),
          eq(mealAssignments.scheduleStatus, "scheduled"),
          gte(mealAssignments.localDate, fromDate),
          lte(mealAssignments.localDate, toDate),
        ),
      );

    const recentMealCompliance = {
      confirmed: 0,
      modified: 0,
      skipped: 0,
      overdue: 0,
      pending: 0,
    };
    for (const row of mealRows) {
      const status = deriveMealAssignmentStatus({
        nowIso: now,
        windowEndsAt: row.assignment.windowEndsAt,
        complianceOutcome: row.compliance?.outcome ?? null,
        loggedAt: row.compliance?.loggedAt ?? null,
      });
      if (status === "confirmed" || status === "logged_later") {
        recentMealCompliance.confirmed += 1;
      } else if (status === "modified") recentMealCompliance.modified += 1;
      else if (status === "skipped") recentMealCompliance.skipped += 1;
      else if (status === "overdue") recentMealCompliance.overdue += 1;
      else recentMealCompliance.pending += 1;
    }

    const notes = await db
      .select()
      .from(trainerNotes)
      .where(eq(trainerNotes.coachingRelationshipId, relationship.id))
      .orderBy(desc(trainerNotes.createdAt))
      .limit(20);

    const effectivePlan = await db
      .select({
        plan: plans,
        version: planVersions,
      })
      .from(plans)
      .innerJoin(planVersions, eq(planVersions.planId, plans.id))
      .where(
        and(
          eq(plans.coachingRelationshipId, relationship.id),
          eq(planVersions.status, "effective"),
        ),
      )
      .orderBy(desc(planVersions.effectiveFrom), desc(planVersions.versionNumber))
      .limit(1);

    const config = await loadActiveCheckinSchedule(db, relationship.id);

    // Rule 5 (EC1b): reading an ended client's check-in must not detect.
    // Z14-1 / D-W14-8: evaluated again only when the last evaluation is older
    // than 15 minutes; writes evaluate on their own.
    if (relationship.status !== "ended") {
      const evaluatedAt = await loadExceptionEvaluationTimes(db, [relationship.id]);
      await evaluateDueExceptions(
        db,
        [{ id: relationship.id, status: relationship.status, evaluatedAt: evaluatedAt.get(relationship.id) }],
        now,
      );
    }
    const activeExceptionRows = await listActiveExceptionsForRelationship(
      db,
      relationship.id,
    );

    const answers = mappedCheckin.answers;
    const measurementRows = await db
      .select()
      .from(measurements)
      .where(eq(measurements.coachingRelationshipId, relationship.id))
      .orderBy(desc(measurements.observedAt), desc(measurements.id))
      .limit(10);

    const measurementsForContext =
      measurementRows.length > 0
        ? measurementRows.map((row) => ({
            id: row.id,
            type: row.type,
            value: String(row.value),
            unit: row.unit,
            observedAt: row.observedAt,
            mediaAssetId: row.mediaAssetId,
          }))
        : answers?.bodyWeightKg != null
          ? [
              {
                type: "body_weight_kg",
                value: String(answers.bodyWeightKg),
                unit: "kg",
                observedAt: mappedCheckin.submittedAt ?? mappedCheckin.updatedAt,
              },
            ]
          : [];

    const photoRows = await db
      .select()
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.coachingRelationshipId, relationship.id),
          inArray(mediaAssets.mediaType, ["progress_photo", "checkin_photo"]),
        ),
      )
      .orderBy(desc(mediaAssets.createdAt), desc(mediaAssets.id))
      .limit(10);

    return ok(
      c,
      checkinReviewContextSchema.parse({
        checkin: mappedCheckin,
        pinnedForm: mapCheckinFormVersion(pinned.version),
        photos: photoRows.map((row) => {
          const media = mapMediaAsset(row);
          return {
            id: media.id,
            mediaType: media.mediaType,
            status: media.status,
            contentType: media.contentType,
            createdAt: media.createdAt,
            domainEntityType: media.domainEntityType,
            domainEntityId: media.domainEntityId,
          };
        }),
        recentWorkoutAdherence,
        recentMealCompliance,
        activeExceptions: activeExceptionRows.map(mapActiveExceptionSummary),
        measurements: measurementsForContext,
        previousNotes: notes.map(mapTrainerNote),
        currentPlan: effectivePlan[0]
          ? {
              planId: effectivePlan[0].plan.id,
              planVersionId: effectivePlan[0].version.id,
              title: effectivePlan[0].plan.title,
              versionNumber: effectivePlan[0].version.versionNumber,
              effectiveFrom: effectivePlan[0].version.effectiveFrom,
            }
          : null,
        currentConfiguration: config
          ? {
              id: config.configuration.id,
              goalShort: config.configuration.goalShort,
              goalDescription: config.configuration.goalDescription,
              checkinCadence: config.schedule.cadence,
              dueWindowHours: config.schedule.dueWindowHours,
            }
          : null,
      }),
    );
  },
);

checkinRoutes.get(
  "/:checkinId/form",
  operation({
    tag: "Checkins",
    summary: "Pinned check-in form fields for the trainee UI.",
    description:
      "Returns the immutable form version pinned on this check-in so the trainee app can render the questions.",
    roles: ["trainee", "trainer"],
    response: checkinFormVersionSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainee", "trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const db = createDb(c.env.DB);
    const loaded = await loadCheckinWithReview(db, c.req.param("checkinId"));
    if (!loaded) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }
    const relationship = await loadAccessibleRelationship(
      db,
      loaded.checkin.coachingRelationshipId,
      actor,
    );
    if (!relationship) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }
    const pinned = await loadPinnedCheckinForm(
      db,
      loaded.checkin.checkinFormVersionId,
    );
    if (!pinned) {
      return fail(
        c,
        500,
        "CHECKIN_FORM_MISSING",
        "Pinned check-in form version is missing.",
      );
    }
    return ok(c, mapCheckinFormVersion(pinned.version));
  },
);

checkinRoutes.put(
  "/:checkinId/draft",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for PUT /checkins/:checkinId/draft.",
    description: "Checkins operation for PUT /checkins/:checkinId/draft.",
    roles: ["trainee"],
    body: saveCheckinDraftRequestSchema,
    response: checkinSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const parsed = saveCheckinDraftRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid draft request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const loaded = await loadCheckinWithReview(db, c.req.param("checkinId"));
    if (!loaded) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    const relationship = await loadAccessibleRelationship(
      db,
      loaded.checkin.coachingRelationshipId,
      actor,
    );
    if (!relationship || relationship.traineeUserId !== actor.userId) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }
    const endedDraft = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedDraft) return endedDraft;

    if (!canSaveCheckinDraft({ recordStatus: loaded.checkin.recordStatus })) {
      return fail(
        c,
        409,
        "CHECKIN_ALREADY_SUBMITTED",
        "Submitted check-ins cannot be edited.",
      );
    }

    if (loaded.checkin.recordVersion !== parsed.data.expectedVersion) {
      return fail(
        c,
        409,
        "CHECKIN_VERSION_CONFLICT",
        "The check-in was changed after this version was loaded.",
      );
    }

    const now = nowIso();
    const nextVersion = loaded.checkin.recordVersion + 1;
    await db
      .update(checkins)
      .set({
        answersJson: serializeAnswers(parsed.data.answers),
        recordVersion: nextVersion,
        updatedAt: now,
      })
      .where(eq(checkins.id, loaded.checkin.id));

    const refreshed = await loadCheckinWithReview(db, loaded.checkin.id);
    return ok(
      c,
      checkinSchema.parse(
        mapCheckin(refreshed!.checkin, refreshed!.review, now),
      ),
    );
  },
);

checkinRoutes.post(
  "/:checkinId/submit",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for POST /checkins/:checkinId/submit.",
    description: "Checkins operation for POST /checkins/:checkinId/submit.",
    roles: ["trainee"],
    idempotency: true,
    body: submitCheckinRequestSchema,
    response: checkinSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const parsed = submitCheckinRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid submit request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(
      JSON.stringify({
        checkinId: c.req.param("checkinId"),
        ...parsed.data,
      }),
    );
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: SUBMIT_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const loaded = await loadCheckinWithReview(db, c.req.param("checkinId"));
    if (!loaded) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    const relationship = await loadAccessibleRelationship(
      db,
      loaded.checkin.coachingRelationshipId,
      actor,
    );
    if (!relationship || relationship.traineeUserId !== actor.userId) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }
    const endedSubmit = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedSubmit) return endedSubmit;

    const now = nowIso();
    if (
      !canSubmitCheckin({
        recordStatus: loaded.checkin.recordStatus,
        nowIso: now,
        windowStartsAt: loaded.checkin.windowStartsAt,
      })
    ) {
      return fail(
        c,
        422,
        "CHECKIN_NOT_SUBMITTABLE",
        "This check-in is not open for submission yet, or was already submitted.",
      );
    }

    if (loaded.checkin.recordVersion !== parsed.data.expectedVersion) {
      return fail(
        c,
        409,
        "CHECKIN_VERSION_CONFLICT",
        "The check-in was changed after this version was loaded.",
      );
    }

    const pinned = await loadPinnedCheckinForm(
      db,
      loaded.checkin.checkinFormVersionId,
    );
    if (!pinned) {
      return fail(
        c,
        500,
        "CHECKIN_FORM_MISSING",
        "Pinned check-in form version is missing.",
      );
    }

    const missing = missingRequiredCheckinAnswers(
      parsed.data.answers,
      pinned.fields,
    );
    if (missing.length > 0) {
      return fail(
        c,
        422,
        "CHECKIN_ANSWERS_INCOMPLETE",
        "Required check-in answers are missing.",
        { missing },
      );
    }

    const invalidKeys = invalidCheckinKeyedAnswers(
      pinned.fields,
      parsed.data.answers,
    );
    // D-W7-9: zero (or below) is not a legal measurement value. It is never
    // stored (linkedMeasurementsForCheckin), so review must not list it either.
    const nonPositiveFieldIds = [
      ...new Set(
        pinned.fields
          .filter((field) => {
            if (field.type !== "measurement") return false;
            const value = parsed.data.answers.fieldAnswers?.[field.id];
            return (
              typeof value === "number" && Number.isFinite(value) && value <= 0
            );
          })
          .map((field) => field.id),
      ),
    ];
    if (invalidKeys.length > 0 || nonPositiveFieldIds.length > 0) {
      return fail(
        c,
        422,
        "CHECKIN_ANSWER_INVALID",
        "A check-in answer is outside the allowed range.",
        { invalid: invalidKeys, invalidFieldIds: nonPositiveFieldIds },
      );
    }

    const nextVersion = loaded.checkin.recordVersion + 1;
    await db
      .update(checkins)
      .set({
        answersJson: serializeAnswers(parsed.data.answers),
        recordStatus: "submitted",
        recordVersion: nextVersion,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(checkins.id, loaded.checkin.id));

    const linked = linkedMeasurementsForCheckin({
      fields: pinned.fields,
      answers: parsed.data.answers,
    });
    for (const measurement of linked) {
      await db.insert(measurements).values({
        id: createId(),
        coachingRelationshipId: relationship.id,
        traineeUserId: actor.userId,
        type: measurement.type,
        value: measurement.value,
        unit: measurement.unit,
        observedAt: now,
        source: "checkin",
        checkinId: loaded.checkin.id,
        mediaAssetId: null,
        recordVersion: 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    const refreshed = await loadCheckinWithReview(db, loaded.checkin.id);
    const responseBody = {
      data: checkinSchema.parse(
        mapCheckin(refreshed!.checkin, refreshed!.review, now),
      ),
    };
    // Stored before the idempotency record so a crash in between cannot lose the event on retry:
    // the dedupe key makes a re-store a no-op and `inserted: false` suppresses a second push.
    // Trainer inbox event (D-W3-1). Recipient is the relationship's trainer, resolved server-side.
    const storedTrainerEvent = await storeInboxNotification(db, {
      recipientUserId: relationship.trainerUserId,
      relationshipId: relationship.id,
      notificationType: "trainer_checkin_submitted",
      domainEntityId: loaded.checkin.id,
      domainEntityType: "checkin",
      dedupeKey: `checkin-submitted:${loaded.checkin.id}`,
    });
    if (storedTrainerEvent.inserted) {
      await pushTrainerInboxEvent(db, storedTrainerEvent.notificationId, {
        pushProviderMode: resolvePushProviderMode(c.env.PUSH_PROVIDER_MODE),
        expoAccessToken: c.env.EXPO_ACCESS_TOKEN,
      });
    }
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: SUBMIT_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    queueRealtimeHint(c.env, {
      eventType: "checkin_submitted",
      entityType: "checkin",
      entityId: responseBody.data.id,
      coachingRelationshipId: relationship.id,
      serverVersion: responseBody.data.recordVersion,
    });
    return c.json(responseBody, 200);
  },
);

checkinRoutes.post(
  "/:checkinId/review",
  operation({
    tag: "Checkins",
    summary: "Checkins operation for POST /checkins/:checkinId/review.",
    description: "Checkins operation for POST /checkins/:checkinId/review.",
    roles: ["trainer"],
    idempotency: true,
    body: recordCheckinReviewRequestSchema,
    response: checkinSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const idempotencyKey = requireIdempotencyKey(c);
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required.",
      );
    }

    const parsed = recordCheckinReviewRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid review request.", {
        issues: parsed.error.issues,
      });
    }

    const db = createDb(c.env.DB);
    const fingerprint = await sha256Hex(
      JSON.stringify({
        checkinId: c.req.param("checkinId"),
        ...parsed.data,
      }),
    );
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: REVIEW_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request.",
        );
      }
      return c.json(
        JSON.parse(existing.responseBody),
        existing.responseStatus as 200,
      );
    }

    const loaded = await loadCheckinWithReview(db, c.req.param("checkinId"));
    if (!loaded) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }

    const relationship = await loadAccessibleRelationship(
      db,
      loaded.checkin.coachingRelationshipId,
      actor,
    );
    if (!relationship || relationship.trainerUserId !== actor.userId) {
      return fail(c, 404, "CHECKIN_NOT_FOUND", "Check-in not found.");
    }
    const endedReview = await blockIfRelationshipEnded(c, db, relationship.id);
    if (endedReview) return endedReview;

    if (
      !canRecordCheckinReview({
        recordStatus: loaded.checkin.recordStatus,
        hasReview: Boolean(loaded.review),
      })
    ) {
      return fail(
        c,
        422,
        "CHECKIN_NOT_REVIEWABLE",
        "Only submitted check-ins without a review can be reviewed.",
      );
    }

    const now = nowIso();
    const reviewRow = {
      id: createId(),
      checkinId: loaded.checkin.id,
      coachingRelationshipId: relationship.id,
      trainerUserId: actor.userId,
      outcome: parsed.data.outcome,
      notes: parsed.data.notes ?? null,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(checkinReviews).values(reviewRow);

    await db.insert(interventions).values({
      id: createId(),
      coachingRelationshipId: relationship.id,
      trainerUserId: actor.userId,
      kind: "note",
      exceptionId: null,
      checkinId: loaded.checkin.id,
      resultingPlanVersionId: null,
      summary: `Check-in review: ${parsed.data.outcome}`,
      createdAt: now,
      updatedAt: now,
    });

    // Inbox row so the trainee sees "Acknowledged" / coach reply on Notifications.
    await storeInboxNotification(db, {
      recipientUserId: relationship.traineeUserId,
      relationshipId: relationship.id,
      notificationType: "checkin_reviewed",
      domainEntityId: loaded.checkin.id,
      domainEntityType: "checkin",
      dedupeKey: `checkin_reviewed:${loaded.checkin.id}`,
    });

    const responseBody = {
      data: checkinSchema.parse(mapCheckin(loaded.checkin, reviewRow, now)),
    };
    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: REVIEW_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });
    queueRealtimeHint(c.env, {
      eventType: "checkin_reviewed",
      entityType: "checkin",
      entityId: responseBody.data.id,
      coachingRelationshipId: relationship.id,
      serverVersion: responseBody.data.recordVersion,
    });
    return c.json(responseBody, 200);
  },
);
