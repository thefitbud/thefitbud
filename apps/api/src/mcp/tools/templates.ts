import type {
  CreatePlanTemplateRequest,
  PlanContent,
  PlanTemplate,
  UpdatePlanTemplateRequest,
} from "@fitbud/contracts";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { derivedKey } from "./derived-key.js";
import { cursor, detailLevel, pageLimit } from "./shared.js";

type TemplateList = { items: PlanTemplate[]; nextCursor: string | null };

function templateSummary(item: PlanTemplate) {
  return {
    id: item.id,
    title: item.title,
    type: item.templateType,
    ownership: item.ownership,
    recordVersion: item.recordVersion,
    updatedAt: item.updatedAt,
  };
}

function templateFull(item: PlanTemplate) {
  return {
    ...templateSummary(item),
    workoutDays: item.content.workoutDays.map((day) => ({
      id: day.id,
      name: day.name,
      weekday: day.weekday ?? null,
      exerciseCount: day.exercises.length,
      exercises: day.exercises.map((ex) => ({
        id: ex.id,
        name: ex.name,
        libraryId: ex.sourceExerciseLibraryItemId ?? null,
      })),
    })),
    meals: item.content.mealPrescriptions.map((meal) => ({
      id: meal.id,
      name: meal.name,
      foodCount: meal.items.length,
    })),
  };
}

const renameOp = z.object({
  op: z.literal("rename"),
  title: z.string().trim().min(1).max(160),
});
const renameDayOp = z.object({
  op: z.literal("rename_day"),
  dayId: z.guid(),
  name: z.string().trim().min(1).max(120),
});
const addExerciseOp = z.object({
  op: z.literal("add_exercise"),
  dayId: z.guid(),
  libraryItemId: z.guid(),
  name: z.string().trim().min(1).max(120).optional(),
});
const removeExerciseOp = z.object({
  op: z.literal("remove_exercise"),
  dayId: z.guid(),
  exerciseId: z.guid(),
});
const templateOp = z.discriminatedUnion("op", [renameOp, renameDayOp, addExerciseOp, removeExerciseOp]);

function applyTemplateOps(content: PlanContent, title: string, ops: z.infer<typeof templateOp>[]): {
  title: string;
  content: PlanContent;
} {
  let nextTitle = title;
  const next = structuredClone(content);
  for (const op of ops) {
    if (op.op === "rename") {
      nextTitle = op.title;
      continue;
    }
    const day = next.workoutDays.find((d) => d.id === op.dayId);
    if (!day) throw new McpToolError("Nothing was changed. That day was not found on this template.");
    if (op.op === "rename_day") {
      day.name = op.name;
    } else if (op.op === "remove_exercise") {
      day.exercises = day.exercises.filter((ex) => ex.id !== op.exerciseId);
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
    }
  }
  return { title: nextTitle, content: next };
}

export const getTemplates = defineTool({
  name: "get_templates",
  title: "List or get templates",
  description:
    "Lists the trainer's workout and diet templates, or one template by id. Default detail=summary (id, title, type, updated). detail=full adds day and meal names.",
  input: {
    templateId: z.guid().optional(),
    type: z.enum(["workout", "nutrition", "combined"]).optional(),
    limit: pageLimit(15),
    cursor,
    detail: detailLevel,
  },
  access: "read",
  capability: "templates",
  run: async ({ rest }, args) => {
    if (args.templateId) {
      const item = await rest.get<PlanTemplate>(`/templates/${args.templateId}`).catch((error: unknown) => {
        if (error instanceof McpRestError && (error.status === 404 || error.status === 403)) {
          throw new McpToolError("Template not found.", "denied");
        }
        throw error;
      });
      return { template: args.detail === "full" ? templateFull(item) : templateSummary(item) };
    }
    const page = await rest.get<TemplateList>("/templates", {
      templateType: args.type,
      limit: args.limit,
      cursor: args.cursor,
    });
    return {
      templates: page.items.map((item) =>
        args.detail === "full" ? templateFull(item) : templateSummary(item),
      ),
      nextCursor: page.nextCursor,
    };
  },
});

export const saveTemplate = defineTool({
  name: "save_template",
  title: "Create or edit a template",
  description:
    "Creates a trainer-owned template, forks a global one, copies from a plan version, or edits with up to 20 ops. Global templates cannot be edited in place. Show the trainer the title first. Stale record versions are refused.",
  input: {
    mode: z.enum(["create", "fork", "from_plan_version", "edit"]),
    templateId: z.guid().optional().describe("Required for fork and edit."),
    planId: z.guid().optional(),
    versionId: z.guid().optional(),
    title: z.string().trim().min(1).max(160).optional(),
    templateType: z.enum(["workout", "nutrition", "combined"]).optional(),
    expectedRecordVersion: z.number().int().nonnegative().optional(),
    ops: z.array(templateOp).max(20).optional(),
  },
  access: "write",
  capability: "templates",
  minLevel: "draft",
  run: async (ctx, args) => {
    if (args.mode === "create") {
      if (!args.title || !args.templateType) {
        throw new McpToolError("Create needs a title and templateType.");
      }
      const body: CreatePlanTemplateRequest = {
        title: args.title,
        templateType: args.templateType,
        content: { workoutDays: [], mealPrescriptions: [] },
      };
      const saved = await ctx.rest.post<PlanTemplate>(
        "/templates",
        body,
        await derivedKey(ctx, "save_template", ["create", args.title, args.templateType]),
      );
      return { template: templateSummary(saved), result: "Created." };
    }
    if (args.mode === "fork") {
      if (!args.templateId) throw new McpToolError("Fork needs templateId.");
      const saved = await ctx.rest.post<PlanTemplate>(
        `/templates/${args.templateId}/fork`,
        { title: args.title },
        await derivedKey(ctx, "save_template", ["fork", args.templateId, args.title ?? null]),
      );
      return { template: templateSummary(saved), result: "Forked into your templates." };
    }
    if (args.mode === "from_plan_version") {
      if (!args.planId || !args.versionId || !args.title || !args.templateType) {
        throw new McpToolError("from_plan_version needs planId, versionId, title and templateType.");
      }
      const saved = await ctx.rest.post<PlanTemplate>(
        "/templates/from-plan-version",
        {
          planId: args.planId,
          versionId: args.versionId,
          title: args.title,
          templateType: args.templateType,
        },
        await derivedKey(ctx, "save_template", [
          "from_plan_version",
          args.planId,
          args.versionId,
          args.title,
        ]),
      );
      return { template: templateSummary(saved), result: "Saved from plan version." };
    }
    // edit
    if (!args.templateId || args.expectedRecordVersion === undefined) {
      throw new McpToolError("Edit needs templateId and expectedRecordVersion.");
    }
    const current = await loadOwnTemplate(ctx, args.templateId);
    const ops = args.ops ?? [];
    if (ops.length === 0 && !args.title && !args.templateType) {
      throw new McpToolError("Edit needs ops, a new title, or a new templateType.");
    }
    const applied = applyTemplateOps(current.content, args.title ?? current.title, ops);
    const body: UpdatePlanTemplateRequest = {
      expectedRecordVersion: args.expectedRecordVersion,
      title: applied.title,
      templateType: args.templateType ?? current.templateType,
      content: applied.content,
    };
    const encoded = JSON.stringify(body);
    if (encoded.length > 60_000) {
      throw new McpToolError("Those edits are too large for one call. Send fewer ops.");
    }
    const saved = await ctx.rest.put<PlanTemplate>(`/templates/${args.templateId}`, body).catch((error: unknown) => {
      if (error instanceof McpRestError && error.code === "TEMPLATE_VERSION_CONFLICT") {
        throw new McpToolError(
          "Nothing was changed. Someone else updated this template. Load it again and retry.",
          "denied",
        );
      }
      throw error;
    });
    return { template: templateSummary(saved), result: "Updated." };
  },
});

async function loadOwnTemplate(ctx: McpToolContext, templateId: string): Promise<PlanTemplate> {
  const item = await ctx.rest.get<PlanTemplate>(`/templates/${templateId}`).catch((error: unknown) => {
    if (error instanceof McpRestError && (error.status === 404 || error.status === 403)) {
      throw new McpToolError("Template not found.", "denied");
    }
    throw error;
  });
  if (item.ownership === "global") {
    throw new McpToolError(
      "Nothing was changed. Global templates cannot be edited. Fork one into your own library first.",
      "denied",
    );
  }
  return item;
}
