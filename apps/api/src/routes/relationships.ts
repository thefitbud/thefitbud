import {
  operation,
  cursorParameter,
  limitParameter,
} from "../openapi/document";
import { and, desc, eq, gt, inArray, lt, or } from "drizzle-orm";
import { Hono, type Context } from "hono";
import {
  coachingRelationshipSchema,
  endRelationshipRequestSchema,
  pauseRelationshipRequestSchema,
  reactivateRelationshipRequestSchema,
  relationshipListResponseSchema,
} from "@fitbud/contracts";
import { createDb } from "../db/client";
import {
  coachingConfigurations,
  coachingRelationships,
  onboardingFormResponses,
  onboardingReviews,
  trainerProfiles,
} from "../db/schema";
import {
  deriveOnboardingStatusForRelationships,
  statusesFromRows,
} from "../domain/client-status";
import { isArchivedAccount } from "../domain/account-deletion";
import { mapRelationship } from "../domain/mappers";
import {
  ALREADY_COACHED,
  cancelRelationshipReactivation,
  confirmRelationshipReactivation,
  endCoachingRelationship,
  expireRelationshipReactivations,
  hasAnotherActiveCoach,
  requestRelationshipReactivation,
} from "../domain/relationship-lifecycle";
import { storeInboxNotification } from "../domain/inbox-notify.js";
import { reactivationRequests } from "../db/schema";
import { nowIso } from "../lib/crypto";
import { buildPage, decodeCursor } from "../lib/cursor";
import { fail, ok } from "../lib/envelope";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth";
import type { ActorContext, Env, Variables } from "../types";

export const relationshipRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

function canAccessRelationship(
  actor: ActorContext,
  row: typeof coachingRelationships.$inferSelect,
): boolean {
  if (actor.selectedRole === "trainer" && row.trainerUserId === actor.userId) {
    return true;
  }
  if (actor.selectedRole === "trainee" && row.traineeUserId === actor.userId) {
    return true;
  }
  return false;
}

relationshipRoutes.get(
  "/",
  operation({
    tag: "Relationships",
    summary: "Relationships operation for GET /relationships.",
    description: "Relationships operation for GET /relationships.",
    roles: ["trainer", "trainee"],
    parameters: [
      limitParameter({ defaultValue: 20, maximum: 1 }),
      cursorParameter(),
    ],
    response: relationshipListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor?.selectedRole) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const limitRaw = Number(c.req.query("limit") ?? "20");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 50)
      : 20;
    const cursor = c.req.query("cursor");
    const decoded = cursor ? decodeCursor(cursor) : null;
    if (cursor && !decoded) {
      return fail(c, 400, "INVALID_CURSOR", "Cursor is invalid.");
    }

    const ownership =
      actor.selectedRole === "trainer"
        ? eq(coachingRelationships.trainerUserId, actor.userId)
        : eq(coachingRelationships.traineeUserId, actor.userId);

    const conditions = [ownership];
    if (decoded) {
      conditions.push(
        or(
          lt(coachingRelationships.createdAt, decoded.k),
          and(
            eq(coachingRelationships.createdAt, decoded.k),
            lt(coachingRelationships.id, decoded.id),
          ),
        )!,
      );
    }

    const db = createDb(c.env.DB);
    // Z14-28: the page, the three onboarding-status inputs and the trainer
    // profiles are one D1 trip. The inputs select through the same page
    // subquery (ownership, cursor, order, limit + 1), so the batch stays one
    // consistent snapshot and the trip count is flat in the list size.
    const pageIds = () =>
      db
        .select({ id: coachingRelationships.id })
        .from(coachingRelationships)
        .where(and(...conditions))
        .orderBy(
          desc(coachingRelationships.createdAt),
          desc(coachingRelationships.id),
        )
        .limit(limit + 1);
    const [rows, responses, reviews, configurations, profiles] = await db.batch([
      db
        .select()
        .from(coachingRelationships)
        .where(and(...conditions))
        .orderBy(
          desc(coachingRelationships.createdAt),
          desc(coachingRelationships.id),
        )
        .limit(limit + 1),
      db
        .select({
          coachingRelationshipId: onboardingFormResponses.coachingRelationshipId,
          status: onboardingFormResponses.status,
        })
        .from(onboardingFormResponses)
        .where(inArray(onboardingFormResponses.coachingRelationshipId, pageIds())),
      db
        .select({
          coachingRelationshipId: onboardingReviews.coachingRelationshipId,
        })
        .from(onboardingReviews)
        .where(inArray(onboardingReviews.coachingRelationshipId, pageIds())),
      db
        .select({
          coachingRelationshipId: coachingConfigurations.coachingRelationshipId,
          status: coachingConfigurations.status,
        })
        .from(coachingConfigurations)
        .where(inArray(coachingConfigurations.coachingRelationshipId, pageIds())),
      db
        .select({
          userId: trainerProfiles.userId,
          displayName: trainerProfiles.displayName,
          whatsappE164: trainerProfiles.whatsappE164,
        })
        .from(trainerProfiles)
        .where(
          inArray(
            trainerProfiles.userId,
            db
              .select({ id: coachingRelationships.trainerUserId })
              .from(coachingRelationships)
              .where(inArray(coachingRelationships.id, pageIds())),
          ),
        ),
    ]);

    const page = buildPage(rows, limit, (item) => item.createdAt);
    const statuses = statusesFromRows(
      page.items,
      responses,
      reviews,
      configurations,
    );
    const profileByTrainer = new Map(
      profiles.map(
        (row) =>
          [
            row.userId,
            {
              displayName: row.displayName,
              whatsappE164: row.whatsappE164,
            },
          ] as const,
      ),
    );
    return ok(
      c,
      relationshipListResponseSchema.parse({
        items: page.items.map((row) => {
          const profile = profileByTrainer.get(row.trainerUserId);
          return mapRelationship(
            row,
            statuses.get(row.id) ?? "onboarding_pending",
            {
              trainerDisplayName: profile?.displayName ?? null,
              trainerWhatsappE164: profile?.whatsappE164 ?? null,
            },
          );
        }),
        nextCursor: page.nextCursor,
      }),
    );
  },
);

relationshipRoutes.get(
  "/:relationshipId",
  operation({
    tag: "Relationships",
    summary: "Relationships operation for GET /relationships/:relationshipId.",
    description: "Relationships operation for GET /relationships/:relationshipId.",
    roles: ["trainer", "trainee"],
    response: coachingRelationshipSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer", "trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const relationshipId = c.req.param("relationshipId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const row = rows[0];
    if (!row || !canAccessRelationship(actor, row)) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Coaching relationship not found.");
    }

    const statuses = await deriveOnboardingStatusForRelationships(db, [row]);
    const [trainerProfile] = await db
      .select({
        displayName: trainerProfiles.displayName,
        whatsappE164: trainerProfiles.whatsappE164,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, row.trainerUserId))
      .limit(1);
    const base = mapRelationship(row, statuses.get(row.id) ?? "onboarding_pending", {
      trainerDisplayName: trainerProfile?.displayName ?? null,
      trainerWhatsappE164: trainerProfile?.whatsappE164 ?? null,
    });
    let pendingReactivation: {
      requestId: string;
      expiresAt: string;
      sentAt?: string;
      intakeUpdateRequested: boolean;
    } | null = null;
    if (row.status === "ended") {
      const now = new Date().toISOString();
      const [pending] = await db
        .select()
        .from(reactivationRequests)
        .where(
          and(
            eq(reactivationRequests.relationshipId, relationshipId),
            eq(reactivationRequests.status, "pending"),
            gt(reactivationRequests.expiresAt, now),
          ),
        )
        .limit(1);
      if (pending) {
        pendingReactivation = {
          requestId: pending.id,
          expiresAt: pending.expiresAt,
          sentAt: pending.createdAt,
          intakeUpdateRequested: pending.intakeUpdateRequested,
        };
      }
    }
    return ok(
      c,
      coachingRelationshipSchema.parse({
        ...base,
        pendingReactivation,
      }),
    );
  },
);

relationshipRoutes.post(
  "/:relationshipId/end",
  operation({
    tag: "Relationships",
    summary: "End coaching relationship",
    description: "Trainer ends an active coaching relationship.",
    roles: ["trainer"],
    body: endRelationshipRequestSchema,
    response: coachingRelationshipSchema,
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
    const parsed = endRelationshipRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid end request.");
    }
    const relationshipId = c.req.param("relationshipId");
    const db = createDb(c.env.DB);
    const [row] = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    if (!row || row.trainerUserId !== actor.userId) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Coaching relationship not found.");
    }
    if (row.status === "ended") {
      return fail(c, 409, "RELATIONSHIP_ALREADY_ENDED", "Relationship is already ended.");
    }
    await endCoachingRelationship(db, {
      relationshipId,
      endedByUserId: actor.userId,
      reason: parsed.data.reason,
    });
    await storeInboxNotification(db, {
      recipientUserId: row.traineeUserId,
      relationshipId,
      notificationType: "relationship_ended",
      domainEntityId: relationshipId,
      dedupeKey: `relationship-ended:${relationshipId}`,
    });
    const [updated] = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const statuses = await deriveOnboardingStatusForRelationships(db, [updated!]);
    return ok(
      c,
      coachingRelationshipSchema.parse(
        mapRelationship(updated!, statuses.get(updated!.id) ?? "ended"),
      ),
    );
  },
);

async function setRelationshipPaused(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  paused: boolean,
) {
  const actor = c.get("actor");
  if (!actor) {
    return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
  }
  const relationshipId = c.req.param("relationshipId") ?? "";
  const db = createDb(c.env.DB);
  const [row] = await db
    .select()
    .from(coachingRelationships)
    .where(eq(coachingRelationships.id, relationshipId))
    .limit(1);
  if (!row || row.trainerUserId !== actor.userId) {
    return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Coaching relationship not found.");
  }
  if (row.status === "ended") {
    return fail(c, 409, "RELATIONSHIP_ALREADY_ENDED", "Relationship is already ended.");
  }
  let reason: string | null = null;
  if (paused) {
    const body = await c.req.json().catch(() => null);
    const parsed = pauseRelationshipRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid pause request.");
    }
    reason = parsed.data.reason ? parsed.data.reason : null;
  }
  // Repeating the same call changes nothing, so a retry keeps the first
  // pause time and reason.
  if ((row.pausedAt !== null) !== paused) {
    const timestamp = nowIso();
    await db
      .update(coachingRelationships)
      .set({
        pausedAt: paused ? timestamp : null,
        pauseReason: paused ? reason : null,
        updatedAt: timestamp,
      })
      .where(eq(coachingRelationships.id, relationshipId));
  }
  const [updated] = await db
    .select()
    .from(coachingRelationships)
    .where(eq(coachingRelationships.id, relationshipId))
    .limit(1);
  const statuses = await deriveOnboardingStatusForRelationships(db, [updated!]);
  return ok(
    c,
    coachingRelationshipSchema.parse(
      mapRelationship(updated!, statuses.get(updated!.id) ?? "active"),
    ),
  );
}

relationshipRoutes.post(
  "/:relationshipId/pause",
  operation({
    tag: "Relationships",
    summary: "Pause coaching relationship",
    description:
      "Trainer pauses a client, with an optional private reason. The relationship stays active with all history and plans; reminders and automatic exception checks stop until it is resumed. Repeating the call changes nothing.",
    roles: ["trainer"],
    body: pauseRelationshipRequestSchema,
    response: coachingRelationshipSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  (c) => setRelationshipPaused(c, true),
);

relationshipRoutes.post(
  "/:relationshipId/resume",
  operation({
    tag: "Relationships",
    summary: "Resume a paused coaching relationship",
    description:
      "Trainer resumes a paused client. Repeating the call changes nothing.",
    roles: ["trainer"],
    response: coachingRelationshipSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  (c) => setRelationshipPaused(c, false),
);

relationshipRoutes.post(
  "/:relationshipId/reactivate",
  operation({
    tag: "Relationships",
    summary: "Request relationship reactivation",
    description: "Creates a pending reactivation request for an ended relationship.",
    roles: ["trainer"],
    body: reactivateRelationshipRequestSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const relationshipId = c.req.param("relationshipId");
    const body = await c.req.json().catch(() => null);
    const parsed = reactivateRelationshipRequestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid reactivation request.");
    }
    const db = createDb(c.env.DB);
    const [row] = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    if (!row || row.trainerUserId !== actor.userId || row.status !== "ended") {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Coaching relationship not found.");
    }
    // Same answer as inviting them again (D-W6-31): they cannot see a request
    // while their account is deleted.
    if (await isArchivedAccount(db, { userId: row.traineeUserId })) {
      return fail(
        c,
        409,
        "RECIPIENT_UNAVAILABLE",
        "This person can't be invited right now.",
      );
    }
    // A request nobody answered in time makes room for a new one.
    await expireRelationshipReactivations(db, relationshipId);
    const pending = await db
      .select()
      .from(reactivationRequests)
      .where(
        and(
          eq(reactivationRequests.relationshipId, relationshipId),
          eq(reactivationRequests.status, "pending"),
        ),
      )
      .limit(1);
    if (pending[0]) {
      return fail(c, 409, "REACTIVATION_PENDING", "A reactivation request is already pending.");
    }
    const requestId = await requestRelationshipReactivation(db, {
      relationshipId,
      trainerUserId: actor.userId,
      intakeUpdateRequested: parsed.data.intakeUpdateRequested,
    });
    await storeInboxNotification(db, {
      recipientUserId: row.traineeUserId,
      relationshipId,
      notificationType: "reactivation_requested",
      domainEntityId: requestId,
      dedupeKey: `reactivation-request:${requestId}`,
    });
    return ok(c, { requestId, status: "pending" as const });
  },
);

relationshipRoutes.post(
  "/:relationshipId/reactivate/confirm",
  operation({
    tag: "Relationships",
    summary: "Confirm relationship reactivation",
    description: "Trainee confirms reactivation on the same relationship id.",
    roles: ["trainee"],
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const relationshipId = c.req.param("relationshipId");
    const db = createDb(c.env.DB);
    const [row] = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    if (!row || row.traineeUserId !== actor.userId || row.status !== "ended") {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Coaching relationship not found.");
    }
    const [pending] = await db
      .select()
      .from(reactivationRequests)
      .where(
        and(
          eq(reactivationRequests.relationshipId, relationshipId),
          eq(reactivationRequests.status, "pending"),
        ),
      )
      .limit(1);
    if (!pending) {
      return fail(c, 404, "REACTIVATION_NOT_FOUND", "No pending reactivation request.");
    }
    if (pending.expiresAt < new Date().toISOString()) {
      return fail(c, 410, "REACTIVATION_EXPIRED", "Reactivation request expired.");
    }
    // The request keeps waiting: it works once the other coaching has ended.
    if (
      await hasAnotherActiveCoach(db, {
        traineeUserId: actor.userId,
        trainerUserId: row.trainerUserId,
      })
    ) {
      return fail(c, 409, ALREADY_COACHED.code, ALREADY_COACHED.message);
    }
    await confirmRelationshipReactivation(db, {
      relationshipId,
      requestId: pending.id,
    });
    const [updated] = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    const statuses = await deriveOnboardingStatusForRelationships(db, [updated!]);
    return ok(
      c,
      coachingRelationshipSchema.parse(
        mapRelationship(updated!, statuses.get(updated!.id) ?? "active"),
      ),
    );
  },
);

relationshipRoutes.post(
  "/:relationshipId/reactivate/cancel",
  operation({
    tag: "Relationships",
    summary: "Cancel pending reactivation",
    description: "Trainer cancels a pending reactivation request.",
    roles: ["trainer"],
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const relationshipId = c.req.param("relationshipId");
    const db = createDb(c.env.DB);
    const cancelled = await cancelRelationshipReactivation(db, {
      relationshipId,
      trainerUserId: actor.userId,
    });
    if (!cancelled) {
      return fail(c, 404, "RELATIONSHIP_NOT_FOUND", "Coaching relationship not found.");
    }
    return ok(c, { status: "cancelled" as const });
  },
);

export { canAccessRelationship };
