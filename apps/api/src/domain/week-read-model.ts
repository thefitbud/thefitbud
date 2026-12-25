import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import {
  type WeekDayState,
  type WeekReadModel,
  type WeekTodayNutrition,
  type WorkoutExecutionStatus,
} from "@fitbud/contracts";
import {
  addDaysToLocalDate,
  dayMacrosFromScaledItems,
  deriveMealAssignmentStatus,
  deriveWorkoutAssignmentStatus,
  formatLocalDate,
  mealsOnDates,
  unscaleNutrient,
} from "@fitbud/core";
import type { Db } from "../db/client.js";
import {
  mealAssignments,
  mealCompliance,
  plans,
  planVersions,
  workoutAssignments,
  workoutExecutions,
} from "../db/schema.js";
import { parsePlanContentJson } from "./mappers.js";

function macrosFromPrescriptionItems(
  items: Array<{
    calculated?: {
      energyKcalScaled: number | null;
      proteinScaled: number | null;
      carbsScaled: number | null;
      fatScaled: number | null;
      partial: boolean;
    } | null;
  }>,
) {
  return dayMacrosFromScaledItems(items.map((item) => item.calculated ?? null));
}

/** The effective plan version's content for a relationship (statement only, not run). */
function effectivePlanContentQuery(db: Db, relationshipId: string) {
  return db
    .select({ contentJson: planVersions.contentJson })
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
}

function assignedTodayNutrition(
  contentJson: string | undefined,
  today: string,
): WeekTodayNutrition["assigned"] {
  if (!contentJson) return null;

  const content = parsePlanContentJson(contentJson);
  const placed = mealsOnDates(content.mealPrescriptions, [today]);
  if (placed.length === 0) return null;

  const allItems = placed.flatMap(({ meal }) => meal.items ?? []);
  const part = macrosFromPrescriptionItems(allItems);
  if (part.unknown) return null;
  return {
    kcal: part.kcal,
    proteinG: part.proteinG,
    carbsG: part.carbsG,
    fatG: part.fatG,
  };
}

function loggedTodayNutrition(
  meals: Array<{
    assignment: { localDate: string };
    compliance: {
      kcalScaled: number | null;
      proteinScaled: number | null;
      carbsScaled: number | null;
      fatScaled: number | null;
    } | null;
  }>,
  today: string,
): WeekTodayNutrition["logged"] {
  let kcalScaled = 0;
  let proteinScaled = 0;
  let carbsScaled = 0;
  let fatScaled = 0;
  let hasUnknown = false;

  for (const row of meals) {
    if (row.assignment.localDate !== today) continue;
    const compliance = row.compliance;
    if (!compliance) continue;

    const scaled = [
      compliance.kcalScaled,
      compliance.proteinScaled,
      compliance.carbsScaled,
      compliance.fatScaled,
    ];
    if (scaled.some((v) => v == null)) {
      hasUnknown = true;
    }
    // Sum scaled first, unscale once — matches /me/day totals.
    kcalScaled += compliance.kcalScaled ?? 0;
    proteinScaled += compliance.proteinScaled ?? 0;
    carbsScaled += compliance.carbsScaled ?? 0;
    fatScaled += compliance.fatScaled ?? 0;
  }

  const macros = {
    kcal: unscaleNutrient(kcalScaled),
    proteinG: unscaleNutrient(proteinScaled),
    carbsG: unscaleNutrient(carbsScaled),
    fatG: unscaleNutrient(fatScaled),
  };
  return hasUnknown ? { ...macros, hasUnknown: true } : macros;
}

/**
 * One scheduled workout, as `buildWeekReadModel` and `GET /me/day/:date`
 * both see it. `executionStatus` is null when nothing was logged. Missed is
 * never stored on the execution; it is derived.
 */
export type WeekDayWorkout = {
  windowEndsAt: string;
  workoutDayName: string;
  executionStatus: WorkoutExecutionStatus | null;
};

/**
 * The only derivation of a day's `done` / `partial` / `due` / `missed` /
 * `rest` / `future` state (BT9, D-W4-14). `buildWeekReadModel` calls it for each day
 * of the week, and `GET /me/day/:date` calls it for the requested date.
 * There is no other day-state rule: a state that is not produced here is
 * not a state FitBud shows.
 *
 * `today` is the trainee's civil date for `nowIso` in their timezone. The
 * caller resolves that; this function does not invent a clock.
 */
export function deriveWeekDayFromWorkouts(input: {
  date: string;
  today: string;
  nowIso: string;
  workouts: readonly WeekDayWorkout[];
}): { state: WeekDayState; workoutLabel: string } {
  const { date, today, nowIso, workouts } = input;
  if (workouts.length === 0) {
    return {
      state: date > today ? "future" : "rest",
      workoutLabel: "Rest",
    };
  }
  const workoutLabel = workouts[0]!.workoutDayName;
  if (date > today) {
    return { state: "future", workoutLabel };
  }
  const woStatuses = workouts.map((workout) =>
    deriveWorkoutAssignmentStatus({
      nowIso,
      windowEndsAt: workout.windowEndsAt,
      executionStatus: workout.executionStatus,
    }),
  );
  const allDone = woStatuses.every(
    (status) =>
      status === "completed" || status === "modified" || status === "skipped",
  );
  const anyClosed = woStatuses.some(
    (status) =>
      status === "completed" || status === "modified" || status === "skipped",
  );
  const anyStarted = woStatuses.some(
    (status) => status === "in_progress" || status === "paused",
  );
  const allMissed = woStatuses.every((status) => status === "missed");
  if (allDone) return { state: "done", workoutLabel };
  // Real progress (something closed, or a workout started) is `partial`,
  // today or in the past (D-W6-10 rules 3 and 5).
  if (anyClosed || anyStarted) return { state: "partial", workoutLabel };
  // Nothing logged. A past day, or a day whose every window has closed, is
  // `missed`; an open today is `due` (rules 1 and 4).
  if (allMissed || date < today) return { state: "missed", workoutLabel };
  return { state: "due", workoutLabel };
}

export async function buildWeekReadModel(
  db: Db,
  input: {
    relationshipId: string;
    start: string;
    timeZone: string;
    nowIso: string;
    /** The coach's week also says which days were skipped, not completed. */
    forCoach?: boolean;
  },
): Promise<WeekReadModel> {
  const end = addDaysToLocalDate(input.start, 6);
  const dates = Array.from({ length: 7 }, (_, i) =>
    addDaysToLocalDate(input.start, i),
  );
  const today = formatLocalDate(new Date(input.nowIso), input.timeZone);

  // One D1 round trip for every read. Assignments and their execution or
  // compliance rows are separate statements joined in memory (at most one
  // execution / compliance row per assignment, unique on assignment_id): a
  // joined select would repeat column names, which D1 batch results cannot map.
  const workoutScope = and(
    eq(workoutAssignments.coachingRelationshipId, input.relationshipId),
    gte(workoutAssignments.localDate, input.start),
    lte(workoutAssignments.localDate, end),
    eq(workoutAssignments.scheduleStatus, "scheduled"),
  );
  const mealScope = and(
    eq(mealAssignments.coachingRelationshipId, input.relationshipId),
    gte(mealAssignments.localDate, input.start),
    lte(mealAssignments.localDate, end),
    eq(mealAssignments.scheduleStatus, "scheduled"),
  );
  const [workoutRows, executionRows, mealRows, complianceRows, planRows] =
    await db.batch([
      db.select().from(workoutAssignments).where(workoutScope),
      db
        .select()
        .from(workoutExecutions)
        .where(
          and(
            eq(workoutExecutions.coachingRelationshipId, input.relationshipId),
            inArray(
              workoutExecutions.assignmentId,
              db
                .select({ id: workoutAssignments.id })
                .from(workoutAssignments)
                .where(workoutScope),
            ),
          ),
        ),
      db.select().from(mealAssignments).where(mealScope),
      db
        .select()
        .from(mealCompliance)
        .where(
          and(
            eq(mealCompliance.coachingRelationshipId, input.relationshipId),
            inArray(
              mealCompliance.assignmentId,
              db
                .select({ id: mealAssignments.id })
                .from(mealAssignments)
                .where(mealScope),
            ),
          ),
        ),
      effectivePlanContentQuery(db, input.relationshipId),
    ]);
  const executionByAssignment = new Map(
    executionRows.map((execution) => [execution.assignmentId, execution]),
  );
  const complianceByAssignment = new Map(
    complianceRows.map((compliance) => [compliance.assignmentId, compliance]),
  );
  const workouts = workoutRows.map((assignment) => ({
    assignment,
    execution: executionByAssignment.get(assignment.id) ?? null,
  }));
  const meals = mealRows.map((assignment) => ({
    assignment,
    compliance: complianceByAssignment.get(assignment.id) ?? null,
  }));

  const nowMs = Date.parse(input.nowIso);

  let workoutsAssigned = 0;
  let workoutsCompleted = 0;
  for (const row of workouts) {
    // Exclude future workout slots from "so far" counts.
    if (Date.parse(row.assignment.windowStartsAt) > nowMs) continue;
    workoutsAssigned += 1;
    const status = deriveWorkoutAssignmentStatus({
      nowIso: input.nowIso,
      windowEndsAt: row.assignment.windowEndsAt,
      executionStatus: row.execution?.status ?? null,
    });
    if (status === "completed" || status === "modified") {
      workoutsCompleted += 1;
    }
  }

  let mealsAssigned = 0;
  let mealsLogged = 0;
  for (const row of meals) {
    // Denominator is every planned meal slot for the week (plan length),
    // not "windows that have started" — avoids "4 of 3" when dinner is early-logged.
    mealsAssigned += 1;
    const status = deriveMealAssignmentStatus({
      nowIso: input.nowIso,
      windowEndsAt: row.assignment.windowEndsAt,
      complianceOutcome: row.compliance?.outcome ?? null,
      loggedAt: row.compliance?.loggedAt ?? null,
    });
    if (
      status === "confirmed" ||
      status === "modified" ||
      status === "logged_later" ||
      status === "skipped"
    ) {
      mealsLogged += 1;
    }
  }

  const days = dates.map((date) => {
    const dayWorkouts = workouts.filter((w) => w.assignment.localDate === date);
    const dayMeals = meals
      .filter((m) => m.assignment.localDate === date)
      .sort((a, b) =>
        a.assignment.windowStartsAt < b.assignment.windowStartsAt ? -1 : 1,
      );

    const mealSlots = dayMeals.map((m) => {
      const status = deriveMealAssignmentStatus({
        nowIso: input.nowIso,
        windowEndsAt: m.assignment.windowEndsAt,
        complianceOutcome: m.compliance?.outcome ?? null,
        loggedAt: m.compliance?.loggedAt ?? null,
      });
      if (
        status === "confirmed" ||
        status === "modified" ||
        status === "logged_later" ||
        status === "skipped"
      ) {
        return "logged" as const;
      }
      if (Date.parse(m.assignment.windowStartsAt) > nowMs) {
        return date === today ? ("later" as const) : ("upcoming" as const);
      }
      if (date < today || Date.parse(m.assignment.windowEndsAt) < nowMs) {
        return "missed" as const;
      }
      return "later" as const;
    });

    const mealsLoggedDay = mealSlots.filter((s) => s === "logged").length;
    // Always count all planned slots for the day (matches trainee Diet "N of M").
    const mealsAssignedDay = dayMeals.length;

    const { state: workoutState, workoutLabel } = deriveWeekDayFromWorkouts({
      date,
      today,
      nowIso: input.nowIso,
      workouts: dayWorkouts.map((w) => ({
        windowEndsAt: w.assignment.windowEndsAt,
        workoutDayName: w.assignment.workoutDayName,
        executionStatus: w.execution?.status ?? null,
      })),
    });

    // Every planned workout of the day was skipped, so none was completed.
    const workoutSkipped =
      input.forCoach === true &&
      dayWorkouts.length > 0 &&
      dayWorkouts.every((w) => w.execution?.status === "skipped");

    return {
      date,
      state: workoutState,
      workoutLabel,
      ...(workoutSkipped ? { workoutSkipped } : {}),
      mealsLogged: mealsLoggedDay,
      mealsAssigned: mealsAssignedDay,
      mealSlots,
    };
  });

  const assigned = assignedTodayNutrition(planRows[0]?.contentJson, today);
  const todayNutrition: WeekTodayNutrition = {
    date: today,
    logged: loggedTodayNutrition(meals, today),
    assigned,
  };

  return {
    start: input.start,
    workouts: { assigned: workoutsAssigned, completed: workoutsCompleted },
    meals: { assigned: mealsAssigned, logged: mealsLogged },
    days,
    todayNutrition,
  };
}
