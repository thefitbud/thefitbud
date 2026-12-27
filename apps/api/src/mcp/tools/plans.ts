import type {
  CreatePlanResponse,
  EffectivePlanResponse,
  Plan,
  PlanContent,
  PlanListResponse,
  PlanVersion,
  PlanVersionSummary,
  PublishPlanRequest,
} from "@fitbud/contracts";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { dayOfOrNull } from "../time.js";
import { CONFIRM_REQUIRED, defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { derivedKey } from "./derived-key.js";
import { clientRef, confirmTrue, detailLevel, relationshipId } from "./shared.js";

type PlanVersionRow = {
  plan: Plan;
  version: PlanVersion;
};

const renameDayOp = z.object({
  op: z.literal("rename_day"),
  dayId: z.guid().optional(),
  dayName: z.string().trim().min(1).max(120).optional(),
  weekday: z.number().int().min(0).max(6).optional(),
  name: z.string().trim().min(1).max(120),
});
const setInstructionsOp = z.object({
  op: z.literal("set_instructions"),
  dayId: z.guid().optional(),
  dayName: z.string().trim().min(1).max(120).optional(),
  instructions: z.string().trim().max(2000).nullable(),
});
const addExerciseOp = z.object({
  op: z.literal("add_exercise"),
  dayId: z.guid().optional(),
  dayName: z.string().trim().min(1).max(120).optional(),
  weekday: z.number().int().min(0).max(6).optional(),
  libraryItemId: z.guid(),
  name: z.string().trim().min(1).max(120).optional(),
});
const removeExerciseOp = z.object({
  op: z.literal("remove_exercise"),
  dayId: z.guid().optional(),
  dayName: z.string().trim().min(1).max(120).optional(),
  exerciseId: z.guid().optional(),
  exerciseName: z.string().trim().min(1).max(120).optional(),
});
const setDayExercisesOp = z.object({
  op: z.literal("set_day_exercises"),
  dayId: z.guid().optional(),
  dayName: z.string().trim().min(1).max(120).optional(),
  weekday: z.number().int().min(0).max(6).optional(),
  exercises: z
    .array(
      z.object({
        libraryItemId: z.guid().optional(),
        name: z.string().trim().min(1).max(120),
        reps: z.number().int().min(1).max(100).optional(),
      }),
    )
    .max(40),
});
const setMealFoodsOp = z.object({
  op: z.literal("set_meal_foods"),
  mealId: z.guid().optional(),
  mealName: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
});

export const planOp = z.discriminatedUnion("op", [
  renameDayOp,
  setInstructionsOp,
  addExerciseOp,
  removeExerciseOp,
  setDayExercisesOp,
  setMealFoodsOp,
]);
type PlanOp = z.infer<typeof planOp>;

function findDay(content: PlanContent, op: { dayId?: string; dayName?: string; weekday?: number }) {
  return content.workoutDays.find((day) => {
    if (op.dayId) return day.id === op.dayId;
    if (op.weekday !== undefined && day.weekday === op.weekday) return true;
    if (op.dayName) return day.name.toLowerCase() === op.dayName.toLowerCase();
    return false;
  });
}

function applyPlanOps(content: PlanContent, ops: PlanOp[]): PlanContent {
  const next = structuredClone(content);
  for (const op of ops) {
    if (op.op === "set_meal_foods") {
      const meal = next.mealPrescriptions.find(
        (m) =>
          (op.mealId && m.id === op.mealId) ||
          (op.mealName && m.name.toLowerCase() === op.mealName.toLowerCase()),
      );
      if (!meal) throw new McpToolError("Nothing was changed. That meal was not found on this draft.");
      if (op.note !== undefined) meal.instructions = op.note;
      continue;
    }
    const day = findDay(next, op);
    if (!day) throw new McpToolError("Nothing was changed. That day was not found on this draft.");
    if (op.op === "rename_day") day.name = op.name;
    else if (op.op === "set_instructions") day.instructions = op.instructions;
    else if (op.op === "remove_exercise") {
      day.exercises = day.exercises.filter((ex) => {
        if (op.exerciseId) return ex.id !== op.exerciseId;
        if (op.exerciseName) return ex.name.toLowerCase() !== op.exerciseName.toLowerCase();
        return true;
      });
    } else if (op.op === "add_exercise") {
      day.exercises.push({
        id: crypto.randomUUID(),
        order: day.exercises.length + 1,
        name: op.name ?? "Exercise",
        instructions: null,
        primaryMuscles: [],
        secondaryMuscles: [],
        equipment: [],
        difficulty: null,
        setTargets: [{ id: crypto.randomUUID(), order: 1, reps: 10, loadLabel: null, rpe: null }],
        sourceExerciseLibraryItemId: op.libraryItemId,
      });
    } else if (op.op === "set_day_exercises") {
      day.exercises = op.exercises.map((ex, index) => ({
        id: crypto.randomUUID(),
        order: index + 1,
        name: ex.name,
        instructions: null,
        primaryMuscles: [],
        secondaryMuscles: [],
        equipment: [],
        difficulty: null,
        setTargets: [
          {
            id: crypto.randomUUID(),
            order: 1,
            reps: ex.reps ?? 10,
            loadLabel: null,
            rpe: null,
          },
        ],
        sourceExerciseLibraryItemId: ex.libraryItemId,
      }));
    }
  }
  return next;
}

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
  return {
    ...base,
    workoutDays: content.workoutDays.map((day) => ({
      id: day.id,
      name: day.name,
      weekday: day.weekday ?? null,
      exercises: day.exercises.map((ex) => ({
        id: ex.id,
        name: ex.name,
        libraryId: ex.sourceExerciseLibraryItemId ?? null,
      })),
    })),
    meals: content.mealPrescriptions.map((meal) => ({
      id: meal.id,
      name: meal.name,
      foodCount: meal.items.length,
    })),
  };
}

export const getClientPlan = defineTool({
  name: "get_client_plan",
  title: "One client's plan and drafts",
  description:
    "Current plan plus any open draft (id, recordVersion) and a scheduled version. Default detail=summary. Use detail=full for day and exercise names.",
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
    const drafts = list.items.flatMap(({ plan, versions }) =>
      versions
        .filter((version) => version.status === "draft")
        .map((version) => planSummary(plan, version, client.timezone, args.detail)),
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

async function putDraft(
  ctx: McpToolContext,
  plan: Plan,
  versionId: string,
  expectedRecordVersion: number,
  content: PlanContent,
): Promise<PlanVersionRow> {
  // REST returns the version only.
  const version = await ctx.rest.put<PlanVersion>(`/plans/${plan.id}/versions/${versionId}`, {
    expectedRecordVersion,
    title: plan.title,
    content,
  });
  return { plan, version };
}

export const draftClientPlan = defineTool({
  name: "draft_client_plan",
  title: "Create a client plan draft",
  description:
    "Creates a blank draft or copies a template into a draft for one client, then optionally applies up to 20 edit ops in the same call. Does not publish. Returns planId, versionId, recordVersion and a short summary.",
  input: {
    relationshipId,
    templateId: z.guid().optional(),
    title: z.string().trim().min(1).max(160).optional(),
    ops: z.array(planOp).max(20).optional(),
    detail: detailLevel,
  },
  access: "write",
  capability: "plans",
  minLevel: "draft",
  run: async (ctx, args) => {
    const client = await ctx.client(args.relationshipId);
    const base = `/plans/relationships/${client.relationshipId}`;
    let created: CreatePlanResponse;
    if (args.templateId) {
      created = await ctx.rest.post<CreatePlanResponse>(
        `${base}/from-template`,
        { templateId: args.templateId, title: args.title },
        await derivedKey(ctx, "draft_client_plan", [
          client.relationshipId,
          args.templateId,
          args.title ?? null,
        ]),
      );
    } else {
      created = await ctx.rest.post<CreatePlanResponse>(
        base,
        {
          title: args.title ?? "Draft plan",
          content: { workoutDays: [], mealPrescriptions: [] },
        },
        await derivedKey(ctx, "draft_client_plan", [
          client.relationshipId,
          "blank",
          args.title ?? "Draft plan",
        ]),
      );
    }
    let version = created.version;
    let plan = created.plan;
    const ops = args.ops ?? [];
    if (ops.length > 0) {
      const content = applyPlanOps(version.content, ops);
      if (args.title) plan = { ...plan, title: args.title };
      const updated = await putDraft(ctx, plan, version.id, version.recordVersion, content);
      plan = updated.plan;
      version = updated.version;
    }
    return {
      client: clientRef(client),
      draft: planSummary(plan, version, client.timezone, args.detail),
      result: "Draft ready. It is not published.",
    };
  },
});

export const editPlanDraft = defineTool({
  name: "edit_plan_draft",
  title: "Edit a client plan draft",
  description:
    "Loads a draft, applies up to 20 ops, and saves with expectedRecordVersion. If only a live plan exists, creates an adjustment draft first. Published versions cannot be edited in place.",
  input: {
    relationshipId: relationshipId.optional(),
    planId: z.guid().optional(),
    versionId: z.guid().optional(),
    expectedRecordVersion: z.number().int().nonnegative(),
    ops: z.array(planOp).min(1).max(20),
    detail: detailLevel,
  },
  access: "write",
  capability: "plans",
  minLevel: "draft",
  run: async (ctx, args) => {
    let planId = args.planId;
    let versionId = args.versionId;
    let clientRel = args.relationshipId;
    if ((!planId || !versionId) && args.relationshipId) {
      const client = await ctx.client(args.relationshipId);
      clientRel = client.relationshipId;
      const list = await ctx.rest.get<PlanListResponse>(`/plans/relationships/${client.relationshipId}`);
      const draft = list.items.flatMap(({ plan, versions }) =>
        versions.filter((v) => v.status === "draft").map((v) => ({ plan, version: v })),
      )[0];
      if (draft) {
        planId = draft.plan.id;
        versionId = draft.version.id;
      } else {
        const effective = await ctx.rest.get<EffectivePlanResponse>(
          `/plans/relationships/${client.relationshipId}/effective`,
        );
        if (!effective.plan || !effective.version) {
          throw new McpToolError("Nothing was changed. This client has no plan to edit.");
        }
        const created = await ctx.rest.post<CreatePlanResponse>(
          `/plans/${effective.plan.id}/versions`,
          { sourceVersionId: effective.version.id, asAdjustment: true },
          await derivedKey(ctx, "edit_plan_draft", [
            effective.plan.id,
            effective.version.id,
            "adjustment",
          ]),
        );
        planId = created.plan.id;
        versionId = created.version.id;
      }
    }
    if (!planId || !versionId) {
      throw new McpToolError("Edit needs planId and versionId, or relationshipId of a client with a plan.");
    }
    const loaded = await ctx.rest.get<PlanVersion>(`/plans/${planId}/versions/${versionId}`);
    if (loaded.status !== "draft") {
      throw new McpToolError(
        "Nothing was changed. That plan version is published and cannot be edited. Create a new draft instead.",
        "denied",
      );
    }
    const content = applyPlanOps(loaded.content, args.ops);
    const list = clientRel
      ? await ctx.rest.get<PlanListResponse>(`/plans/relationships/${clientRel}`)
      : null;
    const plan =
      list?.items.find((row) => row.plan.id === planId)?.plan ??
      ({
        id: planId,
        title: "Draft",
        coachingRelationshipId: clientRel ?? "",
        createdAt: loaded.createdAt,
        updatedAt: loaded.updatedAt,
      } satisfies Plan);
    const updated = await putDraft(ctx, plan, versionId, args.expectedRecordVersion, content);
    const timezone = clientRel
      ? (await ctx.client(clientRel)).timezone
      : ctx.caller.actor.timezone;
    return {
      ...(clientRel ? { client: clientRef(await ctx.client(clientRel)) } : {}),
      draft: planSummary(updated.plan, updated.version, timezone, args.detail),
      result: "Draft updated. It is not published.",
    };
  },
});

export const publishClientPlan = defineTool({
  name: "publish_client_plan",
  title: "Publish or assign a plan draft",
  description:
    "Previews a draft, then publishes, schedules, or assigns it after the trainer confirms. confirm must be true. Consistency issues are returned and block publish until acknowledgeConsistency is true on a later call.",
  input: {
    planId: z.guid(),
    versionId: z.guid(),
    expectedRecordVersion: z.number().int().nonnegative(),
    mode: z.enum(["immediate", "scheduled", "assign"]).default("immediate"),
    effectiveFrom: z.string().datetime().optional(),
    acknowledgeConsistency: z.boolean().optional(),
    confirm: confirmTrue,
    detail: detailLevel,
  },
  access: "write",
  capability: "plans",
  minLevel: "write",
  run: async (ctx, args) => {
    if (args.confirm !== true) throw new McpToolError(CONFIRM_REQUIRED, "denied");
    const base = `/plans/${args.planId}/versions/${args.versionId}`;
    const preview = await ctx.rest.post<{
      ok: boolean;
      consistencyIssues?: Array<{ code: string; message?: string }>;
    }>(base + "/preview", {}, await derivedKey(ctx, "publish_client_plan", ["preview", args.versionId]));
    if (preview.consistencyIssues && preview.consistencyIssues.length > 0 && !args.acknowledgeConsistency) {
      return {
        result: "Not published. Fix or acknowledge these consistency issues first.",
        consistencyIssues: preview.consistencyIssues.map((issue) => issue.code),
      };
    }
    if (args.acknowledgeConsistency) {
      await ctx.rest.post(
        `${base}/consistency-acknowledgement`,
        { expectedRecordVersion: args.expectedRecordVersion },
        await derivedKey(ctx, "publish_client_plan", ["ack", args.versionId, args.expectedRecordVersion]),
      );
    }
    const key = await derivedKey(ctx, "publish_client_plan", [
      args.mode,
      args.versionId,
      args.expectedRecordVersion,
      args.effectiveFrom ?? null,
    ]);
    if (args.mode === "assign") {
      const assigned = await ctx.rest.post<{
        version: PlanVersion;
        assignmentsCreated?: number;
      }>(`${base}/assign`, { expectedRecordVersion: args.expectedRecordVersion }, key);
      return {
        result: "Published and assigned.",
        versionNumber: assigned.version.versionNumber,
        status: assigned.version.status,
        effectiveFrom: dayOfOrNull(assigned.version.effectiveFrom, ctx.caller.actor.timezone),
        assignmentsCreated: assigned.assignmentsCreated ?? null,
      };
    }
    const body: PublishPlanRequest = {
      expectedRecordVersion: args.expectedRecordVersion,
      mode: args.mode,
      effectiveFrom: args.effectiveFrom,
    };
    const published = await ctx.rest.post<{ version: PlanVersion }>(`${base}/publish`, body, key);
    return {
      result: args.mode === "scheduled" ? "Scheduled." : "Published.",
      versionNumber: published.version.versionNumber,
      status: published.version.status,
      effectiveFrom: dayOfOrNull(published.version.effectiveFrom, ctx.caller.actor.timezone),
    };
  },
});
