// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";

const api = vi.hoisted(() => ({
  createPlanTemplate: vi.fn(),
  createCheckinFormTemplate: vi.fn(),
  createOnboardingFormTemplate: vi.fn(),
  getCheckinFormTemplate: vi.fn(),
  deleteCheckinFormTemplate: vi.fn(),
  listExerciseLibrary: vi.fn(),
}));
vi.mock("../../lib/api", () => ({
  apiClient: new Proxy(api, {
    get: (target, name: string) =>
      name in target ? target[name as keyof typeof target] : async () => ({ items: [], nextCursor: null }),
  }),
}));
vi.mock("../../hooks/useOnline", () => ({ useOnline: () => true }));

import { FlashToast, flash } from "../../components/flash";
import { CheckinTemplateBuilderPage } from "./CheckinTemplateBuilderPage";
import { DeleteTemplateModal } from "./DeleteTemplateModal";
import { OnboardingTemplateBuilderPage } from "./OnboardingTemplateBuilderPage";
import { PlanTemplateEditorPage } from "./PlanTemplateEditorPage";

function Address() {
  return <output data-testid="address">{useLocation().pathname}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/templates" element={<p>The list</p>} />
        <Route path="/templates/workouts/new" element={<PlanTemplateEditorPage />} />
        <Route path="/templates/checkins/new" element={<CheckinTemplateBuilderPage />} />
        <Route path="/templates/onboarding/new" element={<OnboardingTemplateBuilderPage />} />
        <Route path="*" element={<p>Saved page</p>} />
      </Routes>
      <Address />
      <FlashToast />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId("address").textContent;
const button = (name: string) => screen.getByRole("button", { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

beforeEach(() => {
  // Wide enough for the builder to edit.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  api.listExerciseLibrary.mockResolvedValue({ items: [], nextCursor: null });
});
afterEach(() => {
  cleanup();
  flash(null);
  vi.clearAllMocks();
});

describe("a new template", () => {
  it.each(["workouts", "checkins", "onboarding"])(
    "stores nothing and leaves at once when %s is discarded untouched",
    async (kind) => {
      renderAt(`/templates/${kind}/new`);
      await screen.findByText(/Not saved yet/);
      fireEvent.click(button("Discard"));
      await screen.findByText("The list");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(api.createPlanTemplate).not.toHaveBeenCalled();
      expect(api.createCheckinFormTemplate).not.toHaveBeenCalled();
      expect(api.createOnboardingFormTemplate).not.toHaveBeenCalled();
    },
  );

  it("says what a workout still needs before it is stored", async () => {
    renderAt("/templates/workouts/new");
    fireEvent.click(await screen.findByRole("button", { name: "Save template" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Give it a name first.");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Template name" }));

    type("Template name", "Push day");
    fireEvent.click(button("Save template"));
    expect((await screen.findByRole("alert")).textContent).toBe("Add an exercise first.");
    expect(api.createPlanTemplate).not.toHaveBeenCalled();
  });

  it("asks before something entered is lost, and Discard keeps nothing", async () => {
    renderAt("/templates/checkins/new");
    type("Form name", "Short check-in");
    fireEvent.click(button("Discard"));
    const dialog = await screen.findByRole("dialog", { name: "Save this form?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(address()).toBe("/templates/checkins/new");

    fireEvent.click(button("Discard"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Discard" }));
    await screen.findByText("The list");
    expect(api.createCheckinFormTemplate).not.toHaveBeenCalled();
  });

  it("is stored once however often Save is pressed, then opens and says so", async () => {
    let answer: (value: { id: string }) => void = () => undefined;
    api.createOnboardingFormTemplate.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderAt("/templates/onboarding/new");
    fireEvent.click(button("Save form"));
    expect((await screen.findByRole("alert")).textContent).toBe("Give it a name first.");
    type("Form name", "  Studio intake ");
    fireEvent.click(button("Save form"));
    fireEvent.click(button("Save form"));
    answer({ id: "new-id" });
    await screen.findByText("Saved page");
    expect(address()).toBe("/templates/onboarding/new-id");
    expect(screen.getByText("Template saved")).toBeTruthy();
    expect(api.createOnboardingFormTemplate).toHaveBeenCalledTimes(1);
    expect(api.createOnboardingFormTemplate.mock.lastCall![0].name).toBe("Studio intake");
  });

  it("retries a failed save with the same key", async () => {
    api.createCheckinFormTemplate
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({ id: "new-id" });
    renderAt("/templates/checkins/new");
    type("Form name", "Short check-in");
    fireEvent.click(button("Save form"));
    await screen.findByRole("alert");
    fireEvent.click(button("Save form"));
    await screen.findByText("Saved page");
    const [first, second] = api.createCheckinFormTemplate.mock.calls;
    expect(second![1]).toBe(first![1]);
  });
});

describe("deleting a form a client depends on", () => {
  it("keeps it and says why", async () => {
    const why = "A client uses this form, so it can't be deleted. Give them another form first.";
    api.deleteCheckinFormTemplate.mockRejectedValue(
      new ApiClientError({ code: "FORM_IN_USE", message: why, status: 409, requestId: "r" }),
    );
    const onDeleted = vi.fn();
    render(
      <DeleteTemplateModal
        kind="checkin"
        id="form-1"
        name="Weekly"
        onClose={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    fireEvent.click(button("Delete template"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(why));
    expect(screen.queryByRole("button", { name: "Delete template" })).toBeNull();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
