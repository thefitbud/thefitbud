/** Templates: FitBud's and the coach's own, and giving one to a client. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clientDirectoryListResponseSchema,
  planListResponseSchema,
  planTemplateListResponseSchema,
  planTemplateSchema,
} from "@fitbud/contracts";
import { fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RID = uuid(900);
const GLOBAL = uuid(1);
const OWN = uuid(2);
const AT = "2026-12-10T04:30:00.000Z";

const listed = (id: string, title: string, ownership: "global" | "trainer") => ({
  id,
  ownership,
  trainerUserId: ownership === "global" ? null : uuid(800),
  title,
  templateType: "workout",
  recordVersion: 1,
  createdAt: AT,
  updatedAt: AT,
  usedBy: { count: 0, clientIds: [] },
  structureSummary: { workoutDays: 3, exercises: 12, meals: 0 },
});
const templates = planTemplateListResponseSchema.parse({
  items: [listed(GLOBAL, "Beginner strength", "global"), listed(OWN, "Push pull legs", "trainer")],
  nextCursor: null,
});

const template = planTemplateSchema.parse({
  id: OWN,
  ownership: "trainer",
  trainerUserId: uuid(800),
  title: "Push pull legs",
  templateType: "workout",
  content: {
    workoutDays: [{ id: uuid(10), order: 1, name: "Push day", weekday: 1, exercises: [] }],
    mealPrescriptions: [],
  },
  recordVersion: 1,
  createdAt: AT,
  updatedAt: AT,
});

function clients(hasPlan: boolean) {
  return clientDirectoryListResponseSchema.parse({
    items: [
      {
        relationshipId: RID,
        invitationId: null,
        traineeDisplayName: "Aarav Mehta",
        status: "coaching_ready",
        goalShort: null,
        nextCheckin: null,
        effectivePlan: hasPlan
          ? { id: uuid(901), title: "Strength block", effectiveFrom: AT }
          : null,
        adherenceState: "on_track",
        renewalState: null,
        renewsOn: null,
        updatedAt: AT,
      },
    ],
    nextCursor: null,
  });
}

const draft = planListResponseSchema.parse({
  items: [
    {
      plan: { id: uuid(901), coachingRelationshipId: RID, title: "Strength block", createdAt: AT, updatedAt: AT },
      versions: [
        {
          id: uuid(903),
          planId: uuid(901),
          versionNumber: 4,
          status: "draft",
          recordVersion: 6,
          creationSource: "adjustment",
          sourceTemplateId: null,
          publishedAt: null,
          effectiveFrom: null,
          effectiveTo: null,
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    },
  ],
  nextCursor: null,
});

const api = {
  listPlanTemplates: vi.fn(async () => templates),
  getPlanTemplate: vi.fn(async () => template),
  listClients: vi.fn(),
  listPlans: vi.fn(),
};
const auth = mockAuth({ api });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));
vi.mock("../../components/ListScreen", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../components/ListScreen")>();
  const { ListScreenDouble } = await import("../../test/listScreenDouble");
  return { ...actual, ListScreen: ListScreenDouble };
});

const { TemplatesTab } = await import("./TemplatesTab");

async function open() {
  const onOpenEditor = vi.fn();
  render(<TemplatesTab segment="plans" onSegment={() => {}} onOpenEditor={onOpenEditor} />);
  await screen.findByText("Beginner strength");
  return onOpenEditor;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

async function pickAarav() {
  press("Use Push pull legs for a client");
  fireEvent.click(await screen.findByRole("button", { name: /^Aarav Mehta, / }));
}

beforeEach(() => {
  vi.clearAllMocks();
  api.listClients.mockResolvedValue(clients(true));
  api.listPlans.mockResolvedValue(draft);
});

describe("TemplatesTab", () => {
  it("copies FitBud's templates and edits the coach's own", async () => {
    const onOpenEditor = await open();
    expect(screen.queryByRole("button", { name: "Edit Beginner strength" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy Push pull legs" })).toBeNull();
    press("Copy Beginner strength");
    press("Edit Push pull legs");
    expect(onOpenEditor.mock.calls.map(([target]) => target.start)).toEqual([
      { kind: "copy", templateId: GLOBAL },
      { kind: "edit", templateId: OWN },
    ]);
  });

  it("asks before replacing a client's unpublished draft", async () => {
    const onOpenEditor = await open();
    await pickAarav();
    // A workout template: the draft's meals are not touched.
    await screen.findByText("Replace the workouts in Aarav’s draft?");
    expect(
      screen.getByText(/Push pull legs replaces its workouts\. The meals stay as they are\./),
    ).toBeTruthy();
    expect(screen.getByText(/The plan Aarav follows now stays as it is/)).toBeTruthy();
    expect(onOpenEditor).not.toHaveBeenCalled();
    press("Replace workouts");
    expect(onOpenEditor).toHaveBeenCalledWith({
      owner: "client",
      relationshipId: RID,
      displayName: "Aarav Mehta",
      start: { kind: "template", templateId: OWN, replaces: 6 },
    });
  });

  it("does not mention a live plan the client does not have", async () => {
    api.listClients.mockResolvedValue(clients(false));
    await open();
    await pickAarav();
    await screen.findByText(/has a draft that isn’t published yet/);
    expect(screen.queryByText(/follows now/)).toBeNull();
  });

  it("goes straight to the editor when there is no draft", async () => {
    api.listPlans.mockResolvedValue({ items: [], nextCursor: null });
    const onOpenEditor = await open();
    await pickAarav();
    await waitFor(() => expect(onOpenEditor).toHaveBeenCalled());
    expect(onOpenEditor.mock.calls[0]![0].start).toEqual({ kind: "template", templateId: OWN });
  });
});
