/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const api = vi.hoisted(() => ({
  listPlans: vi.fn(),
  getPlanVersion: vi.fn(),
  getClientWorkspace: vi.fn(),
  applyPlanTemplate: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ apiClient: api }));

import { usableApplyClients } from "./shared";
import { UseTemplateModal } from "./UseTemplateModal";

const REL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TEMPLATE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const clients = [
  { relationshipId: REL, traineeDisplayName: "Vikram Singh", status: "active" },
] as never;

let path = "";
function Probe() {
  path = useLocation().pathname;
  return null;
}

function renderModal() {
  render(
    <MemoryRouter>
      <UseTemplateModal
        templateId={TEMPLATE}
        templateTitle="Strength base"
        template={{
          templateType: "workout",
          structureSummary: { workoutDays: 3, exercises: 9, meals: 0 },
        }}
        clients={clients}
        onClose={vi.fn()}
      />
      <Probe />
    </MemoryRouter>,
  );
}

/** Four workouts and the same four meals every day. */
const clientContent = {
  workoutDays: [1, 2, 4, 5].map((weekday) => ({ weekday })),
  mealPrescriptions: [1, 2, 3, 4].map(() => ({ applicableWeekdays: [0, 1, 2, 3, 4, 5, 6] })),
};

function chooseClient() {
  fireEvent.click(screen.getByRole("combobox", { name: "Client" }));
  fireEvent.click(screen.getByRole("option", { name: /Vikram Singh/ }));
}

const draftPage = (recordVersion: number) => ({
  items: [
    {
      plan: { id: "p1", title: "Winter block" },
      versions: [{ id: "v1", status: "draft", recordVersion }],
    },
  ],
  nextCursor: null,
});

beforeEach(() => {
  api.getClientWorkspace.mockResolvedValue({ plan: { plan: null, version: null } });
  api.getPlanVersion.mockResolvedValue({ recordVersion: 7, content: clientContent });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("UseTemplateModal", () => {
  it("offers every ready or active client, whatever their name, and no ended ones", () => {
    const client = (traineeDisplayName: string, status: string) =>
      ({ relationshipId: traineeDisplayName, traineeDisplayName, status }) as never;
    const names = usableApplyClients([
      client("Kavya Rao", "active"),
      client("Nikhil Shah", "coaching_ready"),
      client("Meera Iyer", "ended"),
      client("Vikram Rao", "onboarding_pending"),
    ]).map((row) => row.traineeDisplayName);
    expect(names).toEqual(["Kavya Rao", "Nikhil Shah"]);
  });

  it("chooses no client, and will not open a draft until one is chosen", async () => {
    api.listPlans.mockResolvedValue({ items: [], nextCursor: null });
    renderModal();
    expect(screen.getByRole("combobox", { name: "Client" }).textContent).toContain(
      "Choose a client",
    );
    expect((screen.getByRole("button", { name: "Open draft" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(api.listPlans).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("combobox", { name: "Client" }));
    expect(screen.getByRole("option", { name: /Vikram Singh/ }).textContent).toContain("Active");
  });

  it("says what the template replaces in the client's current plan", async () => {
    api.listPlans.mockResolvedValue({ items: [], nextCursor: null });
    api.getClientWorkspace.mockResolvedValue({
      plan: { plan: { id: "p1" }, version: { content: clientContent } },
    });
    renderModal();
    chooseClient();
    expect((await screen.findByTestId("use-template-replaces")).textContent).toBe(
      "Replaces 4 workouts. Meals stay as they are (4 a day).",
    );
  });

  it("opens a new draft without a warning when the client has none", async () => {
    api.listPlans.mockResolvedValue({ items: [], nextCursor: null });
    api.applyPlanTemplate.mockResolvedValue({
      plan: { id: "p1" },
      version: { id: "v1" },
      updatedExistingDraft: false,
    });
    renderModal();
    chooseClient();
    const button = await screen.findByRole("button", { name: "Open draft" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(api.applyPlanTemplate).toHaveBeenCalled());
    expect(api.applyPlanTemplate.mock.calls[0]![1]).toEqual({ templateId: TEMPLATE });
  });

  it("asks before replacing an existing draft and guards on the draft it showed", async () => {
    api.listPlans.mockResolvedValue(draftPage(7));
    api.applyPlanTemplate.mockResolvedValue({
      plan: { id: "p1" },
      version: { id: "v2" },
      updatedExistingDraft: true,
    });
    renderModal();
    chooseClient();
    const warning = await screen.findByRole("alert");
    expect(warning.textContent).toContain("Vikram already has a draft plan, Winter block");
    expect(api.applyPlanTemplate).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Open draft" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Update draft" }));
    await waitFor(() => expect(api.applyPlanTemplate).toHaveBeenCalled());
    expect(api.applyPlanTemplate.mock.calls[0]![1]).toEqual({
      templateId: TEMPLATE,
      expectedRecordVersion: 7,
    });
    await waitFor(() => expect(path).toContain("/plan/p1/versions/v2/edit"));
  });

  it("will not apply while it cannot read the current plan, and can retry", async () => {
    api.listPlans.mockRejectedValueOnce(new Error("offline"));
    api.listPlans.mockResolvedValueOnce({ items: [], nextCursor: null });
    renderModal();
    chooseClient();
    expect(await screen.findByText(/Couldn't check Vikram's current plan/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Open draft" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Open draft" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });
});
