import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type {
  DietAdjustmentScope,
  PlanContent,
} from "@fitbud/contracts";
import {
  addDaysToLocalDate,
  clipInclusiveLocalRange,
  formatLocalDate,
  localDatesInRange,
  mealsOnDates,
  mealWindowForLocalDate,
  resolveAssignmentWindow,
  resolveMealPhotoRequired,
  supersedeFromLocalDate,
  workoutSchedulesMatch,
  workoutSessionsOnDates,
  workoutWindowForLocalDate,
  type AssignmentWindowMode,
} from "@fitbud/core";
import type { createDb } from "../db/client";
import {
  coachingConfigurations,
  coachingRelationships,
  mealAssignments,
  mealCompliance,
  nutritionExpectations,
  planAssignmentPolicies,
  plans,
  planVersions,
  users,
  workoutAssignments,
  workoutExecutions,
  workoutExpectations,
} from "../db/schema";
import { parsePlanContentJson } from "./mappers";
import { createId } from "../lib/crypto";
import { writeStructuredLog } from "../lib/log";

type Db = ReturnType<typeof createDb>;
type PlanVersionRow = typeof planVersions.$inferSelect;
type WorkoutAssignmentRow = typeof workoutAssignments.$inferSelect;
type MealAssignmentRow = typeof mealAssignments.$inferSelect;

export type AssignmentPolicy = {
  planVersionId: string;
  dietAdjustmentScope: DietAdjustmentScope | null;
  dietScopeLocalDate: string | null;
  futureMealPlanVersionId: string | null;
  consistencyAckFingerprint: string | null;
};

function effectiveLocalBounds(
  version: PlanVersionRow,
  timeZone: string,
): { fromDate: string | null; toDate: string | null } {
  return {
    fromDate: version.effectiveFrom
      ? formatLocalDate(new Date(version.effectiveFrom), timeZone)
      : null,
    toDate: version.effectiveTo
      ? formatLocalDate(new Date(version.effectiveTo), timeZone)
      : null,
  };
}

export async function loadTraineeTimezone(
  db: Db,
  traineeUserId: string,
): Promise<string> {
  const rows = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, traineeUserId))
    .limit(1);
  return rows[0]?.timezone ?? "UTC";
}

export function resolveGenerationRange(input: {
  window?: AssignmentWindowMode;
  today: string;
  fromDate?: string;
  toDate?: string;
  version: PlanVersionRow;
  timeZone: string;
}): { ok: true; dates: string[] } | { ok: false; message: string } {
  const resolved = resolveAssignmentWindow(input);
  if (!resolved.ok) return resolved;
  const clipped = clipInclusiveLocalRange(
    resolved.range,
    effectiveLocalBounds(input.version, input.timeZone),
  );
  if (!clipped) return { ok: true, dates: [] };
  return { ok: true, dates: localDatesInRange(clipped) };
}

export async function saveAssignmentPolicy(
  db: Db,
  policy: AssignmentPolicy,
): Promise<void> {
  const existing = await db
    .select()
    .from(planAssignmentPolicies)
    .where(eq(planAssignmentPolicies.planVersionId, policy.planVersionId))
    .limit(1);
  if (existing[0]) {
    await db
      .update(planAssignmentPolicies)
      .set({
        dietAdjustmentScope: policy.dietAdjustmentScope,
        dietScopeLocalDate: policy.dietScopeLocalDate,
        futureMealPlanVersionId: policy.futureMealPlanVersionId,
        consistencyAckFingerprint: policy.consistencyAckFingerprint,
      })
      .where(eq(planAssignmentPolicies.planVersionId, policy.planVersionId));
    return;
  }
  await db.insert(planAssignmentPolicies).values(policy);
}

export async function loadAssignmentPolicy(
  db: Db,
  planVersionId: string,
): Promise<AssignmentPolicy | null> {
  const rows = await db
    .select()
    .from(planAssignmentPolicies)
    .where(eq(planAssignmentPolicies.planVersionId, planVersionId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    planVersionId: row.planVersionId,
    dietAdjustmentScope: row.dietAdjustmentScope,
    dietScopeLocalDate: row.dietScopeLocalDate,
    futureMealPlanVersionId: row.futureMealPlanVersionId,
    consistencyAckFingerprint: row.consistencyAckFingerprint,
  };
}

const WORKOUT_INSERT_CHUNK = 6;

type WorkoutAssignmentInput = {
  relationshipId: string;
  planId: string;
  planVersionId: string;
  content: PlanContent;
  timeZone: string;
  completionWindowHours: number;
  dates: readonly string[];
  now: string;
};

/** A write that can run on its own (`await`) or inside one `db.batch`. */
export type ScheduleWrite = BatchItem<"sqlite">;

/**
 * Planned schedule writes: the statements (not yet run, so a caller can put
 * them in one D1 batch with other writes) and the rows they touch.
 */
export type PlannedAssignmentWrites<Row> = {
  statements: ScheduleWrite[];
  /** Superseded rows of the same plan version that the statements re-open. */
  revived: Row[];
  /** New rows the statements insert. */
  inserted: Row[];
};

async function runSequentially(statements: readonly ScheduleWrite[]): Promise<void> {
  for (const statement of statements) {
    await statement;
  }
}

/**
 * Plans the workout rows for `dates` without writing. Reads happen now; running
 * the returned statements in order is what insertWorkoutAssignments does.
 */
export async function planWorkoutAssignments(
  db: Db,
  input: WorkoutAssignmentInput,
): Promise<PlannedAssignmentWrites<WorkoutAssignmentRow>> {
  if (input.dates.length === 0) {
    return { statements: [], revived: [], inserted: [] };
  }
  const sortedDates = [...input.dates].sort();
  const minDate = sortedDates[0]!;
  const maxDate = sortedDates[sortedDates.length - 1]!;
  const statements: ScheduleWrite[] = [];
  const toRevive = await db
    .select()
    .from(workoutAssignments)
    .where(
      and(
        eq(workoutAssignments.coachingRelationshipId, input.relationshipId),
        eq(workoutAssignments.planVersionId, input.planVersionId),
        eq(workoutAssignments.scheduleStatus, "superseded"),
        gte(workoutAssignments.localDate, minDate),
        lte(workoutAssignments.localDate, maxDate),
      ),
    );
  if (toRevive.length > 0) {
    statements.push(
      db
        .update(workoutAssignments)
        .set({
          scheduleStatus: "scheduled",
          supersededAt: null,
          supersededByPlanVersionId: null,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(workoutAssignments.coachingRelationshipId, input.relationshipId),
            eq(workoutAssignments.planVersionId, input.planVersionId),
            eq(workoutAssignments.scheduleStatus, "superseded"),
            gte(workoutAssignments.localDate, minDate),
            lte(workoutAssignments.localDate, maxDate),
          ),
        ),
    );
  }
  const revivedIds = new Set(toRevive.map((row) => row.id));

  const existing = await db
    .select({
      id: workoutAssignments.id,
      planVersionId: workoutAssignments.planVersionId,
      workoutDayId: workoutAssignments.workoutDayId,
      localDate: workoutAssignments.localDate,
      scheduleStatus: workoutAssignments.scheduleStatus,
    })
    .from(workoutAssignments)
    .where(
      and(
        eq(workoutAssignments.coachingRelationshipId, input.relationshipId),
        gte(workoutAssignments.localDate, minDate),
        lte(workoutAssignments.localDate, maxDate),
      ),
    );
  // Rows the revive statement re-opens count as scheduled, exactly as they
  // would once the revive has run.
  const scheduled = existing.filter(
    (row) => row.scheduleStatus === "scheduled" || revivedIds.has(row.id),
  );
  const sameVersionKeys = new Set(
    scheduled
      .filter((row) => row.planVersionId === input.planVersionId)
      .map((row) => `${row.workoutDayId}:${row.localDate}`),
  );
  const blockedDates = new Set(
    scheduled
      .filter((row) => row.planVersionId !== input.planVersionId)
      .map((row) => row.localDate),
  );
  const placed = workoutSessionsOnDates(input.content.workoutDays, input.dates);
  const rows: WorkoutAssignmentRow[] = [];
  for (const placement of placed) {
    const key = `${placement.day.id}:${placement.localDate}`;
    if (sameVersionKeys.has(key) || blockedDates.has(placement.localDate)) {
      continue;
    }
    const window = workoutWindowForLocalDate({
      localDate: placement.localDate,
      timeZone: input.timeZone,
      completionWindowHours: input.completionWindowHours,
    });
    rows.push({
      id: createId(),
      coachingRelationshipId: input.relationshipId,
      planId: input.planId,
      planVersionId: input.planVersionId,
      workoutDayId: placement.day.id,
      workoutDayName: placement.day.name,
      workoutDayJson: JSON.stringify(placement.day),
      localDate: placement.localDate,
      windowStartsAt: window.windowStartsAt,
      windowEndsAt: window.windowEndsAt,
      scheduleStatus: "scheduled",
      supersededAt: null,
      supersededByPlanVersionId: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }
  for (let i = 0; i < rows.length; i += WORKOUT_INSERT_CHUNK) {
    const chunk = rows.slice(i, i + WORKOUT_INSERT_CHUNK);
    statements.push(
      db.insert(workoutAssignments).values(chunk).onConflictDoNothing(),
    );
  }
  return { statements, revived: toRevive, inserted: rows };
}

export async function insertWorkoutAssignments(
  db: Db,
  input: WorkoutAssignmentInput,
): Promise<WorkoutAssignmentRow[]> {
  const planned = await planWorkoutAssignments(db, input);
  await runSequentially(planned.statements);
  return [...planned.revived, ...planned.inserted];
}

const MEAL_INSERT_CHUNK = 6;

type MealAssignmentInput = {
  relationshipId: string;
  planId: string;
  planVersionId: string;
  content: PlanContent;
  timeZone: string;
  confirmationWindowHours: number;
  photoRequirement: "none" | "selected_meals" | "all_meals";
  dates: readonly string[];
  now: string;
};

/** Plans the meal rows for `dates` without writing (see planWorkoutAssignments). */
export async function planMealAssignments(
  db: Db,
  input: MealAssignmentInput,
): Promise<PlannedAssignmentWrites<MealAssignmentRow>> {
  if (input.dates.length === 0) {
    return { statements: [], revived: [], inserted: [] };
  }
  const sortedDates = [...input.dates].sort();
  const minDate = sortedDates[0]!;
  const maxDate = sortedDates[sortedDates.length - 1]!;
  const statements: ScheduleWrite[] = [];
  const toRevive = await db
    .select()
    .from(mealAssignments)
    .where(
      and(
        eq(mealAssignments.coachingRelationshipId, input.relationshipId),
        eq(mealAssignments.planVersionId, input.planVersionId),
        eq(mealAssignments.scheduleStatus, "superseded"),
        gte(mealAssignments.localDate, minDate),
        lte(mealAssignments.localDate, maxDate),
      ),
    );
  if (toRevive.length > 0) {
    statements.push(
      db
        .update(mealAssignments)
        .set({
          scheduleStatus: "scheduled",
          supersededAt: null,
          supersededByPlanVersionId: null,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(mealAssignments.coachingRelationshipId, input.relationshipId),
            eq(mealAssignments.planVersionId, input.planVersionId),
            eq(mealAssignments.scheduleStatus, "superseded"),
            gte(mealAssignments.localDate, minDate),
            lte(mealAssignments.localDate, maxDate),
          ),
        ),
    );
  }
  const revivedIds = new Set(toRevive.map((row) => row.id));

  const existing = await db
    .select({
      id: mealAssignments.id,
      planVersionId: mealAssignments.planVersionId,
      mealPrescriptionId: mealAssignments.mealPrescriptionId,
      mealName: mealAssignments.mealName,
      localDate: mealAssignments.localDate,
      scheduleStatus: mealAssignments.scheduleStatus,
    })
    .from(mealAssignments)
    .where(
      and(
        eq(mealAssignments.coachingRelationshipId, input.relationshipId),
        gte(mealAssignments.localDate, minDate),
        lte(mealAssignments.localDate, maxDate),
      ),
    );
  const scheduled = existing.filter(
    (row) => row.scheduleStatus === "scheduled" || revivedIds.has(row.id),
  );
  const sameVersionKeys = new Set(
    scheduled
      .filter((row) => row.planVersionId === input.planVersionId)
      .map((row) => `${row.mealPrescriptionId}:${row.localDate}`),
  );
  // Kept (logged) meals from another version stay scheduled after supersede.
  // Block only that slot (by name+date), not the whole day, so unlogged slots
  // can be recreated from the new version.
  const keptSlotKeys = new Set(
    scheduled
      .filter((row) => row.planVersionId !== input.planVersionId)
      .map((row) => `${row.mealName.trim().toLowerCase()}:${row.localDate}`),
  );
  const placed = mealsOnDates(input.content.mealPrescriptions, input.dates);
  const rows: MealAssignmentRow[] = [];
  for (const placement of placed) {
    const key = `${placement.meal.id}:${placement.localDate}`;
    const slotKey = `${placement.meal.name.trim().toLowerCase()}:${placement.localDate}`;
    if (sameVersionKeys.has(key) || keptSlotKeys.has(slotKey)) {
      continue;
    }
    const window = mealWindowForLocalDate({
      localDate: placement.localDate,
      timeZone: input.timeZone,
      confirmationWindowHours: input.confirmationWindowHours,
      localTime: placement.meal.localTime,
    });
    const photoRequired = resolveMealPhotoRequired({
      photoRequirement: input.photoRequirement,
      prescriptionPhotoRequired: placement.meal.photoRequired,
    });
    rows.push({
      id: createId(),
      coachingRelationshipId: input.relationshipId,
      planId: input.planId,
      planVersionId: input.planVersionId,
      mealPrescriptionId: placement.meal.id,
      mealName: placement.meal.name,
      mealPrescriptionJson: JSON.stringify(placement.meal),
      localDate: placement.localDate,
      windowStartsAt: window.windowStartsAt,
      windowEndsAt: window.windowEndsAt,
      photoRequired,
      scheduleStatus: "scheduled",
      supersededAt: null,
      supersededByPlanVersionId: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }
  for (let i = 0; i < rows.length; i += MEAL_INSERT_CHUNK) {
    const chunk = rows.slice(i, i + MEAL_INSERT_CHUNK);
    statements.push(
      db.insert(mealAssignments).values(chunk).onConflictDoNothing(),
    );
  }
  return { statements, revived: toRevive, inserted: rows };
}

export async function insertMealAssignments(
  db: Db,
  input: MealAssignmentInput,
): Promise<MealAssignmentRow[]> {
  const planned = await planMealAssignments(db, input);
  await runSequentially(planned.statements);
  return [...planned.revived, ...planned.inserted];
}

function dateInSupersedeRange(
  localDate: string,
  range: { fromDate: string; toDate: string | null },
): boolean {
  if (localDate < range.fromDate) return false;
  if (range.toDate && localDate > range.toDate) return false;
  return true;
}

async function supersedeWorkoutRows(
  db: Db,
  input: {
    relationshipId: string;
    previousVersionId: string;
    supersededByPlanVersionId: string;
    range: { fromDate: string; toDate: string | null };
    now: string;
  },
): Promise<void> {
  const conditions = [
    eq(workoutAssignments.coachingRelationshipId, input.relationshipId),
    eq(workoutAssignments.planVersionId, input.previousVersionId),
    eq(workoutAssignments.scheduleStatus, "scheduled"),
    gte(workoutAssignments.localDate, input.range.fromDate),
  ];
  if (input.range.toDate) {
    conditions.push(lte(workoutAssignments.localDate, input.range.toDate));
  }
  const rows = await db
    .select()
    .from(workoutAssignments)
    .where(and(...conditions));
  for (const row of rows) {
    if (!dateInSupersedeRange(row.localDate, input.range)) continue;
    const executions = await db
      .select({ id: workoutExecutions.id })
      .from(workoutExecutions)
      .where(eq(workoutExecutions.assignmentId, row.id))
      .limit(1);
    if (executions[0]) continue;
    await db
      .update(workoutAssignments)
      .set({
        scheduleStatus: "superseded",
        supersededAt: input.now,
        supersededByPlanVersionId: input.supersededByPlanVersionId,
        updatedAt: input.now,
      })
      .where(eq(workoutAssignments.id, row.id));
  }
}

async function supersedeMealRows(
  db: Db,
  input: {
    relationshipId: string;
    previousVersionId: string;
    supersededByPlanVersionId: string;
    range: { fromDate: string; toDate: string | null };
    now: string;
  },
): Promise<void> {
  const conditions = [
    eq(mealAssignments.coachingRelationshipId, input.relationshipId),
    eq(mealAssignments.planVersionId, input.previousVersionId),
    eq(mealAssignments.scheduleStatus, "scheduled"),
    gte(mealAssignments.localDate, input.range.fromDate),
  ];
  if (input.range.toDate) {
    conditions.push(lte(mealAssignments.localDate, input.range.toDate));
  }
  const rows = await db
    .select()
    .from(mealAssignments)
    .where(and(...conditions));
  for (const row of rows) {
    const compliance = await db
      .select({ id: mealCompliance.id })
      .from(mealCompliance)
      .where(eq(mealCompliance.assignmentId, row.id))
      .limit(1);
    if (compliance[0]) continue;
    await db
      .update(mealAssignments)
      .set({
        scheduleStatus: "superseded",
        supersededAt: input.now,
        supersededByPlanVersionId: input.supersededByPlanVersionId,
        updatedAt: input.now,
      })
      .where(eq(mealAssignments.id, row.id));
  }
}

export async function reconcilePublishedPlan(
  db: Db,
  input: {
    relationshipId: string;
    traineeUserId: string;
    newVersion: PlanVersionRow;
    previousVersions: PlanVersionRow[];
    dietScope: DietAdjustmentScope;
    now: string;
  },
): Promise<void> {
  const timeZone = await loadTraineeTimezone(db, input.traineeUserId);
  const today = formatLocalDate(new Date(input.now), timeZone);
  const effectiveLocalDate = input.newVersion.effectiveFrom
    ? formatLocalDate(new Date(input.newVersion.effectiveFrom), timeZone)
    : today;
  const newContent = parsePlanContentJson(input.newVersion.contentJson);
  const previous = [...input.previousVersions].sort(
    (left, right) => right.versionNumber - left.versionNumber,
  )[0];
  const workoutRange = supersedeFromLocalDate({
    scope: "today_onward",
    today,
    effectiveLocalDate,
  });
  const mealRange = supersedeFromLocalDate({
    scope: input.dietScope,
    today,
    effectiveLocalDate,
  });

  const previousPolicy = previous
    ? await loadAssignmentPolicy(db, previous.id)
    : null;

  if (previous) {
    const previousContent = parsePlanContentJson(previous.contentJson);
    if (!workoutSchedulesMatch(previousContent.workoutDays, newContent.workoutDays)) {
      await supersedeWorkoutRows(db, {
        relationshipId: input.relationshipId,
        previousVersionId: previous.id,
        supersededByPlanVersionId: input.newVersion.id,
        range: workoutRange,
        now: input.now,
      });
    }
    if (
      previousContent.mealPrescriptions.length > 0 ||
      newContent.mealPrescriptions.length > 0
    ) {
      await supersedeMealRows(db, {
        relationshipId: input.relationshipId,
        previousVersionId: previous.id,
        supersededByPlanVersionId: input.newVersion.id,
        range: mealRange,
        now: input.now,
      });
      if (
        input.dietScope === "today_onward" &&
        previousPolicy?.futureMealPlanVersionId &&
        previousPolicy.futureMealPlanVersionId !== previous.id
      ) {
        await supersedeMealRows(db, {
          relationshipId: input.relationshipId,
          previousVersionId: previousPolicy.futureMealPlanVersionId,
          supersededByPlanVersionId: input.newVersion.id,
          range: mealRange,
          now: input.now,
        });
      }
    }
  }

  const existing = await loadAssignmentPolicy(db, input.newVersion.id);
  await saveAssignmentPolicy(db, {
    planVersionId: input.newVersion.id,
    dietAdjustmentScope: input.dietScope,
    dietScopeLocalDate: today,
    futureMealPlanVersionId:
      input.dietScope === "today_only"
        ? (previousPolicy?.futureMealPlanVersionId ?? previous?.id ?? null)
        : null,
    consistencyAckFingerprint: existing?.consistencyAckFingerprint ?? null,
  });
}

async function loadActiveWorkoutHours(
  db: Db,
  relationshipId: string,
): Promise<number | null> {
  const rows = await db
    .select({ hours: workoutExpectations.completionWindowHours })
    .from(coachingConfigurations)
    .innerJoin(
      workoutExpectations,
      eq(workoutExpectations.coachingConfigurationId, coachingConfigurations.id),
    )
    .where(
      and(
        eq(coachingConfigurations.coachingRelationshipId, relationshipId),
        eq(coachingConfigurations.status, "active"),
      ),
    )
    .limit(1);
  return rows[0]?.hours ?? null;
}

export async function loadActiveNutrition(
  db: Db,
  relationshipId: string,
): Promise<{
  confirmationWindowHours: number;
  photoRequirement: "none" | "selected_meals" | "all_meals";
} | null> {
  const rows = await db
    .select({
      confirmationWindowHours: nutritionExpectations.confirmationWindowHours,
      photoRequirement: nutritionExpectations.photoRequirement,
    })
    .from(coachingConfigurations)
    .innerJoin(
      nutritionExpectations,
      eq(nutritionExpectations.coachingConfigurationId, coachingConfigurations.id),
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

export async function replenishRollingHorizons(
  db: Db,
  now: string,
): Promise<{ relationships: number; workoutsCreated: number; mealsCreated: number }> {
  const relationships = await db
    .select()
    .from(coachingRelationships)
    .where(eq(coachingRelationships.status, "active"));
  let workoutsCreated = 0;
  let mealsCreated = 0;
  for (const relationship of relationships) {
    try {
      const created = await replenishRelationship(db, relationship.id, relationship.traineeUserId, now);
      workoutsCreated += created.workoutsCreated;
      mealsCreated += created.mealsCreated;
    } catch (error) {
      writeStructuredLog({
        level: "error",
        message: "Assignment replenishment failed for a relationship",
        relationshipId: relationship.id,
        errorName: error instanceof Error ? error.name : "Error",
      });
    }
  }
  return {
    relationships: relationships.length,
    workoutsCreated,
    mealsCreated,
  };
}

async function loadEffectiveVersion(db: Db, relationshipId: string) {
  const rows = await db
    .select({ plan: plans, version: planVersions })
    .from(plans)
    .innerJoin(planVersions, eq(planVersions.planId, plans.id))
    .where(
      and(
        eq(plans.coachingRelationshipId, relationshipId),
        eq(planVersions.status, "effective"),
      ),
    )
    .orderBy(desc(planVersions.effectiveFrom), desc(planVersions.versionNumber))
    .limit(1);
  return rows[0] ?? null;
}

/** Expectation values the schedule is built from (the active configuration's). */
export type ScheduleExpectations = {
  completionWindowHours: number | null;
  nutrition: {
    confirmationWindowHours: number;
    photoRequirement: "none" | "selected_meals" | "all_meals";
  } | null;
};

type PlannedReplenishment = {
  statements: ScheduleWrite[];
  workoutsCreated: number;
  mealsCreated: number;
  revivedWorkouts: WorkoutAssignmentRow[];
  revivedMeals: MealAssignmentRow[];
};

const EMPTY_REPLENISHMENT: PlannedReplenishment = {
  statements: [],
  workoutsCreated: 0,
  mealsCreated: 0,
  revivedWorkouts: [],
  revivedMeals: [],
};

/**
 * Plans the rolling 7-day horizon for one relationship without writing.
 * `expectations` defaults to the active configuration; Activate passes the
 * draft's values because the draft only becomes active in the same batch.
 * `fromDate` (trainee-local) skips earlier days.
 */
async function planRelationshipReplenishment(
  db: Db,
  input: {
    relationshipId: string;
    traineeUserId: string;
    now: string;
    fromDate?: string;
    expectations?: ScheduleExpectations;
  },
): Promise<PlannedReplenishment> {
  const { relationshipId, now } = input;
  const effective = await loadEffectiveVersion(db, relationshipId);
  if (!effective) return EMPTY_REPLENISHMENT;
  const timeZone = await loadTraineeTimezone(db, input.traineeUserId);
  const today = formatLocalDate(new Date(now), timeZone);
  const horizon = resolveAssignmentWindow({ window: "next_7_days", today });
  if (!horizon.ok) return EMPTY_REPLENISHMENT;
  const clipped = clipInclusiveLocalRange(
    horizon.range,
    effectiveLocalBounds(effective.version, timeZone),
  );
  if (!clipped) return EMPTY_REPLENISHMENT;
  const dates = localDatesInRange(clipped).filter(
    (date) => !input.fromDate || date >= input.fromDate,
  );
  if (dates.length === 0) return EMPTY_REPLENISHMENT;
  const content = parsePlanContentJson(effective.version.contentJson);
  const planned: PlannedReplenishment = {
    statements: [],
    workoutsCreated: 0,
    mealsCreated: 0,
    revivedWorkouts: [],
    revivedMeals: [],
  };
  const addWorkouts = (writes: PlannedAssignmentWrites<WorkoutAssignmentRow>) => {
    planned.statements.push(...writes.statements);
    planned.revivedWorkouts.push(...writes.revived);
    planned.workoutsCreated += writes.revived.length + writes.inserted.length;
  };
  const addMeals = (writes: PlannedAssignmentWrites<MealAssignmentRow>) => {
    planned.statements.push(...writes.statements);
    planned.revivedMeals.push(...writes.revived);
    planned.mealsCreated += writes.revived.length + writes.inserted.length;
  };

  const hours = input.expectations
    ? input.expectations.completionWindowHours
    : await loadActiveWorkoutHours(db, relationshipId);
  if (hours != null && content.workoutDays.length > 0) {
    addWorkouts(
      await planWorkoutAssignments(db, {
        relationshipId,
        planId: effective.plan.id,
        planVersionId: effective.version.id,
        content,
        timeZone,
        completionWindowHours: hours,
        dates,
        now,
      }),
    );
  }
  const nutrition = input.expectations
    ? input.expectations.nutrition
    : await loadActiveNutrition(db, relationshipId);
  if (nutrition && content.mealPrescriptions.length > 0) {
    const policy = await loadAssignmentPolicy(db, effective.version.id);
    if (
      policy?.dietAdjustmentScope === "today_only" &&
      policy.dietScopeLocalDate &&
      policy.futureMealPlanVersionId
    ) {
      const todayDates = dates.filter((date) => date === policy.dietScopeLocalDate);
      const futureDates = dates.filter((date) => date > policy.dietScopeLocalDate!);
      if (todayDates.length > 0) {
        addMeals(
          await planMealAssignments(db, {
            relationshipId,
            planId: effective.plan.id,
            planVersionId: effective.version.id,
            content,
            timeZone,
            confirmationWindowHours: nutrition.confirmationWindowHours,
            photoRequirement: nutrition.photoRequirement,
            dates: todayDates,
            now,
          }),
        );
      }
      if (futureDates.length > 0) {
        const previousRows = await db
          .select()
          .from(planVersions)
          .where(eq(planVersions.id, policy.futureMealPlanVersionId))
          .limit(1);
        const previous = previousRows[0];
        if (previous) {
          const previousContent = parsePlanContentJson(previous.contentJson);
          addMeals(
            await planMealAssignments(db, {
              relationshipId,
              planId: effective.plan.id,
              planVersionId: previous.id,
              content: previousContent,
              timeZone,
              confirmationWindowHours: nutrition.confirmationWindowHours,
              photoRequirement: nutrition.photoRequirement,
              dates: futureDates,
              now,
            }),
          );
        }
      }
    } else {
      addMeals(
        await planMealAssignments(db, {
          relationshipId,
          planId: effective.plan.id,
          planVersionId: effective.version.id,
          content,
          timeZone,
          confirmationWindowHours: nutrition.confirmationWindowHours,
          photoRequirement: nutrition.photoRequirement,
          dates,
          now,
        }),
      );
    }
  }
  return planned;
}

/** Fill the rolling assignment horizon for one relationship from its active configuration. */
export async function replenishRelationship(
  db: Db,
  relationshipId: string,
  traineeUserId: string,
  now: string,
): Promise<{ workoutsCreated: number; mealsCreated: number }> {
  const planned = await planRelationshipReplenishment(db, {
    relationshipId,
    traineeUserId,
    now,
  });
  await runSequentially(planned.statements);
  return {
    workoutsCreated: planned.workoutsCreated,
    mealsCreated: planned.mealsCreated,
  };
}

export function prescriptionLocalTime(mealPrescriptionJson: string): string | null {
  try {
    const parsed = JSON.parse(mealPrescriptionJson) as { localTime?: unknown };
    return typeof parsed.localTime === "string" ? parsed.localTime : null;
  } catch {
    return null;
  }
}

function prescriptionPhotoRequired(mealPrescriptionJson: string): boolean {
  try {
    const parsed = JSON.parse(mealPrescriptionJson) as { photoRequired?: unknown };
    return parsed.photoRequired === true;
  } catch {
    // A row with unreadable prescription JSON keeps the per-meal flag off;
    // the configuration's all_meals requirement still applies.
    return false;
  }
}

/**
 * Re-times unstarted scheduled rows on or after `fromDate` to new expectation
 * values. A row with a workout execution or meal compliance keeps its window:
 * what the trainee already logged is judged against the window it had.
 */
async function planScheduleRetiming(
  db: Db,
  input: {
    relationshipId: string;
    timeZone: string;
    fromDate: string;
    expectations: ScheduleExpectations;
    revivedWorkouts: readonly WorkoutAssignmentRow[];
    revivedMeals: readonly MealAssignmentRow[];
    now: string;
  },
): Promise<ScheduleWrite[]> {
  const statements: ScheduleWrite[] = [];
  const hours = input.expectations.completionWindowHours;
  if (hours != null) {
    const scheduled = await db
      .select()
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.coachingRelationshipId, input.relationshipId),
          eq(workoutAssignments.scheduleStatus, "scheduled"),
          gte(workoutAssignments.localDate, input.fromDate),
        ),
      );
    const rows = [
      ...scheduled,
      ...input.revivedWorkouts.filter((row) => row.localDate >= input.fromDate),
    ];
    for (const row of rows) {
      const window = workoutWindowForLocalDate({
        localDate: row.localDate,
        timeZone: input.timeZone,
        completionWindowHours: hours,
      });
      if (
        window.windowStartsAt === row.windowStartsAt &&
        window.windowEndsAt === row.windowEndsAt
      ) {
        continue;
      }
      statements.push(
        db
          .update(workoutAssignments)
          .set({
            windowStartsAt: window.windowStartsAt,
            windowEndsAt: window.windowEndsAt,
            updatedAt: input.now,
          })
          .where(
            and(
              eq(workoutAssignments.id, row.id),
              sql`not exists (select 1 from ${workoutExecutions} where ${workoutExecutions.assignmentId} = ${row.id})`,
            ),
          ),
      );
    }
  }
  const nutrition = input.expectations.nutrition;
  if (nutrition) {
    const scheduled = await db
      .select()
      .from(mealAssignments)
      .where(
        and(
          eq(mealAssignments.coachingRelationshipId, input.relationshipId),
          eq(mealAssignments.scheduleStatus, "scheduled"),
          gte(mealAssignments.localDate, input.fromDate),
        ),
      );
    const rows = [
      ...scheduled,
      ...input.revivedMeals.filter((row) => row.localDate >= input.fromDate),
    ];
    for (const row of rows) {
      const window = mealWindowForLocalDate({
        localDate: row.localDate,
        timeZone: input.timeZone,
        confirmationWindowHours: nutrition.confirmationWindowHours,
        localTime: prescriptionLocalTime(row.mealPrescriptionJson),
      });
      const photoRequired = resolveMealPhotoRequired({
        photoRequirement: nutrition.photoRequirement,
        prescriptionPhotoRequired: prescriptionPhotoRequired(row.mealPrescriptionJson),
      });
      if (
        window.windowStartsAt === row.windowStartsAt &&
        window.windowEndsAt === row.windowEndsAt &&
        photoRequired === row.photoRequired
      ) {
        continue;
      }
      statements.push(
        db
          .update(mealAssignments)
          .set({
            windowStartsAt: window.windowStartsAt,
            windowEndsAt: window.windowEndsAt,
            photoRequired,
            updatedAt: input.now,
          })
          .where(
            and(
              eq(mealAssignments.id, row.id),
              sql`not exists (select 1 from ${mealCompliance} where ${mealCompliance.assignmentId} = ${row.id})`,
            ),
          ),
      );
    }
  }
  return statements;
}

/**
 * The schedule writes for activating a configuration (D12/D12b), to run in
 * the same D1 batch as the status change.
 *
 * - First activation: the schedule starts today in the trainee's timezone.
 * - Save as vN+1 (a previous version was active): today stays on vN's
 *   targets; new targets apply from tomorrow in the trainee's timezone. Rows
 *   from tomorrow are re-timed and missing rows are created with vN+1's values.
 */
export async function planActivationSchedule(
  db: Db,
  input: {
    relationshipId: string;
    traineeUserId: string;
    now: string;
    replacesActiveVersion: boolean;
    expectations: ScheduleExpectations;
  },
): Promise<{ statements: ScheduleWrite[]; fromDate: string; timeZone: string }> {
  const timeZone = await loadTraineeTimezone(db, input.traineeUserId);
  const today = formatLocalDate(new Date(input.now), timeZone);
  const fromDate = input.replacesActiveVersion
    ? addDaysToLocalDate(today, 1)
    : today;
  const replenishment = await planRelationshipReplenishment(db, {
    relationshipId: input.relationshipId,
    traineeUserId: input.traineeUserId,
    now: input.now,
    fromDate,
    expectations: input.expectations,
  });
  const retiming = await planScheduleRetiming(db, {
    relationshipId: input.relationshipId,
    timeZone,
    fromDate,
    expectations: input.expectations,
    revivedWorkouts: replenishment.revivedWorkouts,
    revivedMeals: replenishment.revivedMeals,
    now: input.now,
  });
  // Retiming reads rows as they are before the batch, so it never touches the
  // rows this batch inserts (they already carry the new values).
  return {
    statements: [...replenishment.statements, ...retiming],
    fromDate,
    timeZone,
  };
}
