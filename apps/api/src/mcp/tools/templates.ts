import type {
  CreatePlanTemplateRequest,
  PlanTemplate,
  UpdatePlanTemplateRequest,
} from "@fitbud/contracts";
import { inferPlanTemplateType } from "@fitbud/core";
import { z } from "zod4";
import { McpRestError } from "../dispatch.js";
import { defineTool, McpToolError, type McpToolContext } from "../tool.js";
import { onceToday } from "./derived-key.js";
import { applyContentOps, assertBodyFits, contentDetail, contentOps, EMPTY_CONTENT, type ContentOp } from "./plan-content.js";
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
  return { ...templateSummary(item), ...contentDetail(item.content) };
}

const templateOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("rename"), title: z.string().trim().min(1).max(160) }),
  ...contentOps,
]);
type TemplateOp = z.infer<typeof templateOp>;

const isContentOp = (op: TemplateOp): op is ContentOp => op.op !== "rename";

function lastTitle(ops: readonly TemplateOp[]): string | undefined {
  return ops.flatMap((op) => (op.op === "rename" ? [op.title] : [])).at(-1);
}

export const getTemplates = defineTool({
  name: "get_templates",
  title: "List or get templates",
  description:
    "Lists the trainer's workout and diet templates, or one template by id. Default detail=summary (id, title, type, updated). detail=full adds days, exercises, meals and foods.",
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

type TemplateRef = { templateId: string };

export const saveTemplate = defineTool({
  name: "save_template",
  title: "Create or edit a template",
  description:
    "Saves one of the trainer's own templates. create: title and ops that add at least one day or meal. fork: copies a global template. from_plan_version: copies a client plan version. edit: up to 20 ops on the trainer's own template. Global templates cannot be edited in place. Show the trainer the title first. Days and meals get new ids on every save.",
  input: {
    mode: z.enum(["create", "fork", "from_plan_version", "edit"]),
    templateId: z.guid().optional().describe("Required for fork and edit."),
    planId: z.guid().optional(),
    versionId: z.guid().optional(),
    title: z.string().trim().min(1).max(160).optional(),
    templateType: z
      .enum(["workout", "nutrition", "combined"])
      .optional()
      .describe("Required for from_plan_version. Otherwise it follows what is in the template."),
    expectedRecordVersion: z.number().int().nonnegative().optional().describe("Required for edit."),
    ops: z.array(templateOp).max(20).optional().describe("For create and edit only."),
  },
  access: "write",
  capability: "templates",
  minLevel: "draft",
  run: async (ctx, args) => {
    const { mode, templateId, planId, versionId, title, templateType, expectedRecordVersion } = args;
    const ops = args.ops ?? [];
    if (ops.length > 0 && (mode === "fork" || mode === "from_plan_version")) {
      throw new McpToolError("Nothing was saved. Copy the template first, then edit the copy.");
    }

    const write = async (key: string): Promise<PlanTemplate> => {
      if (mode === "fork") {
        if (!templateId) throw new McpToolError("Fork needs templateId.");
        return ctx.rest.post<PlanTemplate>(`/templates/${templateId}/fork`, { title }, key);
      }
      if (mode === "from_plan_version") {
        if (!planId || !versionId || !title || !templateType) {
          throw new McpToolError("from_plan_version needs planId, versionId, title and templateType.");
        }
        return ctx.rest.post<PlanTemplate>("/templates/from-plan-version", { planId, versionId, title, templateType }, key);
      }
      if (mode === "create") {
        const newTitle = lastTitle(ops) ?? title;
        if (!newTitle) throw new McpToolError("Create needs a title.");
        const content = await applyContentOps(ctx, EMPTY_CONTENT, ops.filter(isContentOp));
        if (content.workoutDays.length + content.mealPrescriptions.length === 0) {
          throw new McpToolError("Nothing was saved. Add at least one day or meal with add_day or add_meal.");
        }
        const body: CreatePlanTemplateRequest = {
          title: newTitle,
          templateType: templateType ?? inferPlanTemplateType(content),
          content,
        };
        assertBodyFits(body);
        return ctx.rest.post<PlanTemplate>("/templates", body, key);
      }
      if (!templateId || expectedRecordVersion === undefined) {
        throw new McpToolError("Edit needs templateId and expectedRecordVersion.");
      }
      if (ops.length === 0 && !title) throw new McpToolError("Edit needs ops or a new title.");
      const current = await loadOwnTemplate(ctx, templateId);
      const content = await applyContentOps(ctx, current.content, ops.filter(isContentOp));
      const body: UpdatePlanTemplateRequest = {
        expectedRecordVersion,
        title: lastTitle(ops) ?? title ?? current.title,
        templateType: templateType ?? inferPlanTemplateType(content),
        content,
      };
      assertBodyFits(body);
      return ctx.rest.put<PlanTemplate>(`/templates/${templateId}`, body);
    };

    const { value: saved, repeat } = await onceToday<TemplateRef, PlanTemplate>(
      ctx,
      "save_template",
      [mode, templateId ?? null, planId ?? null, versionId ?? null, title ?? null, templateType ?? null, expectedRecordVersion ?? null, ops],
      {
        stored: (ref) =>
          ctx.rest.get<PlanTemplate>(`/templates/${ref.templateId}`).catch((error: unknown) => {
            if (error instanceof McpRestError && error.status === 404) return null;
            throw error;
          }),
        run: async (key) => {
          const value = await write(key);
          return { ref: { templateId: value.id }, value };
        },
      },
    );
    return {
      template: templateSummary(saved),
      result: repeat ? "This was already saved today. Nothing new was added." : mode === "edit" ? "Updated." : "Saved in your templates.",
    };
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
