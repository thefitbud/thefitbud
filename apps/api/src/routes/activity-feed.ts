import { and, desc, eq, inArray, isNotNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  NUTRIENT_SCALE,
  activityFeedResponseSchema,
  type ActivityMealRef,
  type ActivitySetChange,
  type ActivityWorkoutRef,
} from "@fitbud/contracts";
import { formatCivilDate, formatPersonName, labelFor } from "@fitbud/core";
import { createDb } from "../db/client.js";
import {
  checkins,
  coachAsks,
  coachingRelationships,
  exerciseExecutions,
  logEditEvents,
  mealAssignments,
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
import { buildPage, decodeCursor } from "../lib/cursor.js";
import { nowIso } from "../lib/crypto.js";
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
    description:
      "Recent coaching events across owned relationships, newest first. Pages with the opaque `cursor` from the previous response (an invalid one is 400 INVALID_CURSOR). `rid` limits it to one relationship, ended ones included. `changes=1` keeps only deviations: a set logged differently from its target (`workout_set_changed`), a skipped or missed session, a workout note (`workout_note`, the text in `workout.note`, never in the summary), a meal logged differently or skipped (`meal_changed`), and a client's meal edit or removal. Routine completions, ratings, check-ins and asks are left out. A session is missed only after its window has ended.",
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
    // `changes=1`: only deviations (a changed set, a skipped or missed session, a
    // workout note, a meal logged differently or skipped, a client's meal edit or
    // removal). Routine completions stay in the full log. Check-ins and asks have
    // their own states and are not activity.
    const changesOnly = c.req.query("changes") === "1";
    // Paging: events at or after the cursor were on earlier pages. Each source is
    // read at or before the cursor's time; the (time, id) tie is settled below.
    const cursorParam = c.req.query("cursor");
    const cursor = cursorParam ? decodeCursor(cursorParam) : null;
    if (cursorParam && !cursor) {
      return fail(c, 400, "INVALID_CURSOR", "Invalid cursor.");
    }
    const upTo = (column: Parameters<typeof lte>[0]) =>
      cursor ? lte(column, cursor.k) : undefined;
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
      .where(
        and(
          inArray(logEditEvents.coachingRelationshipId, relIdsQuery),
          changesOnly ? eq(logEditEvents.actorRole, "trainee") : undefined,
          upTo(logEditEvents.createdAt),
        ),
      )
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
          upTo(setExecutions.completedAt),
        ),
      )
      .orderBy(desc(setExecutions.completedAt))
      .limit(50);
    // Changes mode only. A session the client skipped, or finished with a note,
    // and a meal logged differently or skipped. Aliased where tables share a
    // column name: raw D1 rows are read by name.
    const NONE = sql`0`;
    const markedWorkoutsQuery = db
      .select({
        executionId: sql<string>`${workoutExecutions.id}`.as("marked_execution_id"),
        relationshipId: workoutExecutions.coachingRelationshipId,
        assignmentId: workoutExecutions.assignmentId,
        status: workoutExecutions.status,
        completedAt: workoutExecutions.completedAt,
        sessionNote: workoutExecutions.sessionNote,
        workoutName: workoutAssignments.workoutDayName,
        localDate: workoutAssignments.localDate,
        workoutDayId: workoutAssignments.workoutDayId,
      })
      .from(workoutExecutions)
      .innerJoin(workoutAssignments, eq(workoutExecutions.assignmentId, workoutAssignments.id))
      .where(
        and(
          changesOnly ? undefined : NONE,
          inArray(workoutExecutions.coachingRelationshipId, relIdsQuery),
          or(eq(workoutExecutions.status, "skipped"), isNotNull(workoutExecutions.sessionNote)),
          isNotNull(workoutExecutions.completedAt),
          upTo(workoutExecutions.completedAt),
        ),
      )
      .orderBy(desc(workoutExecutions.completedAt))
      .limit(50);
    // Missed = scheduled, past its window, nothing logged (`deriveWorkoutAssignmentStatus`).
    const missedWorkoutsQuery = db
      .select({
        assignmentId: sql<string>`${workoutAssignments.id}`.as("missed_assignment_id"),
        relationshipId: workoutAssignments.coachingRelationshipId,
        workoutName: workoutAssignments.workoutDayName,
        localDate: workoutAssignments.localDate,
        workoutDayId: workoutAssignments.workoutDayId,
        windowEndsAt: workoutAssignments.windowEndsAt,
      })
      .from(workoutAssignments)
      .where(
        and(
          changesOnly ? undefined : NONE,
          inArray(workoutAssignments.coachingRelationshipId, relIdsQuery),
          eq(workoutAssignments.scheduleStatus, "scheduled"),
          lt(workoutAssignments.windowEndsAt, nowIso()),
          notExists(
            db
              .select({ one: sql`1` })
              .from(workoutExecutions)
              .where(eq(workoutExecutions.assignmentId, workoutAssignments.id)),
          ),
          upTo(workoutAssignments.windowEndsAt),
        ),
      )
      .orderBy(desc(workoutAssignments.windowEndsAt))
      .limit(50);
    const changedMealsQuery = db
      .select({
        complianceId: sql<string>`${mealCompliance.id}`.as("changed_compliance_id"),
        relationshipId: mealCompliance.coachingRelationshipId,
        assignmentId: mealCompliance.assignmentId,
        outcome: mealCompliance.outcome,
        loggedAt: mealCompliance.loggedAt,
        kcalScaled: mealCompliance.kcalScaled,
        mealName: mealAssignments.mealName,
        localDate: mealAssignments.localDate,
      })
      .from(mealCompliance)
      .innerJoin(mealAssignments, eq(mealCompliance.assignmentId, mealAssignments.id))
      .where(
        and(
          changesOnly ? undefined : NONE,
          inArray(mealCompliance.coachingRelationshipId, relIdsQuery),
          ne(mealCompliance.outcome, "confirmed"),
          upTo(mealCompliance.loggedAt),
        ),
      )
      .orderBy(desc(mealCompliance.loggedAt))
      .limit(50);
    const [
      rels,
      trainees,
      meals,
      workouts,
      checkinRows,
      asks,
      coachChanges,
      actorProfiles,
      logEditInbox,
      changedSets,
      markedWorkouts,
      missedWorkouts,
      changedMeals,
    ] =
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
          .where(
            and(
              changesOnly ? NONE : undefined,
              inArray(mealCompliance.coachingRelationshipId, relIdsQuery),
              upTo(mealCompliance.loggedAt),
            ),
          )
          .orderBy(desc(mealCompliance.loggedAt))
          .limit(50),
        db
          .select()
          .from(workoutExecutions)
          .where(
            and(
              changesOnly ? NONE : undefined,
              inArray(workoutExecutions.coachingRelationshipId, relIdsQuery),
              upTo(workoutExecutions.completedAt),
            ),
          )
          .orderBy(desc(workoutExecutions.completedAt))
          .limit(50),
        db
          .select()
          .from(checkins)
          .where(
            and(
              changesOnly ? NONE : undefined,
              inArray(checkins.coachingRelationshipId, relIdsQuery),
              upTo(checkins.submittedAt),
            ),
          )
          .orderBy(desc(checkins.submittedAt))
          .limit(50),
        db
          .select()
          .from(coachAsks)
          .where(
            and(
              changesOnly ? NONE : undefined,
              inArray(coachAsks.relationshipId, relIdsQuery),
              upTo(coachAsks.lastAskedAt),
            ),
          )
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
        markedWorkoutsQuery,
        missedWorkoutsQuery,
        changedMealsQuery,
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
      workout?: ActivityWorkoutRef;
      meal?: ActivityMealRef;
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
    for (const row of markedWorkouts) {
      if (!row.completedAt) continue;
      const base = {
        relationshipId: row.relationshipId,
        traineeDisplayName: nameByRelationship.get(row.relationshipId) ?? null,
        occurredAt: row.completedAt,
        traineeLocalTime: null,
        entryId: row.executionId,
      };
      const ref = {
        assignmentId: row.assignmentId,
        workoutDayId: row.workoutDayId,
        localDate: row.localDate,
        workoutName: row.workoutName,
      };
      if (row.status === "skipped") {
        events.push({
          ...base,
          id: `skipped:${row.executionId}`,
          type: "workout_skipped",
          subtype: "Skipped",
          summary: `Skipped ${row.workoutName}`,
          workout: ref,
        });
      }
      if (row.sessionNote) {
        // The note text rides in `workout.note` for the trainer's Activity page;
        // the summary (shown on Home) never carries it.
        events.push({
          ...base,
          id: `note:${row.executionId}`,
          type: "workout_note",
          subtype: "Note",
          summary: `Left a note on ${row.workoutName}`,
          workout: { ...ref, note: row.sessionNote },
        });
      }
    }
    for (const row of missedWorkouts) {
      events.push({
        id: `missed:${row.assignmentId}`,
        relationshipId: row.relationshipId,
        traineeDisplayName: nameByRelationship.get(row.relationshipId) ?? null,
        type: "workout_missed",
        subtype: "Missed",
        occurredAt: row.windowEndsAt,
        traineeLocalTime: null,
        summary: `Missed ${row.workoutName}`,
        workout: {
          assignmentId: row.assignmentId,
          workoutDayId: row.workoutDayId,
          localDate: row.localDate,
          workoutName: row.workoutName,
        },
      });
    }
    for (const row of changedMeals) {
      if (row.outcome !== "modified" && row.outcome !== "skipped") continue;
      events.push({
        id: `meal_changed:${row.complianceId}`,
        relationshipId: row.relationshipId,
        traineeDisplayName: nameByRelationship.get(row.relationshipId) ?? null,
        type: "meal_changed",
        subtype: labelFor("meal_compliance_outcome", row.outcome),
        occurredAt: row.loggedAt,
        traineeLocalTime: null,
        summary: `${row.mealName} ${labelFor("meal_compliance_outcome", row.outcome).toLowerCase()}`,
        kcal: row.kcalScaled == null ? null : Math.round(row.kcalScaled / NUTRIENT_SCALE),
        meal: {
          assignmentId: row.assignmentId,
          mealName: row.mealName,
          localDate: row.localDate,
          outcome: row.outcome,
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
          // A rating alone is routine; a note on the workout has its own item.
          if (changesOnly) continue;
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
    // Newest first; the id settles equal times so a page boundary is stable.
    events.sort(
      (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id),
    );
    const afterCursor = cursor
      ? events.filter(
          (e) =>
            e.occurredAt < cursor.k || (e.occurredAt === cursor.k && e.id < cursor.id),
        )
      : events;
    const page = buildPage(afterCursor, limit, (e) => e.occurredAt);
    return ok(
      c,
      activityFeedResponseSchema.parse({
        events: page.items,
        nextCursor: page.nextCursor,
      }),
    );
  },
);
