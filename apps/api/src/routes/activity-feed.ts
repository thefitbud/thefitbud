import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  NUTRIENT_SCALE,
  activityFeedResponseSchema,
  type ActivitySetChange,
} from "@fitbud/contracts";
import { formatCivilDate, formatPersonName, labelFor } from "@fitbud/core";
import { createDb } from "../db/client.js";
import {
  checkins,
  coachAsks,
  coachingRelationships,
  exerciseExecutions,
  logEditEvents,
  mealCompliance,
  notifications,
  setExecutions,
  trainerProfiles,
  traineeProfiles,
  workoutAssignments,
  workoutExecutions,
} from "../db/schema.js";
import { resolveClientDisplayName } from "../domain/client-identity.js";
import { describeCoachLogEvent } from "../domain/coach-log.js";
import { buildPage } from "../lib/cursor.js";
import { fail, ok } from "../lib/envelope.js";
import { operation } from "../openapi/document.js";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth.js";
import type { Env, Variables } from "../types.js";

type MealAuditSnapshot = {
  localDate?: string;
  mealName?: string;
  deviationKind?: string | null;
  removed?: boolean;
  photoOnly?: boolean;
  macros?: { kcalScaled?: number | null };
};

/**
 * The feed item for a client changing the rating and/or note of a finished
 * workout (Z14-11, Z14-31 / D-W14-34). The note text is never in the summary.
 * Rows written before the note existed have no `sessionNote` on either side,
 * so they read exactly as before ("Rated …: RPE n" / "Cleared the rating …").
 */
function describeTraineeWorkoutRating(row: {
  entityType: string;
  beforeJson: string | null;
  afterJson: string;
}): { summary: string } | null {
  if (row.entityType !== "workout_execution") return null;
  type RatingSnapshot = {
    workoutDayName?: string;
    sessionRpe?: number | null;
    sessionNote?: string | null;
  };
  try {
    const after = JSON.parse(row.afterJson) as RatingSnapshot;
    const before = row.beforeJson ? (JSON.parse(row.beforeJson) as RatingSnapshot) : null;
    const name = after.workoutDayName;
    if (typeof name !== "string") return null;
    const ratingSummary =
      after.sessionRpe == null
        ? `Cleared the rating for ${name}`
        : `Rated ${name}: RPE ${after.sessionRpe}`;
    const beforeNote = before?.sessionNote ?? null;
    const afterNote = after.sessionNote ?? null;
    const noteChanged = before !== null && beforeNote !== afterNote;
    // An old row (no before image) or a rating-only change keeps the old words.
    const ratingChanged = before === null || (before.sessionRpe ?? null) !== (after.sessionRpe ?? null);
    if (!noteChanged) return { summary: ratingSummary };
    if (ratingChanged) {
      // "left a note" for an added or changed note; a removal says so.
      return {
        summary: `${ratingSummary} · ${afterNote === null ? "removed the note" : "left a note"}`,
      };
    }
    if (beforeNote === null) return { summary: `Added a note on ${name}` };
    if (afterNote === null) return { summary: `Removed the note on ${name}` };
    return { summary: `Changed the note on ${name}` };
  } catch {
    return null; // an unreadable audit row has no item
  }
}

/** The feed item for a client's own meal edit or removal; null for anything else. */
function describeTraineeMealChange(row: {
  entityType: string;
  beforeJson: string | null;
  afterJson: string;
}): {
  type: "client_edited" | "client_removed";
  subtype: string;
  summary: string;
  mealDate: string | null;
  previousKcal: number | null;
  previousAteOut: boolean;
} | null {
  if (row.entityType !== "meal_compliance") return null;
  let after: MealAuditSnapshot;
  let before: MealAuditSnapshot | null = null;
  try {
    after = JSON.parse(row.afterJson) as MealAuditSnapshot;
    before = row.beforeJson ? (JSON.parse(row.beforeJson) as MealAuditSnapshot) : null;
  } catch {
    return null; // an unreadable audit row has no item
  }
  if (after.photoOnly || typeof after.mealName !== "string") return null;
  const meal = after.mealName.toLowerCase();
  const previousKcal =
    before?.macros?.kcalScaled == null
      ? null
      : Math.round(before.macros.kcalScaled / NUTRIENT_SCALE);
  // Z14-33: the entry was an "ate out" meal before this change.
  const previousAteOut = before?.deviationKind === "restaurant";
  const mealDate = typeof after.localDate === "string" ? after.localDate : null;
  return after.removed
    ? {
        type: "client_removed",
        subtype: "Removed",
        summary: `Removed the ${meal} log`,
        mealDate,
        previousKcal,
        previousAteOut,
      }
    : {
        type: "client_edited",
        subtype: "Edited",
        summary: `Edited ${meal}`,
        mealDate,
        previousKcal,
        previousAteOut,
      };
}

/** "10 × 12 kg", "10 reps" or "12 kg"; "no target" when the side has neither. */
function formatSetValue(value: { reps: number | null; load: string | null }): string {
  if (value.reps != null && value.load) return `${value.reps} × ${value.load}`;
  if (value.reps != null) return `${value.reps} reps`;
  return value.load ?? "no target";
}

export const activityFeedRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

activityFeedRoutes.get(
  "/feed",
  operation({
    tag: "Activity",
    summary: "Trainer activity feed",
    description: "Recent coaching events across owned relationships.",
    roles: ["trainer"],
    response: activityFeedResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const limit = Math.min(Number(c.req.query("limit") ?? "30") || 30, 50);
    const rid = c.req.query("rid")?.trim();
    const db = createDb(c.env.DB);
    // Z14-1: one batch. Ended relationships stay out of the active feed unless
    // explicitly selected; every read is scoped through the same subquery on
    // the trainer's own relationships, so nothing else can leak in.
    const relScope = and(
      eq(coachingRelationships.trainerUserId, actor.userId),
      rid ? eq(coachingRelationships.id, rid) : eq(coachingRelationships.status, "active"),
    );
    const relIdsQuery = db.select({ id: coachingRelationships.id }).from(coachingRelationships).where(relScope);
    const coachChangesQuery = db
      .select()
      .from(logEditEvents)
      .where(inArray(logEditEvents.coachingRelationshipId, relIdsQuery))
      .orderBy(desc(logEditEvents.createdAt))
      .limit(50);
    // Z14-33: the trainer's own "client changed a meal log" inbox rows,
    // one statement for the whole page (newest 100, read or not). The dedupe key carries the entry id.
    const logEditInboxQuery = db
      .select({
        id: notifications.id,
        dedupeKey: notifications.dedupeKey,
        state: notifications.state,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientUserId, actor.userId),
          eq(notifications.notificationType, "trainer_client_log_edited"),
          inArray(notifications.coachingRelationshipId, relIdsQuery),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    // Handoff 19 Dec 2026: a set logged differently from its assigned target is
    // a feed item of its own. The server already marks such a set `modified`
    // (`setCompletionIsModified`); the planned values stay on the set row, so
    // the item is derived on read and nothing new is stored.
    const changedSetsQuery = db
      .select({
        id: setExecutions.id,
        order: setExecutions.order,
        prescribedReps: setExecutions.prescribedReps,
        prescribedLoadLabel: setExecutions.prescribedLoadLabel,
        actualReps: setExecutions.actualReps,
        actualLoadLabel: setExecutions.actualLoadLabel,
        completedAt: setExecutions.completedAt,
        exerciseName: exerciseExecutions.name,
        relationshipId: workoutExecutions.coachingRelationshipId,
        assignmentId: workoutExecutions.assignmentId,
        localDate: workoutAssignments.localDate,
        workoutDayId: workoutAssignments.workoutDayId,
        // Aliased: both tables have an `id` column, and raw D1 rows are read by name.
        workoutExecutionId: sql<string>`${workoutExecutions.id}`.as("workout_execution_id"),
      })
      .from(setExecutions)
      .innerJoin(exerciseExecutions, eq(setExecutions.exerciseExecutionId, exerciseExecutions.id))
      .innerJoin(workoutExecutions, eq(exerciseExecutions.workoutExecutionId, workoutExecutions.id))
      .innerJoin(workoutAssignments, eq(workoutExecutions.assignmentId, workoutAssignments.id))
      .where(
        and(
          eq(setExecutions.status, "modified"),
          inArray(workoutExecutions.coachingRelationshipId, relIdsQuery),
        ),
      )
      .orderBy(desc(setExecutions.completedAt))
      .limit(50);
    const [rels, trainees, meals, workouts, checkinRows, asks, coachChanges, actorProfiles, logEditInbox, changedSets] =
      await db.batch([
        db.select().from(coachingRelationships).where(relScope),
        db
          .select()
          .from(traineeProfiles)
          .where(
            inArray(
              traineeProfiles.userId,
              db
                .select({ id: coachingRelationships.traineeUserId })
                .from(coachingRelationships)
                .where(relScope),
            ),
          ),
        db
          .select()
          .from(mealCompliance)
          .where(inArray(mealCompliance.coachingRelationshipId, relIdsQuery))
          .orderBy(desc(mealCompliance.loggedAt))
          .limit(50),
        db
          .select()
          .from(workoutExecutions)
          .where(inArray(workoutExecutions.coachingRelationshipId, relIdsQuery))
          .orderBy(desc(workoutExecutions.completedAt))
          .limit(50),
        db
          .select()
          .from(checkins)
          .where(inArray(checkins.coachingRelationshipId, relIdsQuery))
          .orderBy(desc(checkins.submittedAt))
          .limit(50),
        db
          .select()
          .from(coachAsks)
          .where(inArray(coachAsks.relationshipId, relIdsQuery))
          .orderBy(desc(coachAsks.lastAskedAt))
          .limit(50),
        coachChangesQuery,
        db
          .select({ userId: trainerProfiles.userId, displayName: trainerProfiles.displayName })
          .from(trainerProfiles)
          .where(
            inArray(
              trainerProfiles.userId,
              db
                .select({ id: logEditEvents.actorUserId })
                .from(logEditEvents)
                .where(inArray(logEditEvents.coachingRelationshipId, relIdsQuery))
                .orderBy(desc(logEditEvents.createdAt))
                .limit(50),
            ),
          ),
        logEditInboxQuery,
        changedSetsQuery,
      ]);
    if (rels.length === 0) {
      return ok(c, activityFeedResponseSchema.parse({ events: [], nextCursor: null }));
    }
    const profileNameByUser = new Map(
      trainees.map((t) => [t.userId, t.displayName]),
    );
    // Z9-18: each event names the client as the trainer set it on that
    // relationship, else by their profile name.
    const nameByRelationship = new Map(
      rels.map((r) => [
        r.id,
        resolveClientDisplayName(r, profileNameByUser.get(r.traineeUserId)),
      ]),
    );
    // Newest first: the latest inbox row per entry decides whether it is unread.
    const unreadByEntry = new Map<string, string>();
    const seenEntries = new Set<string>();
    for (const row of logEditInbox) {
      const entryId = row.dedupeKey.split(":")[1];
      if (!entryId || seenEntries.has(entryId)) continue;
      seenEntries.add(entryId);
      if (row.state !== "read") unreadByEntry.set(entryId, row.id);
    }
    const events: Array<{
      id: string;
      relationshipId: string;
      traineeDisplayName: string | null;
      type: string;
      subtype: string | null;
      occurredAt: string;
      traineeLocalTime: string | null;
      summary: string;
      kcal?: number | null;
      link?: string | null;
      entryId?: string | null;
      mealDate?: string | null;
      previousKcal?: number | null;
      previousAteOut?: boolean;
      unread?: boolean;
      notificationId?: string;
      setChange?: ActivitySetChange;
    }> = [];
    for (const row of meals) {
      events.push({
        id: `meal:${row.id}`,
        relationshipId: row.coachingRelationshipId,
        traineeDisplayName: nameByRelationship.get(row.coachingRelationshipId) ?? null,
        type: "meal",
        subtype: labelFor("meal_compliance_outcome", row.outcome),
        occurredAt: row.loggedAt,
        traineeLocalTime: null,
        summary: `Meal ${labelFor("meal_compliance_outcome", row.outcome).toLowerCase()}`,
        kcal:
          row.kcalScaled == null
            ? null
            : Math.round(row.kcalScaled / NUTRIENT_SCALE),
      });
    }
    for (const row of workouts) {
      if (!row.completedAt) continue;
      events.push({
        id: `workout:${row.id}`,
        relationshipId: row.coachingRelationshipId,
        traineeDisplayName: nameByRelationship.get(row.coachingRelationshipId) ?? null,
        type: "workout",
        subtype: labelFor("workout_execution_status", row.status),
        occurredAt: row.completedAt,
        traineeLocalTime: null,
        summary: `Workout ${labelFor("workout_execution_status", row.status).toLowerCase()}`,
      });
    }
    for (const row of changedSets) {
      if (!row.completedAt) continue;
      const planned = { reps: row.prescribedReps, load: row.prescribedLoadLabel };
      const logged = { reps: row.actualReps, load: row.actualLoadLabel };
      events.push({
        id: `set:${row.id}`,
        relationshipId: row.relationshipId,
        traineeDisplayName: nameByRelationship.get(row.relationshipId) ?? null,
        type: "workout_set_changed",
        subtype: "Set changed",
        occurredAt: row.completedAt,
        traineeLocalTime: null,
        summary: `${row.exerciseName}, set ${row.order}: logged ${formatSetValue(logged)} (planned ${formatSetValue(planned)})`,
        entryId: row.workoutExecutionId,
        setChange: {
          workoutExecutionId: row.workoutExecutionId,
          setExecutionId: row.id,
          assignmentId: row.assignmentId,
          workoutDayId: row.workoutDayId,
          localDate: row.localDate,
          exerciseName: row.exerciseName,
          setOrder: row.order,
          planned,
          logged,
        },
      });
    }
    for (const row of checkinRows) {
      if (!row.submittedAt) continue;
      events.push({
        id: `checkin:${row.id}`,
        relationshipId: row.coachingRelationshipId,
        traineeDisplayName: null,
        type: "checkin",
        subtype: labelFor("checkin_record_status", row.recordStatus),
        occurredAt: row.submittedAt,
        traineeLocalTime: null,
        summary: `Check-in ${formatCivilDate(row.localDate)}`,
      });
    }
    for (const row of asks) {
      const topicLabel = labelFor("coach_ask_topic", row.topic);
      events.push({
        id: `ask:${row.id}`,
        relationshipId: row.relationshipId,
        traineeDisplayName: nameByRelationship.get(row.relationshipId) ?? null,
        type: "coach_ask",
        subtype: topicLabel,
        occurredAt: row.lastAskedAt,
        traineeLocalTime: null,
        summary: `Coach ask: ${topicLabel}`,
      });
    }
    // R4 (Z6-19, Z7-22): one event per trainer create or edit. The audit row is
    // written in the same transaction as the entry, so a failed coach log
    // leaves neither this event nor the entry.
    const actorNames = new Map(
      actorProfiles.map((row) => [row.userId, formatPersonName(row.displayName)]),
    );
    for (const row of coachChanges) {
      if (row.actorRole === "trainee") {
        // Z14-11 (D-W14-22 e, D-W14-23 a): the client's own edit or removal of a
        // meal log. A photo-only change is not an edit, so it has no item.
        const rating = describeTraineeWorkoutRating(row);
        if (rating) {
          events.push({
            id: `log_edit:${row.id}`,
            relationshipId: row.coachingRelationshipId,
            traineeDisplayName: nameByRelationship.get(row.coachingRelationshipId) ?? null,
            type: "client_edited",
            subtype: "Rating",
            occurredAt: row.createdAt,
            traineeLocalTime: null,
            summary: rating.summary,
          });
          continue;
        }
        const traineeEvent = describeTraineeMealChange(row);
        if (!traineeEvent) continue;
        events.push({
          id: `log_edit:${row.id}`,
          relationshipId: row.coachingRelationshipId,
          traineeDisplayName: nameByRelationship.get(row.coachingRelationshipId) ?? null,
          type: traineeEvent.type,
          subtype: traineeEvent.subtype,
          occurredAt: row.createdAt,
          traineeLocalTime: null,
          summary: traineeEvent.summary,
          entryId: row.entityId,
          mealDate: traineeEvent.mealDate,
          previousKcal: traineeEvent.previousKcal,
          previousAteOut: traineeEvent.previousAteOut,
          unread: unreadByEntry.has(row.entityId),
          ...(unreadByEntry.has(row.entityId)
            ? { notificationId: unreadByEntry.get(row.entityId)! }
            : {}),
        });
        continue;
      }
      const described = describeCoachLogEvent(row, actorNames.get(row.actorUserId) || "Coach");
      events.push({
        id: `log_edit:${row.id}`,
        relationshipId: row.coachingRelationshipId,
        traineeDisplayName: nameByRelationship.get(row.coachingRelationshipId) ?? null,
        type: described.type,
        subtype: described.subtype,
        occurredAt: row.createdAt,
        traineeLocalTime: null,
        summary: described.summary,
      });
    }
    events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const page = buildPage(events, limit, (e) => e.occurredAt);
    return ok(
      c,
      activityFeedResponseSchema.parse({
        events: page.items,
        nextCursor: page.nextCursor,
      }),
    );
  },
);
