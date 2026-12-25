/** The client's Plan tab: what can be edited, and when. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  effectivePlanResponseSchema,
  planListResponseSchema,
  type ClientWorkspace,
} from "@fitbud/contracts";
import { act, fireEvent, mockAuth, render, screen } from "../../test/render";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RID = uuid(900);
const PLAN = uuid(901);
const AT = "2026-12-10T04:30:00.000Z";

const plan = { id: PLAN, coachingRelationshipId: RID, title: "Strength block", createdAt: AT, updatedAt: AT };
const summary = (id: string, status: "draft" | "effective", versionNumber: number) => ({
  id,
  planId: PLAN,
  versionNumber,
  status,
  recordVersion: 2,
  creationSource: "adjustment",
  sourceTemplateId: null,
  publishedAt: status === "draft" ? null : AT,
  effectiveFrom: status === "draft" ? null : AT,
  effectiveTo: null,
  createdAt: AT,
  updatedAt: AT,
});

const none: ClientWorkspace["plan"] = { plan: null, version: null };
const live = effectivePlanResponseSchema.parse({
  plan,
  version: {
    ...summary(uuid(902), "effective", 3),
    content: {
      workoutDays: [{ id: uuid(1), order: 1, name: "Upper body A", weekday: 1, exercises: [] }],
      mealPrescriptions: [],
    },
  },
});

const versions = (items: ReturnType<typeof summary>[]) =>
  planListResponseSchema.parse({
    items: items.length ? [{ plan, versions: items }] : [],
    nextCursor: null,
  });

const template = {
  id: uuid(50),
  ownership: "global",
  trainerUserId: null,
  title: "Beginner full body",
  templateType: "workout",
  createdAt: AT,
  updatedAt: AT,
};
const api = {
  listPlans: vi.fn(),
  listPlanTemplates: vi.fn(async () => ({ items: [template], nextCursor: null })),
  getPlanTemplate: vi.fn(async () => ({
    ...template,
    recordVersion: 1,
    content: { workoutDays: [], mealPrescriptions: [] },
  })),
};
const auth = mockAuth({ api });
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError: vi.fn() }));

const { PlanTab } = await import("./PlanTab");

function show(props: { plan: ClientWorkspace["plan"]; ended?: boolean; offline?: boolean }) {
  const onEditPlan = vi.fn();
  render(
    <PlanTab
      relationshipId={RID}
      name="Kavya Nair"
      ended={false}
      zone="Asia/Kolkata"
      refreshKey={0}
      onEditPlan={onEditPlan}
      {...props}
    />,
  );
  return onEditPlan;
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const off = (name: string | RegExp) => button(name).getAttribute("aria-disabled") === "true";

beforeEach(() => {
  vi.clearAllMocks();
  api.listPlans.mockResolvedValue(versions([]));
});

describe("PlanTab", () => {
  it("with only a draft, says nothing is published and opens the draft", async () => {
    api.listPlans.mockResolvedValue(versions([summary(uuid(903), "draft", 1)]));
    const onEditPlan = show({ plan: none });
    await screen.findByText("Draft · v1");
    expect(screen.getByText("Nothing published yet")).toBeTruthy();
    expect(button("Start from a template")).toBeTruthy();
    fireEvent.click(button("Draft · v1"));
    expect(onEditPlan).toHaveBeenCalledWith(
      expect.objectContaining({ owner: "client", relationshipId: RID, start: { kind: "edit" } }),
    );
  });

  it("offers nothing to edit or build once coaching has ended", async () => {
    api.listPlans.mockResolvedValue(
      versions([summary(uuid(903), "draft", 4), summary(uuid(902), "effective", 3)]),
    );
    show({ plan: live, ended: true });
    await screen.findByText("1 other version");
    for (const name of ["Edit plan", "Start from a template", "Save as a template", "Build a plan", "Draft · v4"]) {
      expect(screen.queryByText(name)).toBeNull();
    }
  });

  it("has no build button for an ended client without a plan", () => {
    show({ plan: none, ended: true });
    expect(screen.getByText("No plan")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Build a plan" })).toBeNull();
  });

  it("asks before a template replaces a draft the page had not read", async () => {
    api.listPlans.mockRejectedValueOnce(new TypeError("Network request failed"));
    const onEditPlan = show({ plan: none });
    fireEvent.click(button("Build a plan"));
    fireEvent.click(await screen.findByRole("button", { name: /Beginner full body/ }));
    api.listPlans.mockResolvedValue(versions([summary(uuid(903), "draft", 4)]));
    fireEvent.click(button("Use for Kavya"));
    // A workout template: only that half is replaced.
    await screen.findByRole("button", { name: "Replace workouts" });
    // The button is live again once its effects have run.
    await act(async () => {});
    fireEvent.click(button("Replace workouts"));
    expect(
      screen.getByText(
        "This replaces the workouts in Kavya’s unpublished draft, v4. The meals stay as they are.",
      ),
    ).toBeTruthy();
    expect(onEditPlan).toHaveBeenCalledTimes(1);
    expect(onEditPlan).toHaveBeenCalledWith(
      expect.objectContaining({ start: { kind: "template", templateId: uuid(50), replaces: 2 } }),
    );
  });

  it("does not use a template the coach backed out of while it checked", async () => {
    const onEditPlan = show({ plan: none });
    fireEvent.click(button("Build a plan"));
    fireEvent.click(await screen.findByRole("button", { name: /Beginner full body/ }));
    let answer: (page: unknown) => void = () => {};
    api.listPlans.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    fireEvent.click(button("Use for Kavya"));
    fireEvent.click(button("All templates"));
    await act(async () => answer(versions([])));
    expect(onEditPlan).not.toHaveBeenCalled();
  });

  it("disables editing offline", async () => {
    api.listPlans.mockResolvedValue(versions([summary(uuid(903), "draft", 4)]));
    show({ plan: live, offline: true });
    await screen.findByText("Draft · v4");
    expect(off("Edit plan")).toBe(true);
    expect(off("Draft · v4")).toBe(true);
    expect(off("Start from a template")).toBe(true);
    expect(off("Save as a template")).toBe(true);
  });

  it("disables building a first plan offline", () => {
    show({ plan: none, offline: true });
    expect(screen.getByText("Reconnect to build a plan.")).toBeTruthy();
    expect(off("Build a plan")).toBe(true);
  });
});
