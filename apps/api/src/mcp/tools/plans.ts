import type {
  ApplyPlanTemplateResponse,
  AssignPlanVersionRequest,
  AssignPlanVersionResponse,
  CreatePlanResponse,
  EffectivePlanResponse,
  Plan,
  PlanConsistencyResponse,
  PlanListResponse,
  PlanVersion,
  PlanVersionSummary,
  PlanWithVersions,
  PublishPlanRequest,
} from "@fitbud/contracts";
import { addDaysToLocalDate, formatLocalDate, localDateTimeToUtcIso } from "@fitbud/core";
import { z } from "zod4";
import type { McpClient } from "../clients.js";
import { McpRestError } from "../dispatch.js";
import { dayOfOrNull, formatDay } from "../time.js";
import { CONFIRM_REQUIRED, defineTool, McpToolError, TRY_AGAIN, type McpToolContext } from "../tool.js";
import { onceToday } from "./derived-key.js";
import {
  applyContentOps,
  assertBodyFits,
  contentDetail,
  contentOp,
  EMPTY_CONTENT,
  type ContentOp,
} from "./plan-content.js";
import { clientRef, confirmTrue, detailLevel, localDate, relationshipId, writableClient } from "./shared.js";

type PlanVersionRow = { plan: Plan; version: PlanVersion };
type VersionRef = { planId: string; versionId: string };

const versionPath = (ref: VersionRef) => `/plans/${ref.planId}/versions/${ref.versionId}`;
/** One draft is the norm; each is an extra read. */
const MAX_DRAFTS = 5;

function planSummary(
  plan: { id: string; title: string },
  version: PlanVersion | PlanVersionSummary,
  timezone: string,
  detail: "summary" | "full",
) {
  const content = "content" in version ? version.content : null;
  const base = {
    planId: plan.id,
    versionId: version.id,
    title: plan.title,
    status: version.status,
    versionNumber: version.versionNumber,
    recordVersion: version.recordVersion,
    effectiveFrom: dayOfOrNull(version.effectiveFrom, timezone),
  };
  if (detail === "summary" || !content) {
    return {
      ...base,
      workoutDayCount: content?.workoutDays.length ?? null,
      mealCount: content?.mealPrescriptions.length ?? null,
      days: content?.workoutDays.map((d) => d.name) ?? null,
    };
  }
  return { ...base, ...contentDetail(content) };
}

export const getClientPlan = defineTool({
  name: "get_client_plan",
  title: "One client's plan and drafts",
  description:
    "Current plan plus any open draft (id, recordVersion) and a scheduled version. Default detail=summary. Use detail=full for days, exercises, meals and foods.",
  input: { relationshipId, detail: detailLevel },
  access: "read",
  capability: "plans",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const base = `/plans/relationships/${client.relationshipId}`;
    const [effective, list] = await Promise.all([
      ctx.rest.get<EffectivePlanResponse>(`${base}/effective`),
      ctx.rest.get<PlanListResponse>(base),
    ]);
    // The list leaves content out, so days and meals need the draft itself.
    const drafts = await Promise.all(
      list.items
        .flatMap(({ plan, versions }) => versions.filter((v) => v.status === "draft").map((version) => ({ plan, version })))
        .slice(0, MAX_DRAFTS)
        .map(async ({ plan, version }) => {
          const loaded = await ctx.rest.get<PlanVersion>(versionPath({ planId: plan.id, versionId: version.id }));
          return planSummary(plan, loaded, client.timezone, args.detail);
        }),
    );
    const scheduled = list.items.flatMap(({ plan, versions }) =>
      versions
        .filter((version) => version.status === "scheduled")
        .map((version) => planSummary(plan, version, client.timezone, "summary")),
    );
    return {
      client: clientRef(client),
      current:
        effective.plan && effective.version
          ? planSummary(effective.plan, effective.version, client.timezone, args.detail)
          : null,
      drafts,
      scheduled,
    };
  },
});

/** A version made earlier today, or null when the trainer has discarded it since. */
async function loadVersion(ctx: McpToolContext, ref: VersionRef): Promise<PlanVersion | null> {
  return ctx.rest.get<PlanVersion>(versionPath(ref)).catch((error: unknown) => {
    if (error instanceof McpRestError && error.status === 404) return null;
    throw error;
  });
}

async function loadRow(ctx: McpToolContext, ref: VersionRef): Promise<PlanVersionRow | null> {
  const version = await loadVersion(ctx, ref);
  if (!version) return null;
  const { plan } = await ctx.rest.get<PlanWithVersions>(`/plans/${ref.planId}`);
  return { plan, version };
}

const refOf = (row: PlanVersionRow): VersionRef => ({ planId: row.plan.id, versionId: row.version.id });

/** The title stays as it is: a draft must not rename the plan the client is on. */
async function saveOps(ctx: McpToolContext, row: PlanVersionRow, ops: readonly ContentOp[]): Promise<PlanVersionRow> {
  const content = await applyContentOps(ctx, row.version.content, ops);
  const body = { expectedRecordVersion: row.version.recordVersion, content };
  assertBodyFits(body);
  return { plan: row.plan, version: await ctx.rest.put<PlanVersion>(versionPath(refOf(row)), body) };
}

/** For a copy that is already saved: "nothing was changed" would be false if the ops then fail. */
async function saveOpsOnCopy(
  ctx: McpToolContext,
  copy: PlanVersionRow,
  ops: readonly ContentOp[],
): Promise<{ row: PlanVersionRow; unapplied: string | null }> {
  try {
    return { row: await saveOps(ctx, copy, ops), unapplied: null };
  } catch (error) {
    if (error instanceof McpToolError) {
      return { row: copy, unapplied: error.message.replace(/^Nothing was (changed|saved)\. /, "") };
    }
    if (error instanceof McpRestError) return { row: copy, unapplied: "FitBud could not save them." };
    throw error;
  }
}

const unappliedText = (unapplied: string | null) =>
  unapplied ? ` Your edits were not applied: ${unapplied} Use edit_plan_draft to try them again.` : "";

/** The open draft the app would open: the one touched last. */
async function openDraft(ctx: McpToolContext, client: McpClient): Promise<VersionRef | null> {
  const list = await ctx.rest.get<PlanListResponse>(`/plans/relationships/${client.relationshipId}`, {
    versionStatus: "draft",
    limit: 50,
  });
  const [newest] = list.items
    .flatMap(({ versions }) => versions.filter((version) => version.status === "draft"))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return newest ? { planId: newest.planId, versionId: newest.id } : null;
}

export const draftClientPlan = defineTool({
  name: "draft_client_plan",
  title: "Create a client plan draft",
  description:
    "Makes a draft for one client and applies up to 20 edit ops in the same call. With templateId it copies the template: an open draft, or a draft of the current plan, gets that template's workouts or meals in place of its own. Without templateId it needs ops that add at least one day or meal, and the client must not have a plan yet. Never publishes.",
  input: {
    relationshipId,
    templateId: z.guid().optional(),
    title: z.string().trim().min(1).max(160).optional().describe("Used only when the client has no plan yet."),
    ops: z.array(contentOp).max(20).optional().describe("After a template copy, pick days and meals by name or weekday."),
    detail: detailLevel,
  },
  access: "write",
  capability: "plans",
  minLevel: "draft",
  run: async (ctx, args) => {
    const client = await writableClient(ctx, args.relationshipId);
    const base = `/plans/relationships/${client.relationshipId}`;
    const ops = args.ops ?? [];
    let unapplied: string | null = null;
    let replacedDraft = false;

    const { value: row, repeat } = await onceToday<VersionRef, PlanVersionRow>(
      ctx,
      "draft_client_plan",
      [client.relationshipId, args.templateId ?? null, args.title ?? null, ops],
      {
        stored: (ref) => loadRow(ctx, ref),
        run: async (key) => {
          if (!args.templateId) {
            const existing = await ctx.rest.get<PlanListResponse>(base, { limit: 1 });
            if (existing.items.length > 0) {
              throw new McpToolError(
                "Nothing was saved. This client already has a plan. Use edit_plan_draft, or start from a template.",
              );
            }
            const content = await applyContentOps(ctx, EMPTY_CONTENT, ops);
            if (content.workoutDays.length + content.mealPrescriptions.length === 0) {
              throw new McpToolError("Nothing was saved. Add at least one day or meal with add_day or add_meal, or pass templateId.");
            }
            const body = { title: args.title ?? "Draft plan", content };
            assertBodyFits(body);
            const created = await ctx.rest.post<CreatePlanResponse>(base, body, key);
            return { ref: refOf(created), value: created };
          }
          const copied = await ctx.rest.post<ApplyPlanTemplateResponse>(
            `${base}/from-template`,
            { templateId: args.templateId, title: args.title },
            key,
          );
          replacedDraft = copied.updatedExistingDraft;
          const draft: PlanVersionRow = { plan: copied.plan, version: copied.version };
          if (ops.length === 0) return { ref: refOf(draft), value: draft };
          const edited = await saveOpsOnCopy(ctx, draft, ops);
          unapplied = edited.unapplied;
          return { ref: unapplied ? null : refOf(edited.row), value: edited.row };
        },
      },
    );
    const start = repeat
      ? "This draft was already made today. Nothing new was added."
      : replacedDraft
        ? "The template replaced its part of the draft that was already open."
        : "Draft ready.";
    return {
      client: clientRef(client),
      draft: planSummary(row.plan, row.version, client.timezone, args.detail),
      result: `${start}${unappliedText(unapplied)} It is not published.`,
    };
  },
});

export const editPlanDraft = defineTool({
  name: "edit_plan_draft",
  title: "Edit a client plan draft",
  description:
    "Applies up to 20 ops to one draft. Pass planId and versionId, or relationshipId for the client's open draft. If the client has only a live plan, this makes a draft of it first and the live plan stays as it is. Never publishes.",
  input: {
    relationshipId: relationshipId.optional(),
    planId: z.guid().optional(),
    versionId: z.guid().optional(),
    expectedRecordVersion: z
      .number()
      .int()
      .nonnegative()
      .describe("recordVersion of the draft, or of the live plan when there is no draft, from get_client_plan."),
    ops: z.array(contentOp).min(1).max(20),
    detail: detailLevel,
  },
  access: "write",
  capability: "plans",
  minLevel: "draft",
  run: async (ctx, args) => {
    let client: McpClient;
    let target: VersionRef | null = null;
    if (args.planId && args.versionId) {
      const { plan } = await ctx.rest.get<PlanWithVersions>(`/plans/${args.planId}`);
      client = await writableClient(ctx, plan.coachingRelationshipId);
      if (args.relationshipId && args.relationshipId.toLowerCase() !== client.relationshipId) {
        throw new McpToolError("Nothing was changed. That plan belongs to a different client.", "denied");
      }
      target = { planId: args.planId, versionId: args.versionId };
    } else if (args.relationshipId && !args.planId && !args.versionId) {
      client = await writableClient(ctx, args.relationshipId);
    } else {
      throw new McpToolError("Nothing was changed. Pass planId and versionId together, or only relationshipId.");
    }

    let unapplied: string | null = null;
    const { value: row, repeat } = await onceToday<VersionRef, PlanVersionRow>(
      ctx,
      "edit_plan_draft",
      [client.relationshipId, target, args.expectedRecordVersion, args.ops],
      {
        stored: (ref) => loadRow(ctx, ref),
        run: async (key) => {
          const conflict = () =>
            new McpToolError("Nothing was changed. Someone else updated this plan. Load it again and retry.", "denied");
          const draft = target ?? (await openDraft(ctx, client));
          if (draft) {
            const loaded = await loadRow(ctx, draft);
            if (!loaded) throw new McpToolError("Plan not found.", "denied");
            if (loaded.version.status !== "draft") {
              throw new McpToolError(
                "Nothing was changed. That plan version is published and cannot be edited. Pass only relationshipId to work on a new draft.",
                "denied",
              );
            }
            if (loaded.version.recordVersion !== args.expectedRecordVersion) throw conflict();
            const saved = await saveOps(ctx, loaded, args.ops);
            return { ref: refOf(saved), value: saved };
          }
          const live = await ctx.rest.get<EffectivePlanResponse>(
            `/plans/relationships/${client.relationshipId}/effective`,
          );
          if (!live.plan || !live.version) {
            throw new McpToolError("Nothing was changed. This client has no plan to edit. Use draft_client_plan.");
          }
          if (live.version.recordVersion !== args.expectedRecordVersion) throw conflict();
          // Refuse bad ops before a draft exists, so a refusal leaves nothing behind.
          await applyContentOps(ctx, live.version.content, args.ops);
          const copy = await ctx.rest.post<PlanVersion>(
            `/plans/${live.plan.id}/versions`,
            { sourceVersionId: live.version.id, asAdjustment: true },
            key,
          );
          const saved = await saveOpsOnCopy(ctx, { plan: live.plan, version: copy }, args.ops);
          unapplied = saved.unapplied;
          return { ref: unapplied ? null : refOf(saved.row), value: saved.row };
        },
      },
    );
    return {
      client: clientRef(client),
      draft: planSummary(row.plan, row.version, client.timezone, args.detail),
      result: repeat
        ? "These edits were already saved today. Nothing new was changed."
        : unapplied
          ? `A draft of the current plan was made.${unappliedText(unapplied)} It is not published.`
          : "Draft updated. It is not published.",
    };
  },
});

/** The same window the app's Assign plan form sends. */
const ASSIGN_WINDOW_DAYS = 7;
const ASSIGN_WEEKS = 8;

function assignRequest(from: string, timezone: string): AssignPlanVersionRequest {
  return {
    window: ASSIGN_WINDOW_DAYS,
    effectiveFrom: localDateTimeToUtcIso(from, timezone),
    effectiveTo: localDateTimeToUtcIso(addDaysToLocalDate(from, ASSIGN_WEEKS * 7 - 1), timezone, 23, 59, 59),
    windowFrom: from,
    windowTo: addDaysToLocalDate(from, ASSIGN_WINDOW_DAYS - 1),
    notifyClient: true,
    dryRun: false,
  };
}

type PublishOutcome =
  | { version: PlanVersion; assigned?: AssignPlanVersionResponse; unscheduled?: boolean }
  | { differences: string[] };

export const publishClientPlan = defineTool({
  name: "publish_client_plan",
  title: "Publish or assign a plan draft",
  description:
    "Puts a draft live for the client. confirm must be true. immediate: live now. scheduled: live from effectiveFrom. assign: live from effectiveFrom or today for 8 weeks, with the first week of workouts and meals scheduled and the client told. If the plan differs from the coaching setup, it returns the differences and publishes nothing; call again with acknowledgeConsistency true only after the trainer accepts them.",
  input: {
    planId: z.guid(),
    versionId: z.guid(),
    expectedRecordVersion: z.number().int().nonnegative(),
    mode: z.enum(["immediate", "scheduled", "assign"]).default("immediate"),
    effectiveFrom: localDate.optional().describe("First day in the client's time zone, YYYY-MM-DD. Required for scheduled."),
    acknowledgeConsistency: z.boolean().optional(),
    confirm: confirmTrue,
  },
  access: "write",
  capability: "plans",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const ref: VersionRef = { planId: args.planId, versionId: args.versionId };
    const { plan } = await ctx.rest.get<PlanWithVersions>(`/plans/${args.planId}`);
    const client = await writableClient(ctx, plan.coachingRelationshipId);
    const today = formatLocalDate(new Date(ctx.startedAt), client.timezone);
    if (args.mode === "immediate" && args.effectiveFrom) {
      throw new McpToolError("Nothing was published. Use mode scheduled or assign to choose a start day.");
    }
    if (args.mode === "scheduled" && (!args.effectiveFrom || args.effectiveFrom <= today)) {
      throw new McpToolError("Nothing was published. Scheduling needs effectiveFrom on a later day.");
    }
    if (args.effectiveFrom && args.effectiveFrom < today) {
      throw new McpToolError("Nothing was published. The plan can't start in the past.");
    }

    const { value, repeat } = await onceToday<VersionRef & { outcome: string }, PublishOutcome>(
      ctx,
      "publish_client_plan",
      [ref, args.expectedRecordVersion, args.mode, args.effectiveFrom ?? null],
      {
        stored: async ({ outcome }) => {
          const version = await loadVersion(ctx, ref);
          return version && version.status !== "draft" ? { version, unscheduled: outcome === "unscheduled" } : null;
        },
        run: async (key) => {
          const path = versionPath(ref);
          const draft = await ctx.rest.post<PlanVersion>(`${path}/preview`, {});
          if (draft.status !== "draft") {
            throw new McpToolError("Nothing was published. That version is not a draft any more.", "denied");
          }
          if (draft.recordVersion !== args.expectedRecordVersion) {
            throw new McpToolError(
              "Nothing was published. Someone else updated this draft. Load it again and show the trainer what changed.",
              "denied",
            );
          }
          const check = await ctx.rest.get<PlanConsistencyResponse>(`${path}/consistency`);
          if (check.warnings.length > 0 && !check.acknowledged) {
            if (!args.acknowledgeConsistency) {
              return { ref: null, value: { differences: check.warnings.map((warning) => warning.message) } };
            }
            await ctx.rest.post(`${path}/consistency-acknowledgement`, { fingerprint: check.fingerprint });
          }
          if (args.mode === "assign") {
            const body = assignRequest(args.effectiveFrom ?? today, client.timezone);
            const assigned = await ctx.rest
              .post<AssignPlanVersionResponse>(`${path}/assign`, body, key)
              .catch((error: unknown) => {
                if (error instanceof McpRestError && error.code === "GENERATION_FAILED") return null;
                throw error;
              });
            const version = (await loadVersion(ctx, ref))!;
            if (assigned) return { ref: { ...ref, outcome: "done" }, value: { version, assigned } };
            // REST publishes first and schedules second, so the plan may be live by now.
            if (version.status === "draft") throw new McpToolError(TRY_AGAIN);
            return { ref: { ...ref, outcome: "unscheduled" }, value: { version, unscheduled: true } };
          }
          const body: PublishPlanRequest = {
            expectedRecordVersion: args.expectedRecordVersion,
            mode: args.mode,
            effectiveFrom: args.effectiveFrom && localDateTimeToUtcIso(args.effectiveFrom, client.timezone),
          };
          const version = await ctx.rest.post<PlanVersion>(`${path}/publish`, body, key);
          return { ref: { ...ref, outcome: "done" }, value: { version } };
        },
      },
    );

    if ("differences" in value) {
      return {
        client: clientRef(client),
        result: "Not published. This plan differs from the coaching setup. Show the trainer these differences first.",
        differences: value.differences,
      };
    }
    const { version, assigned, unscheduled } = value;
    return {
      client: clientRef(client),
      planId: args.planId,
      versionId: args.versionId,
      versionNumber: version.versionNumber,
      status: version.status,
      effectiveFrom: dayOfOrNull(version.effectiveFrom, client.timezone),
      ...(assigned
        ? { workoutsCreated: assigned.created.workouts, mealsCreated: assigned.created.meals, days: assigned.dates.map(formatDay) }
        : {}),
      result: unscheduled
        ? "The plan was published, but FitBud could not finish scheduling its first week. Check the plan in FitBud."
        : repeat
          ? "This was already published today. Nothing new was changed."
          : args.mode === "scheduled"
            ? "Scheduled."
            : args.mode === "assign"
              ? "Published and assigned. The client was told."
              : "Published.",
    };
  },
});
