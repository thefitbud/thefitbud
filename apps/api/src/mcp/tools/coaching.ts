import type {
  Checkin,
  CheckinAnswers,
  CheckinFieldDefinition,
  CheckinListResponse,
  CheckinReviewContext,
  EffectivePlanResponse,
  MealFoodItem,
  OnboardingFormResponse,
  OnboardingFormVersion,
  PlanListResponse,
  ProgressMetricsResponse,
  ProgressSummary,
  TrainerCheckinInboxResponse,
  TrainerNoteListResponse,
  WorkoutSetTarget,
} from "@fitbud/contracts";
import { checkinAnswerEntries, formatOnboardingAnswer } from "@fitbud/core";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { bandAgeAnswer, isContactQuestion } from "../pii.js";
import { dayOfOrNull, dayTimeOrNull, formatDay, formatDayTime } from "../time.js";
import { defineTool } from "../tool.js";
import {
  clientRef,
  cursor,
  firstRows,
  itemStatus,
  label,
  localDate,
  pageLimit,
  relationshipId,
} from "./shared.js";

/** AI-MCP-7: check-ins, progress, plans, onboarding and the trainer's notes. */

function checkinRow(checkin: Checkin, timezone: string) {
  return {
    checkinId: checkin.id,
    day: formatDay(checkin.localDate),
    status: label("checkin_status", checkin.status),
    dueBy: formatDayTime(checkin.windowEndsAt, timezone),
    submittedAt: dayTimeOrNull(checkin.submittedAt, timezone),
    reviewOutcome: checkin.review ? label("checkin_review_outcome", checkin.review.outcome) : null,
  };
}

export const listCheckinInbox = defineTool({
  name: "list_checkin_inbox",
  title: "Check-ins across clients",
  description:
    "Check-ins across all clients: to_review (submitted and waiting for the trainer), overdue, upcoming or reviewed. Does not include the answers; get_checkin_review_context does.",
  input: {
    segment: z.enum(["to_review", "overdue", "upcoming", "reviewed"]).default("to_review"),
    limit: pageLimit(20),
    cursor,
  },
  access: "read",
  capability: "exceptions_reviews",
  run: async ({ rest, roster }, args) => {
    const [page, clients] = await Promise.all([
      rest.get<TrainerCheckinInboxResponse>("/checkins/inbox", args),
      roster(),
    ]);
    return {
      checkins: page.items.flatMap((item) => {
        const client = clients.get(item.coachingRelationshipId);
        return client ? [{ client: clientRef(client), ...checkinRow(item.checkin, client.timezone) }] : [];
      }),
      nextCursor: page.nextCursor ?? null,
    };
  },
});

export const listClientCheckins = defineTool({
  name: "list_client_checkins",
  title: "One client's check-ins",
  description:
    "One client's check-ins, latest first, with status and dates. Does not include the answers; get_checkin_review_context does.",
  input: {
    relationshipId,
    from: localDate.optional().describe("First day, YYYY-MM-DD."),
    to: localDate.optional().describe("Last day, YYYY-MM-DD."),
    limit: pageLimit(20),
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const page = await ctx.rest.get<CheckinListResponse>(
      `/checkins/relationships/${client.relationshipId}`,
      { fromDate: args.from, toDate: args.to },
    );
    const latestFirst = [...page.items].sort((a, b) => b.localDate.localeCompare(a.localDate));
    const { rows, more } = firstRows(latestFirst, args.limit);
    return { client: clientRef(client), more, checkins: rows.map((row) => checkinRow(row, client.timezone)) };
  },
});

type AnswerEntry = ReturnType<typeof checkinAnswerEntries>[number];

function checkinAnswerText(entry: AnswerEntry, field: CheckinFieldDefinition | undefined): string {
  const { value } = entry;
  const option = (id: string) =>
    (field && "options" in field ? field.options.find((item) => item.id === id)?.label : undefined) ?? id;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (entry.type === "scale_1_5") return `${value} of 5`;
    return entry.unit ? `${value} ${entry.unit}` : String(value);
  }
  if (Array.isArray(value)) return value.map((item) => option(String(item))).join(", ");
  if (typeof value === "string") return entry.type === "single_choice" ? option(value) : value;
  return "";
}

/** The client's answers under the questions they were asked, in form order. */
function checkinAnswers(fields: CheckinFieldDefinition[], answers: CheckinAnswers | null) {
  return checkinAnswerEntries(fields, answers)
    .filter((entry) => entry.type !== "photo_intent" && !isContactQuestion(entry.label))
    .map((entry) => ({
      question: entry.label,
      answer: bandAgeAnswer(
        entry.label,
        checkinAnswerText(entry, fields.find((field) => field.id === entry.fieldId)),
      ),
    }));
}

export const getCheckinReviewContext = defineTool({
  name: "get_checkin_review_context",
  title: "Everything for reviewing one check-in",
  description:
    "One check-in with the client's answers, plus what the trainer needs to review it: recent workout and meal counts, open items, measurements, earlier notes and the current plan. Use it to prepare or draft a check-in review. Contains health information.",
  input: {
    checkinId: z.guid().describe("From list_checkin_inbox, list_client_checkins or list_clients."),
  },
  access: "read",
  capability: "exceptions_reviews",
  run: async (ctx, args) => {
    const context = await ctx.rest.get<CheckinReviewContext>(`/checkins/${args.checkinId}/review-context`);
    const { checkin, currentConfiguration: setup } = context;
    const client = await ctx.client(checkin.coachingRelationshipId);
    const at = (instant: string) => formatDayTime(instant, client.timezone);
    // Half-typed answers are the client's until they press send (D-AIMCP-17).
    const submitted = checkin.recordStatus === "submitted";
    return {
      client: clientRef(client),
      checkin: checkinRow(checkin, client.timezone),
      answers: submitted
        ? checkinAnswers(context.pinnedForm.fields, checkin.answers as CheckinAnswers | null)
        : "The client has not submitted this check-in yet.",
      trainerReviewNotes: checkin.review?.notes ?? null,
      photosInFitBud: context.photos.length,
      recentWorkouts: context.recentWorkoutAdherence,
      recentMeals: context.recentMealCompliance,
      openItems: context.activeExceptions.map((item) => ({
        exceptionId: item.id,
        what: item.summary,
        type: label("exception_type", item.type),
        severity: label("exception_severity", item.severity),
        status: itemStatus(item.status),
        raisedAt: at(item.detectedAt),
      })),
      measurements: context.measurements.map((row) => ({
        type: label("measurement_type", row.type),
        value: `${row.value} ${row.unit}`.trim(),
        at: at(row.observedAt),
      })),
      earlierNotes: context.previousNotes.map((note) => ({
        note: note.body,
        visibility: label("trainer_note_visibility", note.visibility),
        at: at(note.createdAt),
      })),
      plan: context.currentPlan
        ? {
            title: context.currentPlan.title,
            version: context.currentPlan.versionNumber,
            since: dayOfOrNull(context.currentPlan.effectiveFrom, client.timezone),
          }
        : null,
      goal: setup ? { short: setup.goalShort, description: setup.goalDescription } : null,
    };
  },
});

const METRIC_KEYS = [
  "weight",
  "waist",
  "hips",
  "chest",
  "arm",
  "thigh",
  "energy",
  "sleep_quality",
  "stress",
  "hunger",
] as const;
const MEASUREMENT_LIMIT = 40;

export const getClientProgress = defineTool({
  name: "get_client_progress",
  title: "One client's measurements",
  description:
    "One client's recorded measurements and progress notes, newest first. Ask for one or two metrics to also get their dated values over time (weight, waist, hips, chest, arm, thigh in kg or cm; energy, sleep_quality, stress, hunger rated 1 to 5). Photos stay in FitBud. Contains health information.",
  input: {
    relationshipId,
    metrics: z
      .array(z.enum(METRIC_KEYS))
      .min(1)
      .max(2)
      .refine((keys) => new Set(keys).size === keys.length, "Name each metric once.")
      .optional(),
    range: z
      .enum(["4w", "12w", "all"])
      .default("12w")
      .describe("How far back the metrics go. Default 12 weeks."),
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const base = `/progress/relationships/${client.relationshipId}`;
    const [summary, metrics] = await Promise.all([
      ctx.rest.get<ProgressSummary>(base),
      args.metrics
        ? ctx.rest.get<ProgressMetricsResponse>(`${base}/metrics`, {
            keys: args.metrics.join(","),
            range: args.range,
          })
        : null,
    ]);
    const { rows, more } = firstRows(summary.measurements, MEASUREMENT_LIMIT);
    return {
      client: clientRef(client),
      measurements: rows.map((row) => ({
        type: label("measurement_type", row.type),
        value: row.value,
        unit: row.unit,
        at: formatDayTime(row.observedAt, client.timezone),
        loggedBy: row.loggedByRole === "coach" ? "trainer" : "client",
      })),
      moreMeasurements: more,
      progressNotes: summary.entries
        .filter((entry) => entry.title || entry.body)
        .map((entry) => ({
          type: label("progress_entry_type", entry.entryType),
          title: entry.title,
          text: entry.body,
          at: formatDayTime(entry.observedAt, client.timezone),
        })),
      ...(metrics
        ? {
            metrics: metrics.series.map((series) => ({
              metric: series.key,
              unit: series.unit ?? "rating 1 to 5",
              values: series.points.map((point) => ({ day: formatDay(point.localDate), value: point.value })),
            })),
          }
        : {}),
    };
  },
});

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const weekdays = (days: number[] | undefined) =>
  days === undefined || days.length === 0 || days.length === 7
    ? "every day"
    : [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((day) => WEEKDAYS[day]).join(", ");

/** "3 x 8 at 40 kg, 90 s rest" once, not the same set three times. */
function setGroups(sets: WorkoutSetTarget[]) {
  const groups: Array<{ sets: number; reps: number | null; load: string | null; rpe: number | null; restSeconds: number | null; note: string | null }> = [];
  for (const set of [...sets].sort((a, b) => a.order - b.order)) {
    const next = {
      reps: set.reps,
      load: set.loadLabel,
      rpe: set.rpe,
      restSeconds: set.restSeconds ?? null,
      note: set.notes ?? null,
    };
    const last = groups.at(-1);
    if (last && (Object.keys(next) as Array<keyof typeof next>).every((key) => last[key] === next[key])) {
      last.sets += 1;
    } else {
      groups.push({ sets: 1, ...next });
    }
  }
  return groups;
}

const grams = (scaled: number | null) => (scaled === null ? null : Math.round(scaled / NUTRIENT_SCALE));

function foodRow(food: MealFoodItem) {
  return {
    name: food.name,
    quantity: food.quantityScaled / NUTRIENT_SCALE,
    serving: food.serving.label,
    kcal: grams(food.calculated.energyKcalScaled),
    proteinG: grams(food.calculated.proteinScaled),
    carbsG: grams(food.calculated.carbsScaled),
    fatG: grams(food.calculated.fatScaled),
  };
}

export const getActivePlans = defineTool({
  name: "get_active_plans",
  title: "One client's current plan",
  description:
    "The workout and diet plan one client is on now: training days with exercises, sets, reps and load, and meals with foods and nutrition numbers. Also says if a newer version is scheduled to start. Read only: plans are written and published in FitBud.",
  input: { relationshipId },
  access: "read",
  capability: "plans",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const base = `/plans/relationships/${client.relationshipId}`;
    const [effective, list] = await Promise.all([
      ctx.rest.get<EffectivePlanResponse>(`${base}/effective`),
      ctx.rest.get<PlanListResponse>(base),
    ]);
    const scheduled = list.items
      .flatMap(({ plan, versions }) =>
        versions
          .filter((version) => version.status === "scheduled")
          .map((version) => ({ title: plan.title, startsAt: version.effectiveFrom })),
      )
      .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""))[0];
    const { plan, version } = effective;
    return {
      client: clientRef(client),
      plan:
        plan && version
          ? {
              title: plan.title,
              version: version.versionNumber,
              since: dayOfOrNull(version.effectiveFrom, client.timezone),
              workoutDays: version.content.workoutDays.map((day) => ({
                name: day.name,
                weekday: day.weekday == null ? null : WEEKDAYS[day.weekday],
                optional: !day.required,
                instructions: day.instructions ?? null,
                exercises: day.exercises.map((exercise) => ({
                  name: exercise.name,
                  instructions: exercise.instructions,
                  sets: setGroups(exercise.setTargets),
                })),
              })),
              meals: version.content.mealPrescriptions.map((meal) => ({
                name: meal.name,
                days: weekdays(meal.applicableWeekdays),
                time: meal.localTime ?? null,
                optional: !meal.required,
                instructions: meal.instructions,
                foods: meal.items.map(foodRow),
              })),
            }
          : null,
      nextVersion: scheduled
        ? { title: scheduled.title, startsOn: dayOfOrNull(scheduled.startsAt, client.timezone) }
        : null,
    };
  },
});

export const getOnboardingSummary = defineTool({
  name: "get_onboarding_summary",
  title: "One client's onboarding answers",
  description:
    "What one client answered when they joined, question by question as the trainer's form asked it: goals, training history, injuries, conditions, medication, equipment, days, diet. Contact questions are left out. Contains health information. Also includes compact coaching-configuration status when present.",
  input: { relationshipId },
  access: "read",
  capability: "clients_activity",
  altCapability: "onboarding",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const { configurationStatus } = await import("./onboarding.js");
    const [response, configuration] = await Promise.all([
      ctx.rest
        .get<OnboardingFormResponse>(`/onboarding/relationships/${client.relationshipId}`)
        .catch((error: unknown) => {
          if (error instanceof McpRestError && error.code === "ONBOARDING_NOT_FOUND") return null;
          throw error;
        }),
      configurationStatus(ctx.rest, client.relationshipId),
    ]);
    // Half-typed answers are the client's until they press send (D-AIMCP-17).
    if (!response?.submittedAt) {
      return {
        client: clientRef(client),
        answers: "The client has not submitted their onboarding form yet.",
        configuration,
      };
    }
    const form = await ctx.rest.get<OnboardingFormVersion>("/onboarding/forms/current", {
      relationshipId: client.relationshipId,
    });
    // The questions must be the ones that were answered, never a later edit.
    if (form.id !== response.onboardingFormVersionId) throw new Error("Onboarding form is not the pinned one");
    const answered = form.fields.flatMap((field) => {
      const answer = formatOnboardingAnswer(field, response.answers[field.id]);
      return answer ? [{ field, answer }] : [];
    });
    const shown = answered.filter(({ field }) => !isContactQuestion(field.label));
    return {
      client: clientRef(client),
      submittedAt: formatDayTime(response.submittedAt, client.timezone),
      answers: shown.map(({ field, answer }) => ({
        ...(field.section ? { section: field.section } : {}),
        question: field.label,
        answer: bandAgeAnswer(field.label, answer),
      })),
      contactAnswersLeftOut: answered.length - shown.length,
      configuration,
    };
  },
});

export const listClientNotes = defineTool({
  name: "list_client_notes",
  title: "The trainer's notes on one client",
  description:
    "The trainer's notes on one client, newest first. Private notes are only for the trainer; notes marked visible to client have been shared. Do not repeat a private note in a message meant for the client.",
  input: { relationshipId, limit: pageLimit(20), cursor },
  access: "read",
  capability: "exceptions_reviews",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const page = await ctx.rest.get<TrainerNoteListResponse>(
      `/checkins/relationships/${client.relationshipId}/notes`,
      { limit: args.limit, cursor: args.cursor },
    );
    return {
      client: clientRef(client),
      notes: page.items.map((note) => ({
        noteId: note.id,
        note: note.body,
        visibility: label("trainer_note_visibility", note.visibility),
        at: formatDayTime(note.createdAt, client.timezone),
        checkinId: note.checkinId,
      })),
      nextCursor: page.nextCursor,
    };
  },
});
