import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { HistoryItem, HistoryItemKind } from "@fitbud/contracts";
import {
  compareHistoryItemsNewestFirst,
  isHistoryItemAfterCursor,
  labelFor,
  sentenceCaseEnum,
} from "@fitbud/core";
import type { createDb } from "../db/client";
import {
  checkinReviews,
  checkins,
  coachingConfigurations,
  exceptions,
  interventions,
  onboardingFormResponses,
  subscriptionVersions,
  mealAssignments,
  mealCompliance,
  measurements,
  mediaAssets,
  onboardingReviews,
  planVersions,
  plans,
  progressEntries,
  trainerNotes,
  workoutAssignments,
  workoutExecutions,
} from "../db/schema";
import { readableInterventionSummary } from "./intervention-summary";
import { buildPage } from "../lib/cursor";

type Db = ReturnType<typeof createDb>;

const SOURCE_FETCH_LIMIT = 100;

export type HistoryReadFilter = {
  /** Only these kinds; every kind when omitted. */
  kinds?: readonly HistoryItemKind[];
  occurredFrom?: string;
  occurredTo?: string;
};

type SourceQuery = readonly [HistoryItemKind, PromiseLike<unknown>];

/**
 * Runs every history source in one D1 round trip (`db.batch`). A source the
 * `kinds` filter excludes is not sent and yields `[]`.
 *
 * Joined sources alias the joined table's columns (`.as(...)`): D1 batch
 * results are mapped by position over object values, so two result columns
 * with the same SQL name would collapse.
 */
async function batchSources<T extends readonly SourceQuery[]>(
  db: Db,
  kinds: readonly HistoryItemKind[] | undefined,
  sources: T,
): Promise<{ [K in keyof T]: Awaited<T[K][1]> }> {
  const wanted = sources.filter(([sourceKind]) => !kinds || kinds.includes(sourceKind));
  const results =
    wanted.length > 0
      ? await db.batch(
          wanted.map(([, query]) => query) as unknown as [
            BatchItem<"sqlite">,
            ...BatchItem<"sqlite">[],
          ],
        )
      : [];
  const byKind = new Map<HistoryItemKind, unknown>(
    wanted.map(([sourceKind], i) => [sourceKind, results[i]]),
  );
  return sources.map(([sourceKind]) => byKind.get(sourceKind) ?? []) as {
    [K in keyof T]: Awaited<T[K][1]>;
  };
}

/** Date bounds applied inside each source query, before that source's row cap. */
function occurredBounds(
  expression: SQL,
  filter: HistoryReadFilter | undefined,
): SQL[] {
  const bounds: SQL[] = [];
  if (filter?.occurredFrom) {
    bounds.push(sql`${expression} >= ${filter.occurredFrom}`);
  }
  if (filter?.occurredTo) {
    bounds.push(sql`${expression} <= ${filter.occurredTo}`);
  }
  return bounds;
}

/**
 * Assembles a readable chronological history projection from domain tables.
 * Intentionally omits drafts, pending uploads, and note-kind intervention
 * duplicates so the list is longitudinal coaching context rather than a dump.
 */
export async function assembleRelationshipHistory(
  db: Db,
  relationshipId: string,
  options: {
    limit: number;
    cursor: { k: string; id: string } | null;
    filter?: HistoryReadFilter;
  },
): Promise<{ items: HistoryItem[]; nextCursor: string | null }> {
  const items: HistoryItem[] = [];
  const filter = options.filter;

  const [
    onboardingRows,
    subscriptionRows,
    reviewRows,
    configRows,
    planVersionRows,
    workoutRows,
    mealRows,
    checkinRows,
    checkinReviewRows,
    measurementRows,
    progressEntryRows,
    photoRows,
    exceptionRows,
    noteRows,
    interventionRows,
  ] = await batchSources(db, filter?.kinds, [
    [
      "onboarding_submitted",
      db
        .select()
        .from(onboardingFormResponses)
        .where(
          and(
            eq(onboardingFormResponses.coachingRelationshipId, relationshipId),
            eq(onboardingFormResponses.status, "submitted"),
            ...occurredBounds(
              sql`${onboardingFormResponses.submittedAt}`,
              filter,
            ),
          ),
        )
        .orderBy(desc(onboardingFormResponses.submittedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "subscription_revision",
      db
        .select()
        .from(subscriptionVersions)
        .where(
          and(
            eq(subscriptionVersions.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${subscriptionVersions.createdAt}`, filter),
          ),
        )
        .orderBy(desc(subscriptionVersions.createdAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "onboarding_reviewed",
      db
        .select()
        .from(onboardingReviews)
        .where(
          and(
            eq(onboardingReviews.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${onboardingReviews.createdAt}`, filter),
          ),
        )
        .orderBy(desc(onboardingReviews.createdAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "configuration_activated",
      db
        .select()
        .from(coachingConfigurations)
        .where(
          and(
            eq(coachingConfigurations.coachingRelationshipId, relationshipId),
            isNotNull(coachingConfigurations.activatedAt),
            ...occurredBounds(
              sql`${coachingConfigurations.activatedAt}`,
              filter,
            ),
          ),
        )
        .orderBy(desc(coachingConfigurations.activatedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "plan_version",
      db
        .select({
          version: planVersions,
          planTitle: sql<string>`${plans.title}`.as("history_plan_title"),
        })
        .from(planVersions)
        .innerJoin(plans, eq(planVersions.planId, plans.id))
        .where(
          and(
            eq(plans.coachingRelationshipId, relationshipId),
            inArray(planVersions.status, [
              "published",
              "scheduled",
              "effective",
              "superseded",
            ]),
            ...occurredBounds(
              sql`coalesce(${planVersions.publishedAt}, ${planVersions.effectiveFrom}, ${planVersions.updatedAt})`,
              filter,
            ),
          ),
        )
        .orderBy(desc(planVersions.updatedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "workout_execution",
      db
        .select({
          execution: workoutExecutions,
          workoutDayName: sql<string>`${workoutAssignments.workoutDayName}`.as(
            "history_workout_day_name",
          ),
          localDate: sql<string>`${workoutAssignments.localDate}`.as(
            "history_workout_local_date",
          ),
        })
        .from(workoutExecutions)
        .innerJoin(
          workoutAssignments,
          eq(workoutExecutions.assignmentId, workoutAssignments.id),
        )
        .where(
          and(
            eq(workoutExecutions.coachingRelationshipId, relationshipId),
            inArray(workoutExecutions.status, [
              "completed",
              "modified",
              "skipped",
            ]),
            ...occurredBounds(
              sql`coalesce(${workoutExecutions.completedAt}, ${workoutExecutions.startedAt})`,
              filter,
            ),
          ),
        )
        .orderBy(desc(workoutExecutions.completedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "meal_compliance",
      db
        .select({
          compliance: mealCompliance,
          mealName: sql<string>`${mealAssignments.mealName}`.as(
            "history_meal_name",
          ),
          localDate: sql<string>`${mealAssignments.localDate}`.as(
            "history_meal_local_date",
          ),
        })
        .from(mealCompliance)
        .innerJoin(
          mealAssignments,
          eq(mealCompliance.assignmentId, mealAssignments.id),
        )
        .where(
          and(
            eq(mealCompliance.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${mealCompliance.loggedAt}`, filter),
          ),
        )
        .orderBy(desc(mealCompliance.loggedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "checkin_submitted",
      db
        .select()
        .from(checkins)
        .where(
          and(
            eq(checkins.coachingRelationshipId, relationshipId),
            eq(checkins.recordStatus, "submitted"),
            ...occurredBounds(sql`${checkins.submittedAt}`, filter),
          ),
        )
        .orderBy(desc(checkins.submittedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "checkin_reviewed",
      db
        .select()
        .from(checkinReviews)
        .where(
          and(
            eq(checkinReviews.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${checkinReviews.createdAt}`, filter),
          ),
        )
        .orderBy(desc(checkinReviews.createdAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "measurement",
      db
        .select()
        .from(measurements)
        .where(
          and(
            eq(measurements.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${measurements.observedAt}`, filter),
          ),
        )
        .orderBy(desc(measurements.observedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "progress_entry",
      db
        .select()
        .from(progressEntries)
        .where(
          and(
            eq(progressEntries.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${progressEntries.observedAt}`, filter),
          ),
        )
        .orderBy(desc(progressEntries.observedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "progress_photo",
      db
        .select()
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.coachingRelationshipId, relationshipId),
            eq(mediaAssets.status, "ready"),
            eq(mediaAssets.mediaType, "progress_photo"),
            ...occurredBounds(
              sql`coalesce(${mediaAssets.uploadedAt}, ${mediaAssets.createdAt})`,
              filter,
            ),
          ),
        )
        .orderBy(desc(mediaAssets.uploadedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "exception",
      db
        .select()
        .from(exceptions)
        .where(
          and(
            eq(exceptions.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${exceptions.detectedAt}`, filter),
          ),
        )
        .orderBy(desc(exceptions.detectedAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "trainer_note",
      db
        .select()
        .from(trainerNotes)
        .where(
          and(
            eq(trainerNotes.coachingRelationshipId, relationshipId),
            ...occurredBounds(sql`${trainerNotes.createdAt}`, filter),
          ),
        )
        .orderBy(desc(trainerNotes.createdAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
    [
      "intervention",
      db
        .select()
        .from(interventions)
        .where(
          and(
            eq(interventions.coachingRelationshipId, relationshipId),
            ne(interventions.kind, "note"),
            ...occurredBounds(sql`${interventions.createdAt}`, filter),
          ),
        )
        .orderBy(desc(interventions.createdAt))
        .limit(SOURCE_FETCH_LIMIT),
    ],
  ] as const);

  for (const row of onboardingRows) {
    if (!row.submittedAt) continue;
    items.push({
      id: row.id,
      kind: "onboarding_submitted",
      occurredAt: row.submittedAt,
      title: "Onboarding submitted",
      summary: "Trainee submitted the onboarding form for review.",
      sourceEntityType: "onboarding_form_response",
      sourceEntityId: row.id,
      status: row.status,
    });
  }

  for (const row of subscriptionRows) {
    items.push({
      id: row.id,
      kind: "subscription_revision",
      occurredAt: row.createdAt,
      title: `Subscription v${row.versionNumber}`,
      summary: `${row.planName} renews ${row.renewsOn} (${sentenceCaseEnum(row.paymentFrequency)}).`,
      sourceEntityType: "subscription_version",
      sourceEntityId: row.id,
      status: String(row.versionNumber),
    });
  }

  for (const row of reviewRows) {
    items.push({
      id: row.id,
      kind: "onboarding_reviewed",
      occurredAt: row.createdAt,
      title: "Onboarding reviewed",
      summary: "Trainer marked the trainee coaching ready.",
      sourceEntityType: "onboarding_review",
      sourceEntityId: row.id,
      status: row.outcome,
    });
  }

  for (const row of configRows) {
    if (!row.activatedAt) continue;
    items.push({
      id: row.id,
      kind: "configuration_activated",
      occurredAt: row.activatedAt,
      title: "Coaching configuration activated",
      summary: row.goalShort
        ? `Active expectations with goal: ${row.goalShort}.`
        : row.goalDescription
          ? `Active expectations with goal: ${row.goalDescription}.`
          : "Active coaching expectations are in effect.",
      sourceEntityType: "coaching_configuration",
      sourceEntityId: row.id,
      status: row.status,
    });
  }

  for (const row of planVersionRows) {
    const occurredAt =
      row.version.publishedAt ??
      row.version.effectiveFrom ??
      row.version.updatedAt;
    const statusLabel = labelFor("plan_version_status", row.version.status);
    items.push({
      id: row.version.id,
      kind: "plan_version",
      occurredAt,
      title: `Plan “${row.planTitle}” v${row.version.versionNumber} ${statusLabel}`,
      summary: `Plan version ${row.version.versionNumber} is ${statusLabel}${
        row.version.creationSource === "adjustment" ? " (adjustment)." : "."
      }`,
      sourceEntityType: "plan_version",
      sourceEntityId: row.version.id,
      status: row.version.status,
    });
  }

  for (const row of workoutRows) {
    const occurredAt = row.execution.completedAt ?? row.execution.startedAt;
    const statusLabel = labelFor(
      "workout_execution_status",
      row.execution.status,
    );
    items.push({
      id: row.execution.id,
      kind: "workout_execution",
      occurredAt,
      title: `Workout ${statusLabel}`,
      summary: `${row.workoutDayName} on ${row.localDate} was ${statusLabel}.`,
      sourceEntityType: "workout_execution",
      sourceEntityId: row.execution.id,
      status: row.execution.status,
    });
  }

  for (const row of mealRows) {
    const statusLabel = labelFor(
      "meal_compliance_outcome",
      row.compliance.outcome,
    );
    const deviation = row.compliance.deviationKind
      ? ` (${labelFor("meal_deviation_kind", row.compliance.deviationKind)})`
      : "";
    items.push({
      id: row.compliance.id,
      kind: "meal_compliance",
      occurredAt: row.compliance.loggedAt,
      title: `Meal ${statusLabel}`,
      summary: `${row.mealName} on ${row.localDate} was ${statusLabel}${deviation}.`,
      sourceEntityType: "meal_compliance",
      sourceEntityId: row.compliance.id,
      status: row.compliance.outcome,
    });
  }

  for (const row of checkinRows) {
    if (!row.submittedAt) continue;
    items.push({
      id: row.id,
      kind: "checkin_submitted",
      occurredAt: row.submittedAt,
      title: "Check-in submitted",
      summary: `Check-in for ${row.localDate} was submitted.`,
      sourceEntityType: "checkin",
      sourceEntityId: row.id,
      status: row.recordStatus,
    });
  }

  for (const row of checkinReviewRows) {
    items.push({
      id: row.id,
      kind: "checkin_reviewed",
      occurredAt: row.createdAt,
      title: "Check-in reviewed",
      summary: `Trainer recorded review outcome: ${labelFor("checkin_review_outcome", row.outcome)}.`,
      sourceEntityType: "checkin_review",
      sourceEntityId: row.id,
      status: row.outcome,
      checkinId: row.checkinId,
    });
  }

  for (const row of measurementRows) {
    items.push({
      id: row.id,
      kind: "measurement",
      occurredAt: row.observedAt,
      title: `Measurement · ${labelFor("measurement_type", row.type)}`,
      summary: `${row.value} ${row.unit} recorded (${labelFor("measurement_source", row.source)}).`,
      sourceEntityType: "measurement",
      sourceEntityId: row.id,
      status: null,
    });
  }

  for (const row of progressEntryRows) {
    items.push({
      id: row.id,
      kind: "progress_entry",
      occurredAt: row.observedAt,
      title:
        row.title?.trim() ||
        `Progress · ${labelFor("progress_entry_type", row.entryType)}`,
      summary:
        row.body?.trim() ||
        `Progress entry (${labelFor("progress_entry_type", row.entryType)}).`,
      sourceEntityType: "progress_entry",
      sourceEntityId: row.id,
      status: row.entryType,
    });
  }

  for (const row of photoRows) {
    const occurredAt = row.uploadedAt ?? row.createdAt;
    items.push({
      id: row.id,
      kind: "progress_photo",
      occurredAt,
      title: "Progress photo uploaded",
      summary: "A progress photo is on file for this client.",
      sourceEntityType: "media_asset",
      sourceEntityId: row.id,
      status: row.status,
    });
  }

  for (const row of exceptionRows) {
    items.push({
      id: row.id,
      kind: "exception",
      occurredAt: row.detectedAt,
      title: `Exception · ${labelFor("exception_type", row.type)}`,
      summary: `${row.summary} (status: ${labelFor("exception_status", row.status)}).`,
      sourceEntityType: "exception",
      sourceEntityId: row.id,
      status: row.status,
    });
  }

  for (const row of noteRows) {
    const preview =
      row.body.length > 160 ? `${row.body.slice(0, 157)}…` : row.body;
    items.push({
      id: row.id,
      kind: "trainer_note",
      occurredAt: row.createdAt,
      title: "Trainer note",
      summary: preview,
      sourceEntityType: "trainer_note",
      sourceEntityId: row.id,
      status: null,
    });
  }

  for (const row of interventionRows) {
    items.push({
      id: row.id,
      kind: "intervention",
      occurredAt: row.createdAt,
      title: `Intervention · ${labelFor("intervention_kind", row.kind)}`,
      summary: readableInterventionSummary(row),
      sourceEntityType: "intervention",
      sourceEntityId: row.id,
      status: row.kind,
    });
  }

  items.sort(compareHistoryItemsNewestFirst);

  const filtered = options.cursor
    ? items.filter((item) => isHistoryItemAfterCursor(item, options.cursor!))
    : items;

  return buildPage(filtered, options.limit, (item) => item.occurredAt);
}
