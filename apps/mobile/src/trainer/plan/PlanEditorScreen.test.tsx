/**
 * The plan editor over a client's live plan: change, save, review, publish and
 * leave. DOM-shaped harness: behaviour and copy, not layout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import {
  assignPlanVersionResponseSchema,
  clientWorkspaceSchema,
  coachingConfigurationSchema,
  planContentSchema,
  planListResponseSchema,
  planVersionSchema,
  type PlanContent,
  type UpdatePlanDraftRequest,
} from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor, within } from "../../test/render";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RID = uuid(900);
const PLAN = uuid(901);
const LIVE = uuid(902);
const DRAFT = uuid(903);
const AT = "2026-12-10T04:30:00.000Z";

function exercise(n: number, name: string, order: number) {
  return {
    id: uuid(n),
    order,
    name,
    instructions: null,
    setTargets: [1, 2, 3].map((set) => ({
      id: uuid(n * 10 + set),
      order: set,
      reps: 8,
      loadLabel: "40 kg",
      rpe: null,
      restSeconds: 90,
    })),
  };
}

const content: PlanContent = planContentSchema.parse({
  workoutDays: [
    {
      id: uuid(1),
      order: 1,
      name: "Upper body A",
      weekday: 1,
      required: true,
      instructions: null,
      exercises: [exercise(11, "Bench press", 1), exercise(12, "Seated row", 2)],
    },
  ],
  mealPrescriptions: [],
});

const plan = { id: PLAN, coachingRelationshipId: RID, title: "Strength block", createdAt: AT, updatedAt: AT };

function version(id: string, status: "draft" | "effective", recordVersion = 1, body = content) {
  return planVersionSchema.parse({
    id,
    planId: PLAN,
    versionNumber: status === "draft" ? 4 : 3,
    status,
    recordVersion,
    content: body,
    creationSource: "adjustment",
    sourceTemplateId: null,
    publishedAt: status === "draft" ? null : AT,
    effectiveFrom: status === "draft" ? null : AT,
    effectiveTo: null,
    createdAt: AT,
    updatedAt: AT,
  });
}

const configuration = coachingConfigurationSchema.parse({
  id: uuid(904),
  coachingRelationshipId: RID,
  status: "active",
  versionNumber: 1,
  recordVersion: 2,
  goalShort: "Build strength",
  goalDescription: null,
  notes: null,
  workout: { sessionsPerWeek: 1, completionWindowHours: 24 },
  nutrition: { mealsPerDay: 3, confirmationWindowHours: 6, photoRequirement: "none" },
  checkin: { cadence: "weekly", dueWindowHours: 48, formVersionId: null },
  tracking: { requireBodyWeight: false, requireProgressPhotos: false, requireSessionRpe: false },
  configuredAt: null,
  activatedAt: AT,
  createdAt: AT,
  updatedAt: AT,
});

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
  plan: { plan, version: version(LIVE, "effective") },
  configuration: { configuration, subscription: null },
  history: { relationshipId: RID },
});

function draftList(waiting: boolean) {
  return planListResponseSchema.parse({
    items: waiting ? [{ plan, versions: [version(DRAFT, "draft")] }] : [],
    nextCursor: null,
  });
}

const published = assignPlanVersionResponseSchema.parse({
  replaced: { workouts: 0, meals: 0 },
  created: { workouts: 8, meals: 0 },
  dates: [],
});

const api = {
  getClientWorkspace: vi.fn(async (): Promise<typeof workspace> => workspace),
  getCoachingConfiguration: vi.fn(async () => null),
  getCurrentOnboardingForm: vi.fn(async () => {
    throw new ApiClientError({ status: 404, code: "NOT_FOUND", message: "Not found.", requestId: "r" });
  }),
  getOnboardingResponse: vi.fn(),
  getClientSteps: vi.fn(async () => ({ target: 8000 })),
  listCheckinFormTemplates: vi.fn(async () => ({ items: [], nextCursor: null })),
  listPlans: vi.fn(),
  getPlanVersion: vi.fn(async () => version(DRAFT, "draft")),
  createPlanDraftFromVersion: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updatePlanDraft: vi.fn(
    async (_plan: string, _version: string, body: UpdatePlanDraftRequest) =>
      version(DRAFT, "draft", body.expectedRecordVersion + 1, body.content),
  ),
  discardPlanDraft: vi.fn(async () => undefined),
  assignPlanVersion: vi.fn<(...args: unknown[]) => Promise<typeof published>>(),
};
const auth = mockAuth({ api });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("../../components/Screen", () => ({
  PAGE_PADDING: 17,
  Screen: ({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) => (
    <div>
      {children}
      {footer}
    </div>
  ),
}));

const { PlanEditorScreen } = await import("./PlanEditorScreen");

function open() {
  const onBack = vi.fn();
  render(
    <PlanEditorScreen
      target={{
        owner: "client",
        relationshipId: RID,
        displayName: "Aarav Mehta",
        start: { kind: "edit" },
      }}
      onBack={onBack}
      onOpenEditor={vi.fn()}
    />,
  );
  return onBack;
}

const ready = () => screen.findByText("Aarav Mehta · Saved to the draft");
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

async function addOneRep() {
  press(/^Edit Bench press/);
  press("More, Reps per set");
  press("Save to draft");
  await waitFor(() => expect(api.updatePlanDraft).toHaveBeenCalled());
  await ready();
}

beforeEach(() => {
  vi.clearAllMocks();
  api.listPlans.mockResolvedValue(draftList(false));
  api.createPlanDraftFromVersion.mockResolvedValue(version(DRAFT, "draft"));
  api.assignPlanVersion.mockResolvedValue(published);
});

describe("PlanEditorScreen", () => {
  it("saves a changed exercise, reviews only the change and publishes it today", async () => {
    open();
    await ready();
    await addOneRep();
    const [, , body] = api.updatePlanDraft.mock.calls[0]!;
    expect(body.expectedRecordVersion).toBe(1);
    expect(body.content.workoutDays[0]!.exercises[0]!.setTargets.map((set) => set.reps)).toEqual([9, 9, 9]);

    press("Review changes");
    await screen.findByText("1 change");
    expect(screen.getByText("Upper body A · Bench press")).toBeTruthy();
    expect(screen.queryByText("Upper body A · Seated row")).toBeNull();

    press("Publish plan");
    await screen.findByText("Aarav sees it from today");
    expect(api.assignPlanVersion).toHaveBeenCalledTimes(1);
    expect(api.assignPlanVersion.mock.calls[0]!.slice(0, 2)).toEqual([PLAN, DRAFT]);
  });

  it("copies a session as it stands in the form, and keeps the changes", async () => {
    open();
    await ready();
    press(/^Edit session|^Edit Upper body A/);
    fireEvent.change(screen.getByLabelText("Session name"), { target: { value: "Push" } });
    press("Copy to another day");
    await waitFor(() => expect(api.updatePlanDraft).toHaveBeenCalled());
    const [, , body] = api.updatePlanDraft.mock.calls[0]!;
    expect(body.content.workoutDays.map((day) => day.name)).toEqual(["Push", "Push copy"]);
  });

  it("publishing again after a failure reuses the idempotency key", async () => {
    api.assignPlanVersion.mockRejectedValueOnce(new TypeError("Network request failed"));
    open();
    await ready();
    await addOneRep();
    press("Review changes");
    fireEvent.click(await screen.findByRole("button", { name: "Publish plan" }));
    await screen.findByRole("alert");
    expect(screen.queryByText(/Network request failed/)).toBeNull();
    press("Publish plan");
    await screen.findByText("Aarav sees it from today");
    const keys = api.assignPlanVersion.mock.calls.map((call) => call[3]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  describe("before coaching is set up", () => {
    const nothing = assignPlanVersionResponseSchema.parse({
      replaced: { workouts: 0, meals: 0 },
      created: { workouts: 0, meals: 0 },
      dates: [],
    });
    const publish = async () => {
      open();
      await ready();
      await addOneRep();
      press("Review changes");
      expect(await screen.findByText(/^Coaching isn’t set up for Aarav yet/)).toBeTruthy();
      press("Publish plan");
    };
    beforeEach(() => {
      const bare = { ...workspace, configuration: { configuration: null, subscription: null } };
      api.getClientWorkspace.mockResolvedValue(bare);
    });
    afterEach(() => {
      api.getClientWorkspace.mockResolvedValue(workspace);
    });

    it("does not claim the client sees the plan, and leads to the setup", async () => {
      api.assignPlanVersion.mockResolvedValue(nothing);
      await publish();
      await screen.findByText("Not on the schedule yet");
      expect(screen.queryByText(/sees it from today/)).toBeNull();
      press("Set up coaching");
      expect(await screen.findByText("Coaching setup")).toBeTruthy();
      expect(await screen.findByText("Strength block goes on Aarav’s schedule once this is done.")).toBeTruthy();
    });

    it("believes the schedule when it was set up on web in the meantime", async () => {
      await publish();
      expect(await screen.findByText("Aarav sees it from today")).toBeTruthy();
    });
  });

  it("throws away an untouched copy of the live plan on the way back", async () => {
    const onBack = open();
    await ready();
    press("Save & close");
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    expect(api.discardPlanDraft).toHaveBeenCalledWith(PLAN, DRAFT);
  });

  it("keeps a draft that was changed", async () => {
    const onBack = open();
    await ready();
    await addOneRep();
    press("Save & close");
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    expect(api.discardPlanDraft).not.toHaveBeenCalled();
  });

  it("keeps a draft that was already waiting, even untouched", async () => {
    api.listPlans.mockResolvedValue(draftList(true));
    const onBack = open();
    await ready();
    press("Save & close");
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    expect(api.createPlanDraftFromVersion).not.toHaveBeenCalled();
    expect(api.discardPlanDraft).not.toHaveBeenCalled();
  });

  it("tries opening again with the same key, and a new one after a refusal", async () => {
    api.createPlanDraftFromVersion
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockRejectedValueOnce(
        new ApiClientError({ status: 409, code: "CONFLICT", message: "Changed.", requestId: "r" }),
      );
    open();
    for (const calls of [1, 2]) {
      await waitFor(() => expect(api.createPlanDraftFromVersion).toHaveBeenCalledTimes(calls));
      const retry = await screen.findByRole("button", { name: "Try again" });
      fireEvent.click(retry);
    }
    await ready();
    const [first, second, third] = api.createPlanDraftFromVersion.mock.calls.map((call) => call[2]);
    expect(second).toBe(first);
    expect(third).not.toBe(second);
    expect(within(document.body).queryByText(/Network request failed/)).toBeNull();
  });
});
