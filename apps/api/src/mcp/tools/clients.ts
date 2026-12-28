import type {
  activityFeedResponseSchema,
  ClientDirectoryItem,
  ClientDirectoryListResponse,
  ClientWorkspace,
  HistoryListResponse,
  ResponsivenessResponse,
  WeekReadModel,
  WorkspaceActivityItem,
  WorkspaceActivityListResponse,
} from "@fitbud/contracts";
import { formatLocalDate, localDateTimeToUtcIso } from "@fitbud/core";
import { z } from "zod4";
import type { McpClientRoster } from "../clients.js";
import { nowIso } from "../../lib/crypto.js";
import { ageBand, shortClientName } from "../pii.js";
import { dayOfOrNull, dayOrNull, dayTimeOrNull, formatDay, formatDayTime } from "../time.js";
import { defineTool } from "../tool.js";
import { clientRef, cursor, label, localDate, pageLimit, relationshipId } from "./shared.js";

/** AI-MCP-6: who the clients are and what they have been doing. */

type ActivityFeedResponse = (typeof activityFeedResponseSchema)["_output"];

function directoryRow(item: ClientDirectoryItem, roster: McpClientRoster) {
  const client = item.relationshipId ? roster.get(item.relationshipId) : undefined;
  return {
    relationshipId: client?.relationshipId ?? null,
    // An invitation's only name may be the email address it was sent to.
    name:
      client?.name ??
      shortClientName({ trainerSetName: null, profileName: item.traineeDisplayName }, "Invited client"),
    status: label("onboarding_status", item.status),
    paused: Boolean(item.pausedAt),
    goal: item.goalShort,
    logging: label("adherence_state", item.adherenceState),
    lastLoggedOn: dayOrNull(item.lastLoggedOn),
    openItems: item.attention?.needsYouCount ?? 0,
    notedItems: item.attention?.notedCount ?? 0,
    hasOpenQuestion: item.attention?.hasOpenAsk ?? false,
    nextCheckin: item.nextCheckin
      ? {
          checkinId: item.nextCheckin.id,
          day: formatDay(item.nextCheckin.localDate),
          status: label("checkin_status", item.nextCheckin.status),
        }
      : null,
    plan: item.effectivePlan?.title ?? null,
    renewal: item.renewalState
      ? { state: label("renewal_state", item.renewalState), day: dayOrNull(item.renewsOn) }
      : null,
    startedOn: dayOrNull(item.startedOn),
    endedOn: dayOrNull(item.endedOn),
    timezone: client?.timezone ?? null,
  };
}

export const listClients = defineTool({
  name: "list_clients",
  title: "The trainer's clients",
  description:
    "The trainer's clients with their relationshipId, goal, status, plan, next check-in, renewal and how many items need attention. Latest changes first. Search by name to find one client.",
  input: {
    search: z.string().trim().min(1).max(120).optional().describe("Part of a client's name."),
    status: z
      .enum(["invited", "onboarding_pending", "onboarding_submitted", "coaching_ready", "active", "ended"])
      .optional()
      .describe("Only clients at this stage. Leave out for everyone."),
    limit: pageLimit(30),
    cursor,
  },
  access: "read",
  capability: "clients_activity",
  run: async ({ rest, roster }, args) => {
    const [page, clients] = await Promise.all([
      rest.get<ClientDirectoryListResponse>("/clients", {
        q: args.search,
        status: args.status,
        // Not `sort: "name"`: its page marker is the last client's full name, or an
        // invited person's email, in plain base64.
        limit: args.limit,
        cursor: args.cursor,
      }),
      roster(),
    ]);
    return {
      clients: page.items.map((item) => directoryRow(item, clients)),
      nextCursor: page.nextCursor,
    };
  },
});

function activityRow(item: WorkspaceActivityItem) {
  const base = { type: item.type, title: item.title, day: formatDay(item.localDate) };
  if (item.type === "workout") {
    return { ...base, activityId: item.id, status: label("workout_assignment_status", item.state) };
  }
  if (item.type === "checkin") {
    return { ...base, activityId: item.id, checkinId: item.id, status: label("checkin_status", item.state) };
  }
  const log = item.compliance;
  return {
    ...base,
    activityId: item.id,
    status: label("meal_assignment_status", item.state),
    plannedKcal: item.plannedEnergyKcal ?? null,
    ...(log
      ? {
          log: {
            outcome: label("meal_compliance_outcome", log.outcome),
            change: log.deviationKind ? label("meal_deviation_kind", log.deviationKind) : null,
            clientNote: log.notes,
            foods: (log.loggedItems ?? []).map((food) => ({
              name: food.name,
              quantity: food.quantity ?? null,
              serving: food.servingLabel ?? null,
              kcal: food.energyKcal ?? null,
            })),
            totals: log.loggedTotals
              ? {
                  kcal: log.loggedTotals.energyKcal,
                  proteinG: log.loggedTotals.proteinG,
                  carbsG: log.loggedTotals.carbsG,
                  fatG: log.loggedTotals.fatG,
                }
              : null,
          },
        }
      : {}),
  };
}

export const getClientWorkspace = defineTool({
  name: "get_client_workspace",
  title: "One client at a glance",
  description:
    "Where one client stands now: goal, coaching setup, current plan name, the most pressing open item, next check-in, any check-in waiting for review, and the latest activity. Good before writing to or about a client.",
  input: { relationshipId },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const { header, overview, configuration } = await ctx.rest.get<ClientWorkspace>(
      `/workspaces/relationships/${client.relationshipId}`,
    );
    const setup = configuration.configuration;
    const { openException, nextCheckin, pendingReviewCheckin } = overview;
    return {
      client: { ...clientRef(client), ageBand: ageBand(header.traineeProfile?.age), timezone: client.timezone },
      status: label("onboarding_status", header.onboardingStatus),
      startedOn: dayOfOrNull(header.startedAt, client.timezone),
      endedAt: dayTimeOrNull(header.endedAt, client.timezone),
      paused: header.pausedAt
        ? { since: formatDayTime(header.pausedAt, client.timezone), reason: header.pausedReason ?? null }
        : null,
      goal: header.goalShort,
      logging: label("adherence_state", header.adherenceState),
      renewal: header.renewalState
        ? { state: label("renewal_state", header.renewalState), day: dayOrNull(header.renewsOn) }
        : null,
      plan: header.effectivePlan
        ? {
            title: header.effectivePlan.title,
            since: dayOfOrNull(header.effectivePlan.effectiveFrom, client.timezone),
          }
        : null,
      coachingSetup: setup
        ? {
            goalDescription: setup.goalDescription,
            trainerNotes: setup.notes,
            sessionsPerWeek: setup.workout?.sessionsPerWeek ?? null,
            mealsPerDay: setup.nutrition?.mealsPerDay ?? null,
            checkinCadence: setup.checkin ? label("checkin_cadence", setup.checkin.cadence) : null,
          }
        : null,
      mostPressingItem: openException
        ? {
            exceptionId: openException.id,
            what: openException.summary,
            type: label("exception_type", openException.type),
            severity: label("exception_severity", openException.severity),
            raisedAt: formatDayTime(openException.detectedAt, client.timezone),
          }
        : null,
      nextCheckin: nextCheckin
        ? {
            checkinId: nextCheckin.id,
            day: formatDay(nextCheckin.localDate),
            status: label("checkin_status", nextCheckin.status),
          }
        : null,
      checkinWaitingForReview: pendingReviewCheckin
        ? { checkinId: pendingReviewCheckin.id, day: formatDay(pendingReviewCheckin.localDate) }
        : null,
      recentActivity: overview.recentActivity.map(activityRow),
    };
  },
});

export const getClientWeek = defineTool({
  name: "get_client_week",
  title: "One client's week",
  description:
    "Monday to Sunday for one client: each day's workout and whether it was done, meals logged out of meals planned, and today's logged food against the plan.",
  input: {
    relationshipId,
    weekStarting: localDate
      .optional()
      .describe("The Monday of the week, YYYY-MM-DD. Leave out for this week."),
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const week = await ctx.rest.get<WeekReadModel>(
      `/workspaces/relationships/${client.relationshipId}/week`,
      { start: args.weekStarting },
    );
    const { logged, assigned } = week.todayNutrition;
    return {
      client: clientRef(client),
      weekStarting: formatDay(week.start),
      workouts: week.workouts,
      meals: week.meals,
      days: week.days.map((day) => ({
        day: formatDay(day.date),
        workout: day.workoutLabel ?? null,
        workoutStatus: day.workoutSkipped ? "Skipped" : label("week_day_state", day.state),
        mealsLogged: day.mealsLogged ?? 0,
        mealsPlanned: day.mealsAssigned ?? 0,
        mealsSkipped: day.mealsSkipped ?? 0,
      })),
      today: {
        day: formatDay(week.todayNutrition.date),
        logged: {
          kcal: logged.kcal,
          proteinG: logged.proteinG,
          carbsG: logged.carbsG,
          fatG: logged.fatG,
          someFoodsHaveNoNumbers: logged.hasUnknown ?? false,
        },
        planned: assigned
          ? { kcal: assigned.kcal, proteinG: assigned.proteinG, carbsG: assigned.carbsG, fatG: assigned.fatG }
          : null,
      },
    };
  },
});

export const listClientActivity = defineTool({
  name: "list_client_activity",
  title: "One client's workouts, meals or check-ins",
  description:
    "One client's workouts, meals or check-ins, latest day first, with status. Meals include what the client logged and their note. Goes up to today unless you give a later end date.",
  input: {
    relationshipId,
    type: z.enum(["workout", "meal", "checkin"]),
    status: z
      .string()
      .max(40)
      .regex(/^[a-z_]+$/)
      .optional()
      .describe(
        "Only this status. Workouts: assigned, in_progress, paused, completed, modified, skipped, missed. Meals: pending, confirmed, modified, skipped, logged_later, overdue. Check-ins: scheduled, due, submitted, reviewed, overdue.",
      ),
    from: localDate.optional().describe("First day, YYYY-MM-DD."),
    to: localDate.optional().describe("Last day, YYYY-MM-DD. Default today."),
    limit: pageLimit(20),
    cursor,
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    // REST lists the days still to come first, which reads as "nothing logged".
    const today = formatLocalDate(new Date(nowIso()), client.timezone);
    const page = await ctx.rest.get<WorkspaceActivityListResponse>(
      `/workspaces/relationships/${client.relationshipId}/activity`,
      {
        type: args.type,
        state: args.status,
        occurredFrom: args.from,
        occurredTo: args.to ?? today,
        limit: args.limit,
        cursor: args.cursor,
      },
    );
    return { client: clientRef(client), items: page.items.map(activityRow), nextCursor: page.nextCursor };
  },
});

export const listActivityFeed = defineTool({
  name: "list_activity_feed",
  title: "What clients did lately",
  description:
    "Everything clients did recently, newest first, across all clients or for one: workouts, meals, check-ins, questions. changesOnly keeps what went off plan: skipped or missed sessions, changed sets, meals logged differently or skipped, and meal logs a client edited or removed.",
  input: {
    relationshipId: relationshipId.optional().describe("Only this client. Leave out for all clients."),
    changesOnly: z.boolean().default(false),
    limit: pageLimit(30),
    cursor,
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const one = args.relationshipId ? await ctx.client(args.relationshipId) : null;
    const [page, clients] = await Promise.all([
      ctx.rest.get<ActivityFeedResponse>("/activity/feed", {
        rid: one?.relationshipId,
        changes: args.changesOnly ? 1 : undefined,
        limit: args.limit,
        cursor: args.cursor,
      }),
      ctx.roster(),
    ]);
    return {
      events: page.events.flatMap((event) => {
        const client = clients.get(event.relationshipId);
        if (!client) return [];
        return [
          {
            client: clientRef(client),
            what: event.summary,
            detail: event.subtype,
            at: formatDayTime(event.occurredAt, client.timezone),
            ...(event.kcal != null ? { kcal: event.kcal } : {}),
            ...(event.previousKcal != null ? { previousKcal: event.previousKcal } : {}),
          },
        ];
      }),
      nextCursor: page.nextCursor,
    };
  },
});

const HISTORY_KINDS = [
  "onboarding_submitted",
  "onboarding_reviewed",
  "configuration_activated",
  "subscription_revision",
  "plan_version",
  "workout_execution",
  "meal_compliance",
  "checkin_submitted",
  "checkin_reviewed",
  "measurement",
  "progress_entry",
  "progress_photo",
  "exception",
  "trainer_note",
  "intervention",
] as const;

export const listClientHistory = defineTool({
  name: "list_client_history",
  title: "One client's coaching history",
  description:
    "The full coaching timeline for one client, newest first: onboarding, plan versions, workouts, meals, check-ins, measurements, open items, the trainer's notes and actions. Filter by kind and date to answer things like \"what changed in the plan this quarter\".",
  input: {
    relationshipId,
    kinds: z.array(z.enum(HISTORY_KINDS)).min(1).max(HISTORY_KINDS.length).optional(),
    from: localDate.optional().describe("First day, YYYY-MM-DD, in the client's time zone."),
    to: localDate.optional().describe("Last day, YYYY-MM-DD, in the client's time zone."),
    limit: pageLimit(30),
    cursor,
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const page = await ctx.rest.get<HistoryListResponse>(
      `/history/relationships/${client.relationshipId}`,
      {
        kinds: args.kinds?.join(","),
        occurredFrom: args.from && localDateTimeToUtcIso(args.from, client.timezone),
        occurredTo: args.to && localDateTimeToUtcIso(args.to, client.timezone, 23, 59, 59),
        limit: args.limit,
        cursor: args.cursor,
      },
    );
    return {
      client: clientRef(client),
      items: page.items.map((item) => ({
        kind: label("history_kind", item.kind),
        at: formatDayTime(item.occurredAt, client.timezone),
        title: item.title,
        summary: item.summary,
        ...(item.kind === "checkin_submitted" ? { checkinId: item.sourceEntityId } : {}),
        ...(item.checkinId ? { checkinId: item.checkinId } : {}),
      })),
      nextCursor: page.nextCursor,
    };
  },
});

export const getClientResponsiveness = defineTool({
  name: "get_client_responsiveness",
  title: "How one client responds to reminders",
  description:
    "Whether one client logs without being reminded, responds to reminders or misses them, with the counts behind it, and their quiet hours. These are counts, not a score.",
  input: {
    relationshipId,
    days: z.number().int().min(1).max(90).default(14).describe("How many days back to look. Default 14."),
  },
  access: "read",
  capability: "clients_activity",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const reply = await ctx.rest.get<ResponsivenessResponse>(
      `/notifications/relationships/${client.relationshipId}/responsiveness`,
      { days: args.days },
    );
    const counts = (row: NonNullable<ResponsivenessResponse["categories"]>["meals"]) => ({
      remindersSent: row.sent,
      opened: row.opened,
      loggedAfterReminder: row.loggedAfter,
      loggedOnTheirOwn: row.loggedOnOwn,
      notLogged: row.notLogged,
    });
    return {
      client: clientRef(client),
      days: args.days,
      pattern: label("responsiveness_label", reply.label),
      remindersSent: reply.counts.sent,
      opened: reply.counts.opened,
      loggedAfterReminder: reply.counts.loggedAfter,
      loggedBeforeAnyReminder: reply.counts.loggedBefore,
      byType: reply.categories
        ? {
            workouts: counts(reply.categories.workouts),
            meals: counts(reply.categories.meals),
            checkins: counts(reply.categories.checkins),
          }
        : null,
      remindersPausedUntil: dayTimeOrNull(reply.pausedUntil, client.timezone),
      preferredWorkoutTime: reply.preferredWorkoutTime ?? null,
      notificationsOn: reply.pushEnabled ?? null,
      quietHours:
        reply.quietHoursStart && reply.quietHoursEnd
          ? `${reply.quietHoursStart} to ${reply.quietHoursEnd}`
          : null,
    };
  },
});
