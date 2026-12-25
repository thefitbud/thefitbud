/** Which draft the editor opens, and what it sends to make one. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FitBudApiClient } from "@fitbud/api-client";
import {
  applyPlanTemplateResponseSchema,
  clientWorkspaceSchema,
  planListResponseSchema,
  planVersionSchema,
  type PlanContent,
} from "@fitbud/contracts";
import { openPlan, type PlanEditorTarget } from "./openPlan";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RID = uuid(900);
const PLAN = uuid(901);
const LIVE = uuid(902);
const DRAFT = uuid(903);
const AT = "2026-12-10T04:30:00.000Z";

const content: PlanContent = {
  workoutDays: [
    {
      id: uuid(1),
      order: 1,
      name: "Upper body A",
      weekday: 1,
      required: true,
      instructions: null,
      exercises: [],
    },
  ],
  mealPrescriptions: [],
};

function version(id: string, status: "draft" | "effective", versionNumber: number) {
  return planVersionSchema.parse({
    id,
    planId: PLAN,
    versionNumber,
    status,
    recordVersion: 2,
    content,
    creationSource: "blank",
    sourceTemplateId: null,
    publishedAt: status === "draft" ? null : AT,
    effectiveFrom: status === "draft" ? null : AT,
    effectiveTo: null,
    createdAt: AT,
    updatedAt: AT,
  });
}
const plan = { id: PLAN, coachingRelationshipId: RID, title: "Strength block", createdAt: AT, updatedAt: AT };

const workspace = clientWorkspaceSchema.parse({
  header: {
    relationshipId: RID,
    traineeDisplayName: "Aarav Mehta",
    onboardingStatus: "coaching_ready",
    effectivePlan: null,
    goalShort: "Build strength",
    renewalState: null,
    startedAt: "2026-07-06T04:00:00.000Z",
    adherenceState: "on_track",
    traineeProfile: { displayName: "Aarav Mehta", age: null, gender: null },
    traineeTimezone: "Asia/Kolkata",
    hasCustomMealTimes: false,
    trainerWhatsappE164: null,
    clientWhatsappE164: null,
    endedAt: null,
  },
  overview: {
    openException: null,
    nextCheckin: null,
    recentActivity: [],
    progress: { measurements: [], entries: [], media: [] },
  },
  plan: { plan, version: version(LIVE, "effective", 3) },
  configuration: { configuration: null, subscription: null },
  history: { relationshipId: RID },
});

function drafts(waiting: boolean) {
  return planListResponseSchema.parse({
    items: waiting ? [{ plan, versions: [version(DRAFT, "draft", 4)] }] : [],
    nextCursor: null,
  });
}

const api = {
  getClientWorkspace: vi.fn(async () => workspace),
  listPlans: vi.fn(),
  getPlanVersion: vi.fn(async () => version(DRAFT, "draft", 4)),
  createPlan: vi.fn(),
  createPlanDraftFromVersion: vi.fn(async () => version(DRAFT, "draft", 4)),
  applyPlanTemplate: vi.fn(async () =>
    applyPlanTemplateResponseSchema.parse({
      plan,
      version: version(DRAFT, "draft", 4),
      updatedExistingDraft: true,
    }),
  ),
};
const client = api as unknown as FitBudApiClient;

const target = (start: Extract<PlanEditorTarget, { owner: "client" }>["start"]): PlanEditorTarget => ({
  owner: "client",
  relationshipId: RID,
  displayName: "Aarav Mehta",
  start,
});

beforeEach(() => {
  vi.clearAllMocks();
  api.listPlans.mockResolvedValue(drafts(false));
});

describe("openPlan for a client", () => {
  it("edit opens the draft already waiting and makes no second one", async () => {
    api.listPlans.mockResolvedValue(drafts(true));
    const opened = await openPlan(client, target({ kind: "edit" }), { key: "k1" });
    expect(api.getPlanVersion).toHaveBeenCalledWith(PLAN, DRAFT);
    expect(api.createPlanDraftFromVersion).not.toHaveBeenCalled();
    expect(api.createPlan).not.toHaveBeenCalled();
    expect(opened.isNew).toBe(false);
    expect(opened.versionNumber).toBe(4);
  });

  it("without a draft, copies the live version as an adjustment", async () => {
    const opened = await openPlan(client, target({ kind: "edit" }), { key: "k1" });
    expect(api.createPlanDraftFromVersion).toHaveBeenCalledWith(
      PLAN,
      { sourceVersionId: LIVE, asAdjustment: true },
      "k1",
    );
    expect(opened.isNew).toBe(true);
    expect(opened.client).toMatchObject({ planId: PLAN, versionId: DRAFT, name: "Aarav Mehta" });
    expect(opened.client?.live).toEqual(workspace.plan.version?.content);
  });

  it("blank opens the draft already waiting instead of a new plan", async () => {
    api.listPlans.mockResolvedValue(drafts(true));
    const opened = await openPlan(
      client,
      target({ kind: "blank", title: "New block", templateType: "combined" }),
      { key: "k1" },
    );
    expect(api.createPlan).not.toHaveBeenCalled();
    expect(opened.draft.title).toBe("Strength block");
  });

  it("a template that replaces a draft says which copy the coach saw", async () => {
    await openPlan(client, target({ kind: "template", templateId: uuid(50), replaces: 7 }), { key: "k1" });
    expect(api.applyPlanTemplate).toHaveBeenCalledWith(
      RID,
      { templateId: uuid(50), expectedRecordVersion: 7 },
      "k1",
    );
  });

  it("a retry after a lost answer sends the same idempotency key", async () => {
    api.createPlanDraftFromVersion.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(openPlan(client, target({ kind: "edit" }), { key: "k1" })).rejects.toThrow();
    await openPlan(client, target({ kind: "edit" }), { key: "k1" });
    const keys = api.createPlanDraftFromVersion.mock.calls.map((call: unknown[]) => call[2]);
    expect(keys).toEqual(["k1", "k1"]);
  });
});

describe("openPlan for a template", () => {
  it("a retry after a lost answer is the same request, body and all", async () => {
    const createPlanTemplate = vi.fn<(...args: unknown[]) => Promise<unknown>>();
    createPlanTemplate
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({ id: uuid(60), title: "Push pull legs", content, recordVersion: 1 });
    const templates = { createPlanTemplate } as unknown as FitBudApiClient;
    const start = { kind: "blank", title: "Push pull legs", templateType: "combined" } as const;
    const request = { key: "k1" };
    await expect(openPlan(templates, { owner: "template", start }, request)).rejects.toThrow();
    const opened = await openPlan(templates, { owner: "template", start }, request);
    expect(opened.templateId).toBe(uuid(60));
    expect(createPlanTemplate.mock.calls[1]).toEqual(createPlanTemplate.mock.calls[0]);
  });
});
