/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const api = vi.hoisted(() => ({
  listPlans: vi.fn(),
  applyPlanTemplate: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ apiClient: api }));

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
        clients={clients}
        onClose={vi.fn()}
      />
      <Probe />
    </MemoryRouter>,
  );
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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("UseTemplateModal", () => {
  it("opens a new draft without a warning when the client has none", async () => {
    api.listPlans.mockResolvedValue({ items: [], nextCursor: null });
    api.applyPlanTemplate.mockResolvedValue({
      plan: { id: "p1" },
      version: { id: "v1" },
      updatedExistingDraft: false,
    });
    renderModal();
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
    const warning = await screen.findByRole("alert");
    expect(warning.textContent).toContain("Vikram already has a draft plan, Winter block");
    expect(api.applyPlanTemplate).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Open draft" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Replace draft" }));
    await waitFor(() => expect(api.applyPlanTemplate).toHaveBeenCalled());
    expect(api.applyPlanTemplate.mock.calls[0]![1]).toEqual({
      templateId: TEMPLATE,
      expectedRecordVersion: 7,
    });
    await waitFor(() => expect(path).toContain("/plan/p1/versions/v2/edit"));
  });

  it("will not apply while it cannot tell whether a draft exists, and can retry", async () => {
    api.listPlans.mockRejectedValueOnce(new Error("offline"));
    api.listPlans.mockResolvedValueOnce({ items: [], nextCursor: null });
    renderModal();
    expect(await screen.findByText(/Could not check for an existing draft/)).toBeTruthy();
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
