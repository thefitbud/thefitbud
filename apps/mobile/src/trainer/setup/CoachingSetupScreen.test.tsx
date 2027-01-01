/** The first coaching setup, and the intake review that leads to it: behaviour and copy, not layout. */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import {
  clientWorkspaceSchema,
  coachingConfigurationSchema,
  onboardingFormResponseSchema,
  onboardingFormVersionSchema,
  saveConfigurationDraftRequestSchema,
  type SaveConfigurationDraftRequest,
} from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RID = uuid(900);
const PLAN = uuid(901);
const FORM = uuid(902);
const MY_FORM = uuid(903);
const AT = "2026-12-10T04:30:00.000Z";

function workspace({
  status = "coaching_ready",
  plan = false,
  startsOn = AT,
}: { status?: string; plan?: boolean; startsOn?: string } = {}) {
  return clientWorkspaceSchema.parse({
    header: {
      relationshipId: RID,
      traineeDisplayName: "Sneha Kulkarni",
      onboardingStatus: status,
      effectivePlan: null,
      goalShort: null,
      renewalState: null,
      startedAt: AT,
      adherenceState: "on_track",
      traineeProfile: { displayName: "Sneha Kulkarni", age: null, gender: null },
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
    plan: plan
      ? {
          plan: { id: PLAN, coachingRelationshipId: RID, title: "Home strength", createdAt: AT, updatedAt: AT },
          version: {
            id: uuid(904),
            planId: PLAN,
            versionNumber: 1,
            status: "effective",
            recordVersion: 2,
            content: {
              workoutDays: [
                { id: uuid(909), order: 1, name: "Full body", weekday: 1, required: true, instructions: null, exercises: [] },
              ],
              mealPrescriptions: [],
            },
            creationSource: "blank",
            sourceTemplateId: null,
            publishedAt: AT,
            effectiveFrom: startsOn,
            effectiveTo: null,
            createdAt: AT,
            updatedAt: AT,
          },
        }
      : { plan: null, version: null },
    configuration: { configuration: null, subscription: null },
    history: { relationshipId: RID },
  });
}

const form = onboardingFormVersionSchema.parse({
  id: FORM,
  templateId: uuid(905),
  key: "mvp",
  version: 1,
  scope: "global",
  fields: [
    { id: "goals", type: "textarea", label: "Goals", required: true },
    { id: "limitations", type: "textarea", label: "Limitations", required: false },
    { id: "schedule", type: "textarea", label: "Schedule", required: true },
  ],
  createdAt: AT,
});

const response = onboardingFormResponseSchema.parse({
  id: uuid(906),
  coachingRelationshipId: RID,
  onboardingFormVersionId: FORM,
  traineeUserId: uuid(907),
  status: "submitted",
  answers: {
    goals: "Lose about 6 kg over the next four months and feel less tired in the afternoons.",
    limitations: "Right knee gets sore with deep lunges",
    schedule: "Monday, Wednesday and Friday at 7 am",
  },
  version: 1,
  submittedAt: "2026-12-22T11:49:50.000Z",
  createdAt: AT,
  updatedAt: AT,
});

const DEFAULTS = {
  workout: { sessionsPerWeek: 3, completionWindowHours: 24 },
  nutrition: { mealsPerDay: 3, confirmationWindowHours: 6, photoRequirement: "none" },
  checkin: { cadence: "weekly", dueWindowHours: 48, formVersionId: null },
  tracking: { requireBodyWeight: false, requireProgressPhotos: false, requireSessionRpe: false },
};

function configuration(over: Record<string, unknown> = {}) {
  return coachingConfigurationSchema.parse({
    id: uuid(908),
    coachingRelationshipId: RID,
    status: "draft",
    versionNumber: 1,
    recordVersion: 1,
    goalShort: "Lose 6 kg",
    goalDescription: null,
    notes: null,
    ...DEFAULTS,
    missingSections: [],
    configuredAt: null,
    activatedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  });
}

const refusal = (code: string, status = 409) =>
  new ApiClientError({ status, code, message: "Server words.", requestId: "r" });

const api = {
  getClientWorkspace: vi.fn(),
  getCurrentOnboardingForm: vi.fn(async () => form),
  getOnboardingResponse: vi.fn(),
  reviewOnboarding: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getCoachingConfiguration: vi.fn<() => Promise<unknown>>(),
  getClientSteps: vi.fn(async () => ({ target: 8000 })),
  putClientStepsTarget: vi.fn(async (_rid: string, target: number) => ({ target })),
  listCheckinFormTemplates: vi.fn<() => Promise<{ items: unknown[]; nextCursor: null }>>(),
  saveConfigurationDraft: vi.fn<(rid: string, body: SaveConfigurationDraftRequest) => Promise<unknown>>(),
  activateConfiguration: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
};
const auth = mockAuth({ api });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("../../components/Screen", () => ({
  PAGE_PADDING: 17,
  Screen: ({
    children,
    footer,
    onRefresh,
  }: {
    children: React.ReactNode;
    footer?: React.ReactNode;
    onRefresh?: () => void;
  }) => (
    <div>
      {onRefresh ? (
        <button type="button" onClick={onRefresh}>
          Pull to refresh
        </button>
      ) : null}
      {children}
      {footer}
    </div>
  ),
}));

const { CoachingSetupScreen } = await import("./CoachingSetupScreen");
const { IntakeReviewScreen } = await import("../intake/IntakeReviewScreen");

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/**
 * Presses a button again after a failure. react-native-web takes a press only a
 * beat after it draws the button as enabled, so one press can come too early.
 */
const pressAgain = (name: string | RegExp, call: Mock, times: number) =>
  waitFor(() => {
    press(name);
    expect(call).toHaveBeenCalledTimes(times);
  });

beforeEach(() => {
  vi.clearAllMocks();
  api.getClientWorkspace.mockResolvedValue(workspace());
  api.getOnboardingResponse.mockResolvedValue(response);
  api.reviewOnboarding.mockResolvedValue({});
  api.getCoachingConfiguration.mockResolvedValue(null);
  api.listCheckinFormTemplates.mockResolvedValue({ items: [], nextCursor: null });
  api.saveConfigurationDraft.mockImplementation(async (_rid, body) =>
    configuration({
      ...saveConfigurationDraftRequestSchema.parse(body),
      recordVersion: body.expectedVersion + 1,
    }),
  );
  api.activateConfiguration.mockResolvedValue(configuration({ status: "active", recordVersion: 2 }));
});

describe("CoachingSetupScreen", () => {
  function open() {
    const on = { onBack: vi.fn(), onSaved: vi.fn(), onBuildPlan: vi.fn() };
    render(<CoachingSetupScreen relationshipId={RID} displayName="Sneha Kulkarni" {...on} />);
    return on;
  }
  const goal = () => screen.findByLabelText<HTMLInputElement>("Short goal");

  it("starts with the goal from the intake, saves what was changed, turns coaching on and goes to the plan", async () => {
    const on = open();
    expect((await goal()).value).toBe("Lose about 6 kg over the next four months");
    expect(screen.getByText("From the intake")).toBeTruthy();
    expect(screen.getByText("Nothing is scheduled for Sneha until you publish a plan.")).toBeTruthy();
    // One FitBud form and none of their own: nothing to choose.
    expect(screen.queryByText("Check-in form")).toBeNull();

    fireEvent.change(await goal(), { target: { value: "Lose 6 kg" } });
    press("More, Workouts a week");
    press("More, Steps a day");
    fireEvent.click(screen.getByRole("radio", { name: "Every 2 weeks" }));
    fireEvent.click(screen.getByRole("switch", { name: "Body weight" }));
    press("Save and build the plan");

    await waitFor(() => expect(on.onBuildPlan).toHaveBeenCalledTimes(1));
    expect(on.onSaved).toHaveBeenCalledTimes(1);
    expect(api.saveConfigurationDraft.mock.calls[0]).toEqual([
      RID,
      {
        ...DEFAULTS,
        expectedVersion: 0,
        goalShort: "Lose 6 kg",
        goalDescription: response.answers.goals,
        workout: { sessionsPerWeek: 4, completionWindowHours: 24 },
        checkin: { cadence: "biweekly", dueWindowHours: 48, formVersionId: null },
        tracking: { requireBodyWeight: true, requireProgressPhotos: false, requireSessionRpe: false },
      },
    ]);
    // The steps target needs the saved draft, and has to be there when coaching starts.
    expect(api.putClientStepsTarget).toHaveBeenCalledWith(RID, 9000);
    expect(api.putClientStepsTarget.mock.invocationCallOrder[0]).toBeLessThan(
      api.activateConfiguration.mock.invocationCallOrder[0]!,
    );
    expect(api.activateConfiguration.mock.calls[0]?.slice(0, 2)).toEqual([RID, { expectedVersion: 1 }]);
  });

  it("puts a plan that was published before on the schedule, and says so", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ plan: true }));
    const on = open();
    await goal();
    expect(screen.getByText("Home strength goes on Sneha’s schedule once this is done.")).toBeTruthy();
    press("Finish setup");
    expect(await screen.findByText("Home strength is on Sneha’s schedule from today.")).toBeTruthy();
    expect(on.onBuildPlan).not.toHaveBeenCalled();
    expect(api.putClientStepsTarget).not.toHaveBeenCalled();
    press("Done");
    expect(on.onBack).toHaveBeenCalledTimes(1);
  });

  it("names the first day of a plan that starts later", async () => {
    const later = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    api.getClientWorkspace.mockResolvedValue(workspace({ plan: true, startsOn: later }));
    open();
    await goal();
    press("Finish setup");
    expect(await screen.findByText(/^Home strength starts \w{3} \d/)).toBeTruthy();
  });

  it("asks for a goal before anything is sent", async () => {
    api.getOnboardingResponse.mockRejectedValue(refusal("NOT_FOUND", 404));
    open();
    expect((await goal()).value).toBe("");
    press("Save and build the plan");
    expect(screen.getByRole("alert").textContent).toBe("Add a short goal for Sneha first.");
    expect(api.saveConfigurationDraft).not.toHaveBeenCalled();
  });

  it("a failed start keeps what was typed, and the retry goes on from the saved draft", async () => {
    api.activateConfiguration.mockRejectedValueOnce(new TypeError("Network request failed"));
    const on = open();
    fireEvent.change(await goal(), { target: { value: "Lose 6 kg" } });
    press("Save and build the plan");
    expect((await screen.findByRole("alert")).textContent).not.toMatch(/Network request failed/);
    expect(on.onSaved).not.toHaveBeenCalled();
    expect((await goal()).value).toBe("Lose 6 kg");
    await pressAgain("Save and build the plan", api.saveConfigurationDraft, 2);
    await waitFor(() => expect(on.onBuildPlan).toHaveBeenCalledTimes(1));
    expect(api.saveConfigurationDraft.mock.calls.map(([, body]) => body.expectedVersion)).toEqual([0, 1]);
  });

  it("does not overwrite a setup changed on web: it loads that one instead", async () => {
    const on = open();
    await goal();
    api.saveConfigurationDraft.mockRejectedValueOnce(refusal("CONFIGURATION_VERSION_CONFLICT"));
    api.getCoachingConfiguration.mockResolvedValue(
      configuration({ recordVersion: 7, goalShort: "Run 5 km" }),
    );
    press("Save and build the plan");
    expect(await screen.findByText("A newer version of this setup is already saved.")).toBeTruthy();
    press("Load the latest");
    await waitFor(async () => expect((await goal()).value).toBe("Run 5 km"));
    await pressAgain("Save and build the plan", api.saveConfigurationDraft, 2);
    await waitFor(() => expect(on.onBuildPlan).toHaveBeenCalled());
    expect(api.saveConfigurationDraft.mock.calls.at(-1)?.[1].expectedVersion).toBe(7);
  });

  it("says so when coaching was already set up", async () => {
    api.getCoachingConfiguration.mockResolvedValue(configuration({ status: "active" }));
    const on = open();
    await screen.findByText("Coaching is already set up");
    expect(screen.getByText("3 workouts a week · 3 meals a day · check-in weekly.")).toBeTruthy();
    // The pages below were loaded before that.
    expect(on.onSaved).toHaveBeenCalledTimes(1);
    press("Done");
    expect(on.onBack).toHaveBeenCalled();
  });

  it("a save whose answer got lost does not block an edit made after it", async () => {
    const on = open();
    fireEvent.change(await goal(), { target: { value: "Lose 6 kg" } });
    // Saved on the server, but the answer never came back.
    let stored = configuration();
    api.saveConfigurationDraft.mockImplementation(async (_rid, body) => {
      if (body.expectedVersion !== stored.recordVersion && api.saveConfigurationDraft.mock.calls.length > 1) {
        throw refusal("CONFIGURATION_VERSION_CONFLICT");
      }
      stored = configuration({
        ...saveConfigurationDraftRequestSchema.parse(body),
        recordVersion: body.expectedVersion + 1,
      });
      if (api.saveConfigurationDraft.mock.calls.length === 1) throw new TypeError("Network request failed");
      return stored;
    });
    api.getCoachingConfiguration.mockImplementation(async () => stored);
    press("Save and build the plan");
    await screen.findByRole("alert");
    fireEvent.change(await goal(), { target: { value: "Lose 5 kg" } });
    press("Save and build the plan");
    await waitFor(() => expect(on.onBuildPlan).toHaveBeenCalledTimes(1));
    expect(stored).toMatchObject({ goalShort: "Lose 5 kg", recordVersion: 2 });
  });

  it("still sends the steps target when coaching turned on but the answer got lost", async () => {
    const on = open();
    await goal();
    api.activateConfiguration.mockRejectedValueOnce(new TypeError("Network request failed"));
    press("Save and build the plan");
    await screen.findByRole("alert");
    const sentForm = saveConfigurationDraftRequestSchema.parse(api.saveConfigurationDraft.mock.calls[0]?.[1]);
    api.saveConfigurationDraft.mockRejectedValueOnce(refusal("CONFIGURATION_NOT_EDITABLE"));
    api.getCoachingConfiguration.mockResolvedValue(
      configuration({ ...sentForm, status: "active", recordVersion: 2 }),
    );
    press("More, Steps a day");
    press("Save and build the plan");
    await waitFor(() => expect(on.onBuildPlan).toHaveBeenCalledTimes(1));
    expect(api.putClientStepsTarget).toHaveBeenCalledWith(RID, 9000);
    expect(api.activateConfiguration).toHaveBeenCalledTimes(1);
  });

  it("offers the coach's own check-in forms", async () => {
    const template = { trainerUserId: uuid(1), description: null, latestVersionNumber: 1, createdAt: AT, updatedAt: AT };
    api.listCheckinFormTemplates.mockResolvedValue({
      items: [
        { ...template, id: uuid(910), ownership: "global", name: "Standard", latestVersionId: uuid(911) },
        { ...template, id: uuid(912), ownership: "trainer", name: "Strength check-in", latestVersionId: MY_FORM },
      ],
      nextCursor: null,
    });
    const on = open();
    await goal();
    press(/^Check-in form/);
    fireEvent.click(screen.getByRole("radio", { name: /^Strength check-in/ }));
    press("Save and build the plan");
    await waitFor(() => expect(on.onBuildPlan).toHaveBeenCalled());
    expect(api.saveConfigurationDraft.mock.calls[0]?.[1].checkin?.formVersionId).toBe(MY_FORM);
  });

  it("asks before typed input is lost", async () => {
    const on = open();
    await goal();
    press(/^Back/);
    expect(on.onBack).toHaveBeenCalledTimes(1);
    fireEvent.change(await goal(), { target: { value: "Lose 6 kg" } });
    press(/^Back/);
    expect(screen.getByText("Leave the setup?")).toBeTruthy();
    expect(on.onBack).toHaveBeenCalledTimes(1);
    press("Leave");
    expect(on.onBack).toHaveBeenCalledTimes(2);
  });

  it("a failed load can be tried again", async () => {
    api.getClientWorkspace.mockRejectedValueOnce(refusal("INTERNAL", 500));
    open();
    await screen.findByText("Couldn’t load the setup");
    press("Try again");
    expect(await goal()).toBeTruthy();
  });
});

describe("IntakeReviewScreen", () => {
  function open() {
    const on = { onBack: vi.fn(), onReviewed: vi.fn(), onSetUpCoaching: vi.fn() };
    render(<IntakeReviewScreen relationshipId={RID} displayName="Sneha Kulkarni" {...on} />);
    return on;
  }

  it("shows every answer with the limitation first, marks the client ready and goes to the setup", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ status: "onboarding_submitted" }));
    const on = open();
    const answers = (await screen.findByTestId("intake-answers")).textContent ?? "";
    expect(answers.indexOf("Right knee gets sore")).toBeLessThan(answers.indexOf("Lose about 6 kg"));
    expect(answers).toContain("Monday, Wednesday and Friday at 7 am");
    expect(screen.getByText("Sneha Kulkarni · sent Tue 22 Dec")).toBeTruthy();
    // The version this client answered.
    expect(api.getCurrentOnboardingForm).toHaveBeenCalledWith(RID);

    press("Mark ready and set up coaching");
    await waitFor(() => expect(on.onSetUpCoaching).toHaveBeenCalledTimes(1));
    expect(on.onReviewed).toHaveBeenCalledTimes(1);
    expect(api.reviewOnboarding.mock.calls[0]?.slice(0, 2)).toEqual([RID, { outcome: "coaching_ready" }]);
    // Back from the setup: the review is done, only the setup is left.
    fireEvent.click(await screen.findByRole("button", { name: "Set up coaching" }));
    expect(api.reviewOnboarding).toHaveBeenCalledTimes(1);
  });

  it("a retry after a failure is the same review", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ status: "onboarding_submitted" }));
    api.reviewOnboarding.mockRejectedValueOnce(new TypeError("Network request failed"));
    const on = open();
    await screen.findByTestId("intake-answers");
    press("Mark ready and set up coaching");
    expect((await screen.findByRole("alert")).textContent).not.toMatch(/Network request failed/);
    expect(on.onSetUpCoaching).not.toHaveBeenCalled();
    await pressAgain("Mark ready and set up coaching", api.reviewOnboarding, 2);
    await waitFor(() => expect(on.onSetUpCoaching).toHaveBeenCalled());
    const keys = api.reviewOnboarding.mock.calls.map((call) => call[2]);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("only reads for a client who is already coached", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ status: "active" }));
    open();
    await screen.findByTestId("intake-answers");
    expect(screen.queryByTestId("intake-ready")).toBeNull();
  });

  it("says when nothing was sent yet, a started draft included", async () => {
    api.getClientWorkspace.mockResolvedValue(workspace({ status: "onboarding_pending" }));
    api.getOnboardingResponse.mockResolvedValue({ ...response, status: "draft", submittedAt: null });
    open();
    await screen.findByText("Sneha hasn’t sent the intake yet");
    expect(screen.queryByText(/Right knee/)).toBeNull();
  });

  it("a failed read is a failure, not an empty intake", async () => {
    api.getOnboardingResponse.mockRejectedValueOnce(refusal("INTERNAL", 500));
    open();
    await screen.findByText("Couldn’t load the intake");
    expect(screen.queryByText(/hasn’t sent/)).toBeNull();
    press("Try again");
    await screen.findByTestId("intake-answers");
    // A refresh that fails says so and keeps the answers.
    api.getOnboardingResponse.mockRejectedValueOnce(new TypeError("Network request failed"));
    press("Pull to refresh");
    expect((await screen.findByRole("alert")).textContent).not.toMatch(/Network request failed/);
    expect(screen.getByTestId("intake-answers")).toBeTruthy();
  });
});
