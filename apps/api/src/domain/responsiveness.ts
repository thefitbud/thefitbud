import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type {
  ResponsivenessCategoryCounts,
  ResponsivenessLabel,
  ResponsivenessResponse,
} from "@fitbud/contracts";
import type { Db } from "../db/client.js";
import { whatsappHref } from "@fitbud/core";
import {
  checkins,
  coachingRelationships,
  deviceTokens,
  mealCompliance,
  notificationPreferences,
  notifications,
  reminderStates,
  traineeProfiles,
  userIdentities,
  workoutExecutions,
} from "../db/schema.js";
import {
  resolveClientDisplayName,
  resolveClientWhatsappE164,
} from "./client-identity.js";

const REMINDER_TYPES = [
  "workout_reminder",
  "meal_reminder",
  "checkin_reminder",
] as const;

type ReminderType = (typeof REMINDER_TYPES)[number];

const TWO_HOURS_MS = 2 * 3_600_000;

function emptyCategory(): ResponsivenessCategoryCounts {
  return {
    sent: 0,
    opened: null,
    loggedAfter: 0,
    loggedOnOwn: 0,
    notLogged: 0,
    suppressed: 0,
  };
}

function isReminderEligible(row: { notificationType: string }): boolean {
  return REMINDER_TYPES.includes(row.notificationType as ReminderType);
}

function openedCount(
  rows: Array<{ openedAt: string | null; readAt: string | null; state: string }>,
): number | null {
  if (rows.length === 0) return null;
  const hasTracking = rows.some((r) => r.openedAt || r.readAt || r.state === "read");
  if (!hasTracking) return null;
  return rows.filter((r) => Boolean(r.openedAt) || Boolean(r.readAt) || r.state === "read")
    .length;
}

type ResponsivenessInput = {
  relationshipId: string;
  days: number;
  nowIso: string;
};

type RelationshipRow = typeof coachingRelationships.$inferSelect;

type ResponsivenessReads = {
  relationship: RelationshipRow;
  paused: (typeof reminderStates.$inferSelect) | undefined;
  prefs: (typeof notificationPreferences.$inferSelect) | undefined;
  tokens: Array<(typeof deviceTokens.$inferSelect)>;
  reminderRows: Array<(typeof notifications.$inferSelect)>;
  complianceRows: Array<(typeof mealCompliance.$inferSelect)>;
  workoutExecRows: Array<(typeof workoutExecutions.$inferSelect)>;
  checkinRows: Array<(typeof checkins.$inferSelect)>;
};

/**
 * Z14-1: one D1 round trip. Every read is keyed by the relationship id (the
 * trainee-keyed ones through a subquery on it), so they all go in one batch.
 * Returns the relationship row too so the caller can run its ownership check
 * before anything is returned.
 */
export async function loadResponsiveness(
  db: Db,
  input: ResponsivenessInput,
): Promise<{
  relationship: RelationshipRow;
  response: ResponsivenessResponse;
} | null> {
  const since = new Date(
    Date.parse(input.nowIso) - input.days * 86_400_000,
  ).toISOString();
  const traineeOf = db
    .select({ id: coachingRelationships.traineeUserId })
    .from(coachingRelationships)
    .where(eq(coachingRelationships.id, input.relationshipId));
  const [relationships, pausedRows, prefRows, tokens, reminderRows, complianceRows, workoutExecRows, checkinRows] =
    await db.batch([
      db
        .select()
        .from(coachingRelationships)
        .where(eq(coachingRelationships.id, input.relationshipId))
        .limit(1),
      db
        .select()
        .from(reminderStates)
        .where(
          and(
            inArray(reminderStates.traineeUserId, traineeOf),
            eq(reminderStates.mode, "paused"),
          ),
        )
        .limit(1),
      db
        .select()
        .from(notificationPreferences)
        .where(inArray(notificationPreferences.userId, traineeOf))
        .limit(1),
      db
        .select()
        .from(deviceTokens)
        .where(inArray(deviceTokens.userId, traineeOf)),
      db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.coachingRelationshipId, input.relationshipId),
            gte(notifications.createdAt, since),
            inArray(notifications.notificationType, [...REMINDER_TYPES]),
          ),
        ),
      db
        .select()
        .from(mealCompliance)
        .where(
          and(
            eq(mealCompliance.coachingRelationshipId, input.relationshipId),
            gte(mealCompliance.loggedAt, since),
          ),
        ),
      db
        .select()
        .from(workoutExecutions)
        .where(
          and(
            eq(workoutExecutions.coachingRelationshipId, input.relationshipId),
            gte(workoutExecutions.completedAt, since),
          ),
        ),
      db
        .select()
        .from(checkins)
        .where(
          and(
            eq(checkins.coachingRelationshipId, input.relationshipId),
            gte(checkins.submittedAt, since),
          ),
        ),
    ]);
  const relationship = relationships[0];
  if (!relationship) return null;
  const reads: ResponsivenessReads = {
    relationship,
    paused: pausedRows[0],
    prefs: prefRows[0],
    tokens,
    reminderRows,
    complianceRows,
    workoutExecRows,
    checkinRows,
  };
  const base = computeResponsivenessLabel(reads);
  const preferredWorkoutTime = reads.prefs?.preferredWorkoutTime ?? null;
  const preferredWorkoutTimeSource = preferredWorkoutTime
    ? ("learned" as const)
    : null;
  return {
    relationship,
    response: {
      ...base,
      pushEnabled: reads.prefs?.pushEnabled,
      quietHoursStart: reads.prefs?.quietHoursStart ?? null,
      quietHoursEnd: reads.prefs?.quietHoursEnd ?? null,
      preferredWorkoutTime,
      preferredWorkoutTimeSource,
    },
  };
}

export async function deriveResponsiveness(
  db: Db,
  input: ResponsivenessInput,
): Promise<ResponsivenessResponse> {
  const loaded = await loadResponsiveness(db, input);
  if (!loaded) {
    return {
      label: "not_enough_data",
      counts: { sent: 0, opened: 0, loggedAfter: 0, loggedBefore: 0 },
    };
  }
  return loaded.response;
}

function computeResponsivenessLabel(
  reads: ResponsivenessReads,
): ResponsivenessResponse {
  const { paused, prefs, tokens, complianceRows, workoutExecRows, checkinRows } =
    reads;

  // Paused takes priority over push-off (Farhan = reminders paused).
  if (paused) {
    return {
      label: "reminders_paused",
      counts: { sent: 0, opened: 0, loggedAfter: 0, loggedBefore: 0 },
      pausedUntil: paused.pausedUntil ?? null,
    };
  }

  // Match prior behaviour: only "notifications off" when push is disabled, or
  // every known device token is revoked (no tokens ≠ push off — Rohan seed).
  const allTokensRevoked =
    tokens.length > 0 && tokens.every((t) => t.status === "revoked");
  if (prefs?.pushEnabled === false || allTokensRevoked) {
    return {
      label: "notifications_off",
      counts: { sent: 0, opened: 0, loggedAfter: 0, loggedBefore: 0 },
      pushEnabled: prefs?.pushEnabled ?? false,
    };
  }

  const eligible = reads.reminderRows.filter((row) => isReminderEligible(row));
  const sent = eligible.filter((row) => row.state !== "suppressed").length;
  const opened = eligible.filter(
    (row) => row.openedAt || row.readAt || row.state === "read",
  ).length;

  const categories = buildCategories({
    reminderRows: eligible,
    complianceRows,
    workoutExecRows,
    checkinRows,
  });

  if (eligible.length < 5) {
    return {
      label: "not_enough_data",
      counts: { sent, opened, loggedAfter: 0, loggedBefore: 0 },
      categories,
    };
  }

  let loggedBefore = 0;
  let loggedAfter = 0;
  let eligibleItems = 0;

  for (const row of complianceRows) {
    eligibleItems += 1;
    const matching = eligible.find(
      (n) =>
        n.domainEntityId === row.assignmentId &&
        n.notificationType === "meal_reminder",
    );
    if (!matching) {
      loggedBefore += 1;
      continue;
    }
    if (row.loggedAt > matching.createdAt) {
      loggedAfter += 1;
    } else {
      loggedBefore += 1;
    }
  }

  for (const row of workoutExecRows) {
    if (!row.completedAt) continue;
    eligibleItems += 1;
    const matching = eligible.find(
      (n) =>
        n.domainEntityId === row.assignmentId &&
        n.notificationType === "workout_reminder",
    );
    if (!matching) {
      loggedBefore += 1;
      continue;
    }
    if (row.completedAt > matching.createdAt) {
      loggedAfter += 1;
    } else {
      loggedBefore += 1;
    }
  }

  for (const row of checkinRows) {
    if (!row.submittedAt) continue;
    eligibleItems += 1;
    const matching = eligible.find(
      (n) =>
        n.domainEntityId === row.id && n.notificationType === "checkin_reminder",
    );
    if (!matching) {
      loggedBefore += 1;
      continue;
    }
    if (row.submittedAt > matching.createdAt) {
      loggedAfter += 1;
    } else {
      loggedBefore += 1;
    }
  }

  const itemCount = Math.max(eligibleItems, eligible.length);
  const beforeRatio = itemCount > 0 ? loggedBefore / itemCount : 0;

  const consecutiveMisses = countConsecutiveMisses(eligible, {
    complianceRows,
    workoutExecRows,
    checkinRows,
  });

  let label: ResponsivenessLabel = "responds";
  if (beforeRatio >= 0.7 && loggedBefore >= 1) {
    label = "logs_on_own";
  } else if (consecutiveMisses >= 3) {
    label = "often_misses";
  } else if (loggedAfter >= loggedBefore && loggedAfter > 0) {
    label = "responds";
  }

  return {
    label,
    counts: { sent, opened, loggedAfter, loggedBefore },
    categories,
  };
}

function countConsecutiveMisses(
  reminders: Array<(typeof notifications.$inferSelect)>,
  logs: {
    complianceRows: Array<(typeof mealCompliance.$inferSelect)>;
    workoutExecRows: Array<(typeof workoutExecutions.$inferSelect)>;
    checkinRows: Array<(typeof checkins.$inferSelect)>;
  },
): number {
  const sorted = [...reminders]
    .filter((r) => r.state !== "suppressed")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let maxStreak = 0;
  let streak = 0;
  for (const reminder of sorted) {
    const loggedWithin2h = logWithinTwoHours(reminder, logs);
    if (!loggedWithin2h) {
      streak += 1;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 0;
    }
  }
  return maxStreak;
}

function logWithinTwoHours(
  reminder: (typeof notifications.$inferSelect),
  logs: {
    complianceRows: Array<(typeof mealCompliance.$inferSelect)>;
    workoutExecRows: Array<(typeof workoutExecutions.$inferSelect)>;
    checkinRows: Array<(typeof checkins.$inferSelect)>;
  },
): boolean {
  const deadline = Date.parse(reminder.createdAt) + TWO_HOURS_MS;
  if (reminder.notificationType === "meal_reminder") {
    const row = logs.complianceRows.find(
      (r) => r.assignmentId === reminder.domainEntityId,
    );
    return row ? Date.parse(row.loggedAt) <= deadline : false;
  }
  if (reminder.notificationType === "workout_reminder") {
    const row = logs.workoutExecRows.find(
      (r) => r.assignmentId === reminder.domainEntityId,
    );
    return row?.completedAt ? Date.parse(row.completedAt) <= deadline : false;
  }
  if (reminder.notificationType === "checkin_reminder") {
    const row = logs.checkinRows.find((r) => r.id === reminder.domainEntityId);
    return row?.submittedAt ? Date.parse(row.submittedAt) <= deadline : false;
  }
  return false;
}

function buildCategories(input: {
  reminderRows: Array<(typeof notifications.$inferSelect)>;
  complianceRows: Array<(typeof mealCompliance.$inferSelect)>;
  workoutExecRows: Array<(typeof workoutExecutions.$inferSelect)>;
  checkinRows: Array<(typeof checkins.$inferSelect)>;
}): ResponsivenessResponse["categories"] {
  const { complianceRows, workoutExecRows, checkinRows } = input;
  const byType = (type: ReminderType) =>
    input.reminderRows.filter((r) => r.notificationType === type);

  const mealRows = byType("meal_reminder");
  const workoutRows = byType("workout_reminder");
  const checkinReminderRows = byType("checkin_reminder");

  return {
    workouts: categoryFromReminders(workoutRows, (reminder) => {
      const exec = workoutExecRows.find(
        (r) => r.assignmentId === reminder.domainEntityId,
      );
      if (!exec?.completedAt) return "none";
      return exec.completedAt > reminder.createdAt ? "after" : "own";
    }),
    meals: categoryFromReminders(mealRows, (reminder) => {
      const row = complianceRows.find(
        (r) => r.assignmentId === reminder.domainEntityId,
      );
      if (!row) return "none";
      return row.loggedAt > reminder.createdAt ? "after" : "own";
    }),
    checkins: categoryFromReminders(checkinReminderRows, (reminder) => {
      const row = checkinRows.find((r) => r.id === reminder.domainEntityId);
      if (!row?.submittedAt) return "none";
      return row.submittedAt > reminder.createdAt ? "after" : "own";
    }),
  };
}

function categoryFromReminders(
  rows: Array<(typeof notifications.$inferSelect)>,
  classify: (
    reminder: (typeof notifications.$inferSelect),
  ) => "after" | "own" | "none",
): ResponsivenessCategoryCounts {
  if (rows.length === 0) return emptyCategory();
  const suppressed = rows.filter((r) => r.state === "suppressed").length;
  const active = rows.filter((r) => r.state !== "suppressed");
  let loggedAfter = 0;
  let loggedOnOwn = 0;
  let notLogged = 0;
  for (const reminder of active) {
    const outcome = classify(reminder);
    if (outcome === "after") loggedAfter += 1;
    else if (outcome === "own") loggedOnOwn += 1;
    else notLogged += 1;
  }
  return {
    sent: active.length,
    opened: openedCount(active),
    loggedAfter,
    loggedOnOwn,
    notLogged,
    suppressed,
  };
}

export async function deriveReengagementCandidates(
  db: Db,
  input: {
    relationships: Array<(typeof coachingRelationships.$inferSelect)>;
    nowIso: string;
  },
) {
  const active = input.relationships.filter((r) => r.status === "active");
  if (active.length === 0) return [];

  const since48h = new Date(
    Date.parse(input.nowIso) - 2 * 86_400_000,
  ).toISOString();

  // TWL-2: one statement for every active client's profile name, sign-in mobile,
  // "any log in the last 48 h" flag and 48 h reminder count (was 2 + 2 per client).
  // Scoped by the trainer ids of the relationships passed in (not by an id list,
  // so D1's bound-parameter limit never applies); rows are then matched back to
  // exactly those relationships, so only the caller's own clients are read.
  const trainerIds = [...new Set(active.map((r) => r.trainerUserId))];
  const rows = await db
    .select({
      relationshipId: coachingRelationships.id,
      displayName: traineeProfiles.displayName,
      mobileE164: userIdentities.mobileE164,
      hasRecentLog: sql<number>`exists (select 1 from ${mealCompliance} where ${mealCompliance.coachingRelationshipId} = ${coachingRelationships.id} and ${mealCompliance.loggedAt} >= ${since48h})`,
      recentReminderCount: sql<number>`(select count(*) from ${notifications} where ${notifications.coachingRelationshipId} = ${coachingRelationships.id} and ${notifications.createdAt} >= ${since48h})`,
    })
    .from(coachingRelationships)
    .leftJoin(
      traineeProfiles,
      eq(traineeProfiles.userId, coachingRelationships.traineeUserId),
    )
    .leftJoin(
      userIdentities,
      eq(userIdentities.userId, coachingRelationships.traineeUserId),
    )
    .where(
      and(
        inArray(coachingRelationships.trainerUserId, trainerIds),
        eq(coachingRelationships.status, "active"),
      ),
    );
  const facts = new Map(rows.map((row) => [row.relationshipId, row]));

  const items = [];
  for (const rel of active) {
    const fact = facts.get(rel.id);
    if (!fact) continue;
    if (Number(fact.hasRecentLog) > 0) continue;
    if (Number(fact.recentReminderCount) < 3) continue;

    // Z9-18: the trainer-set phone and name first; the draft goes to that phone.
    const clientWhatsappE164 = resolveClientWhatsappE164(
      rel,
      fact.mobileE164,
    );
    const waMeUrl = clientWhatsappE164
      ? whatsappHref({
          phoneE164: clientWhatsappE164,
          draftText:
            "Hi — checking in on your FitBud plan. Reply when you can log today.",
        })
      : "https://wa.me/";
    items.push({
      relationshipId: rel.id,
      traineeDisplayName:
        resolveClientDisplayName(rel, fact.displayName) ??
        "Client",
      waMeUrl,
      clientWhatsappE164,
    });
  }
  return items;
}
