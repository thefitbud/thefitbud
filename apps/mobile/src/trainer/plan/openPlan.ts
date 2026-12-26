/** Opens a plan or template in the editor: finds or creates the draft it edits. */
import { ApiClientError, type FitBudApiClient } from "@fitbud/api-client";
import type { ClientWorkspace, PlanContent, PlanTemplateType } from "@fitbud/contracts";
import { inferPlanTemplateType } from "@fitbud/core";
import { blankContent } from "./planEdit";
import type { DraftStore, StoredDraft } from "./usePlanDraft";

/** Where the editor lands: a session or meal of the plan. */
export type EditorFocus = {
  sessionId?: string;
  mealId?: string;
  side?: "training" | "nutrition";
};

export type PlanEditorTarget =
  | {
      owner: "client";
      relationshipId: string;
      displayName: string;
      focus?: EditorFocus | undefined;
      start:
        /** The draft the client has, else a copy of the live plan to change. */
        | { kind: "edit" }
        | { kind: "blank"; templateType: PlanTemplateType; title: string }
        /** `replaces`: the draft the coach agreed to replace, as they saw it. */
        | { kind: "template"; templateId: string; replaces?: number | undefined };
    }
  | {
      owner: "template";
      start:
        | { kind: "edit"; templateId: string }
        | { kind: "copy"; templateId: string }
        | { kind: "blank"; templateType: PlanTemplateType; title: string };
    };

/** The client a draft is for, and what publishing needs to know about them. */
export type EditorClient = {
  relationshipId: string;
  name: string;
  timeZone: string;
  /** The plan the client follows today; null when there is none. */
  live: PlanContent | null;
  /** What coaching is set to; null until it is set up, and until then nothing is scheduled. */
  expected: { sessionsPerWeek: number; mealsPerDay: number } | null;
};

export type OpenedPlan = {
  draft: StoredDraft;
  store: DraftStore;
  /** "Draft · v4", or null for a template. */
  versionNumber: number | null;
  /** A copy of the live plan made by opening the editor: left untouched, it is thrown away. */
  isNew: boolean;
  remove: () => Promise<void>;
  client: (EditorClient & { planId: string; versionId: string }) | null;
  templateId: string | null;
};

export type ClientDraft = {
  planId: string;
  versionId: string;
  versionNumber: number;
  recordVersion: number;
  title: string;
};

/** The client's newest unpublished version, if there is one. */
export async function findClientDraft(
  api: FitBudApiClient,
  relationshipId: string,
): Promise<ClientDraft | null> {
  const page = await api.listPlans(relationshipId, { versionStatus: "draft" });
  const drafts = page.items
    .flatMap(({ plan, versions }) =>
      versions
        .filter((version) => version.status === "draft")
        .map((version) => ({
          planId: plan.id,
          versionId: version.id,
          versionNumber: version.versionNumber,
          recordVersion: version.recordVersion,
          title: plan.title,
          updatedAt: version.updatedAt,
        })),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return drafts[0] ?? null;
}

function clientOf(
  relationshipId: string,
  displayName: string,
  workspace: ClientWorkspace,
): EditorClient {
  const configuration = workspace.configuration.configuration;
  return {
    relationshipId,
    name: workspace.header.traineeDisplayName || displayName,
    timeZone: workspace.header.traineeTimezone ?? "Asia/Kolkata",
    live: workspace.plan.version?.content ?? null,
    expected: configuration
      ? {
          sessionsPerWeek: configuration.workout.sessionsPerWeek,
          mealsPerDay: configuration.nutrition.mealsPerDay,
        }
      : null,
  };
}

/**
 * One request to open the editor, kept across retries: the key, and the empty
 * plan sent with it, so a second try is the same request and not a new one.
 */
export type OpenRequest = { key: string; blank?: PlanContent };

async function openClientPlan(
  api: FitBudApiClient,
  target: Extract<PlanEditorTarget, { owner: "client" }>,
  request: OpenRequest,
): Promise<OpenedPlan> {
  const { key } = request;
  const { relationshipId, start } = target;
  const workspace = await api.getClientWorkspace(relationshipId);
  const live = workspace.plan;
  let title: string;
  let isNew = false;
  let version;

  // Never a second draft: one saved since the page was read is opened instead.
  const waiting = start.kind === "template" ? null : await findClientDraft(api, relationshipId);
  if (waiting) {
    title = waiting.title;
    version = await api.getPlanVersion(waiting.planId, waiting.versionId);
  } else if (start.kind === "blank") {
    const made = await api.createPlan(
      relationshipId,
      { title: start.title, content: (request.blank ??= blankContent(start.templateType)) },
      key,
    );
    title = made.plan.title;
    version = made.version;
  } else if (start.kind === "template") {
    const made = await api.applyPlanTemplate(
      relationshipId,
      {
        templateId: start.templateId,
        ...(start.replaces == null ? {} : { expectedRecordVersion: start.replaces }),
      },
      key,
    );
    title = made.plan.title;
    version = made.version;
  } else if (live.plan && live.version) {
    title = live.plan.title;
    version = await api.createPlanDraftFromVersion(
      live.plan.id,
      { sourceVersionId: live.version.id, asAdjustment: true },
      key,
    );
    isNew = true;
  } else {
    throw new Error("No plan to edit");
  }

  const { planId, id: versionId } = version;
  let storedTitle = title;
  return {
    draft: { title, content: version.content, recordVersion: version.recordVersion },
    versionNumber: version.versionNumber,
    isNew,
    templateId: null,
    client: { ...clientOf(relationshipId, target.displayName, workspace), planId, versionId },
    remove: () => api.discardPlanDraft(planId, versionId).then(() => undefined),
    store: {
      save: async (doc, recordVersion) => {
        const saved = await api.updatePlanDraft(planId, versionId, {
          expectedRecordVersion: recordVersion,
          // The name belongs to the plan, not the draft: sent only when changed here.
          ...(doc.title === storedTitle ? {} : { title: doc.title }),
          content: doc.content,
        });
        storedTitle = doc.title;
        return saved;
      },
      read: async () => {
        const [stored, drafts] = await Promise.all([
          api.getPlanVersion(planId, versionId).catch((err: unknown) => {
            if (err instanceof ApiClientError && err.status === 404) return null;
            throw err;
          }),
          api.listPlans(relationshipId, { versionStatus: "draft" }),
        ]);
        if (stored?.status !== "draft") return null;
        return {
          title: drafts.items.find((item) => item.plan.id === planId)?.plan.title ?? title,
          content: stored.content,
          recordVersion: stored.recordVersion,
        };
      },
    },
  };
}

async function openTemplate(
  api: FitBudApiClient,
  target: Extract<PlanEditorTarget, { owner: "template" }>,
  request: OpenRequest,
): Promise<OpenedPlan> {
  const { key } = request;
  const { start } = target;
  const template =
    start.kind === "edit"
      ? await api.getPlanTemplate(start.templateId)
      : start.kind === "copy"
        ? await api.forkPlanTemplate(start.templateId, {}, key)
        : await api.createPlanTemplate(
            {
              title: start.title,
              templateType: start.templateType,
              content: (request.blank ??= blankContent(start.templateType)),
            },
            key,
          );
  const { id } = template;
  return {
    draft: {
      title: template.title,
      content: template.content,
      recordVersion: template.recordVersion,
    },
    versionNumber: null,
    isNew: false,
    templateId: id,
    client: null,
    remove: () => api.deletePlanTemplate(id).then(() => undefined),
    store: {
      save: async (doc, recordVersion) => {
        const saved = await api.updatePlanTemplate(id, {
          expectedRecordVersion: recordVersion,
          title: doc.title,
          templateType: inferPlanTemplateType(doc.content),
          content: doc.content,
        });
        return saved;
      },
      read: async () => {
        try {
          const stored = await api.getPlanTemplate(id);
          return {
            title: stored.title,
            content: stored.content,
            recordVersion: stored.recordVersion,
          };
        } catch (err) {
          if (err instanceof ApiClientError && err.status === 404) return null;
          throw err;
        }
      },
    },
  };
}

/** Pass the same `request` again to retry: a lost answer never makes a second draft. */
export function openPlan(
  api: FitBudApiClient,
  target: PlanEditorTarget,
  request: OpenRequest,
): Promise<OpenedPlan> {
  return target.owner === "client"
    ? openClientPlan(api, target, request)
    : openTemplate(api, target, request);
}
