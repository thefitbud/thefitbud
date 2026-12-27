/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type {
  OnboardingFieldDefinition,
  OnboardingFormTemplateDetail,
} from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  getOnboardingFormTemplate: vi.fn(),
  createOnboardingFormTemplateVersion: vi.fn(),
}));

vi.mock("../../lib/api", () => ({ apiClient: api }));
vi.mock("../../hooks/useOnline", () => ({ useOnline: () => true }));

import { OnboardingTemplateBuilderPage } from "./OnboardingTemplateBuilderPage";

const TEMPLATE_ID = "10111111-1111-4111-8111-111111111111";
const VERSION_ID = "10111111-1111-4111-8111-111111111112";

function fields(): OnboardingFieldDefinition[] {
  return [
    {
      id: "goal",
      label: "Your goal",
      type: "short_text",
      required: true,
    },
    {
      id: "medical",
      label: "Medical conditions",
      type: "long_text",
      required: false,
      highlight: true,
    },
    {
      id: "diet",
      label: "Diet preference",
      type: "single_choice",
      required: true,
      options: [
        { id: "veg", label: "Veg" },
        { id: "non_veg", label: "Non-veg" },
      ],
    },
  ];
}

function detail(
  ownership: "global" | "trainer" = "trainer",
  version = 3,
): OnboardingFormTemplateDetail {
  return {
    id: TEMPLATE_ID,
    name: "Quick intake — returning client",
    ownership,
    latestVersionId: VERSION_ID,
    latestVersionNumber: version,
    versions: [{ id: VERSION_ID, version, fields: fields() }],
  } as unknown as OnboardingFormTemplateDetail;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/templates/onboarding/${TEMPLATE_ID}/edit`]}>
      <Routes>
        <Route path="/templates/onboarding/:templateId/edit" element={<OnboardingTemplateBuilderPage />} />
        <Route path="/templates/onboarding/:templateId" element={<p data-testid="read-only-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  api.getOnboardingFormTemplate.mockResolvedValue(detail());
  api.createOnboardingFormTemplateVersion.mockImplementation(async () =>
    detail("trainer", 4),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("OnboardingTemplateBuilderPage", () => {
  it("shows the questions and the one being edited; the phone opens from Preview", async () => {
    renderPage();
    expect(await screen.findByTestId("screen-TW-24")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Questions" });
    const goal = within(list).getByRole("button", { name: /^Your goal/ });
    expect(goal.textContent).toContain("Short answer · Required");
    expect(goal.getAttribute("aria-current")).toBe("true");
    const conditions = within(list).getByRole("button", { name: /^Medical conditions/ });
    expect(conditions.textContent).toContain("Long answer · Optional");
    expect(conditions.textContent).toContain("Flagged");

    const card = screen.getByRole("region", { name: "Question details" });
    expect(within(card).getByRole("heading", { name: "Question 1 of 3" })).toBeTruthy();
    expect(within(card).getByDisplayValue("Your goal")).toBeTruthy();
    expect(screen.getByText("No unsaved changes")).toBeTruthy();
    const save = screen.getByRole("button", { name: "Save version" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const phone = screen.getByRole("dialog", { name: "Preview" });
    expect(within(phone).getByLabelText("Trainee phone preview")).toBeTruthy();
  });

  it("edits the chosen question, and flags a row whose label is missing or repeated", async () => {
    renderPage();
    const list = await screen.findByRole("list", { name: "Questions" });
    fireEvent.click(within(list).getByRole("button", { name: /^Medical conditions/ }));
    const input = screen.getByRole("textbox", { name: "Question" });
    fireEvent.change(input, { target: { value: "Health history" } });
    expect(within(list).getByText("Health history")).toBeTruthy();
    expect(screen.getByText("Unsaved changes")).toBeTruthy();

    fireEvent.change(input, { target: { value: "" } });
    expect(within(list).getByText("Untitled question")).toBeTruthy();
    expect(within(list).getByText("Enter a label.")).toBeTruthy();
    fireEvent.change(input, { target: { value: "your goal" } });
    expect(within(list).getAllByText("Another question uses this label.")).toHaveLength(2);
  });

  it("says when the app has no pill for a training day choice", async () => {
    const saved = detail();
    const [goal, ...rest] = fields();
    const options = ["Mon", "Tue"].map((label) => ({ id: label, label }));
    saved.versions[0]!.fields = [
      { id: "days", label: "Days you can train", type: "multiple_choice", required: true, options },
      goal!,
      ...rest,
    ];
    api.getOnboardingFormTemplate.mockResolvedValue(saved);
    renderPage();
    const second = await screen.findByRole("textbox", { name: "Choice 2" });
    expect(screen.queryByText(/shows those seven days/)).toBeNull();
    fireEvent.change(second, { target: { value: "Weekends" } });
    expect(screen.getByText(/shows those seven days/)).toBeTruthy();
  });

  it("adds, moves and deletes a question", async () => {
    renderPage();
    const list = await screen.findByRole("list", { name: "Questions" });
    fireEvent.click(screen.getByRole("button", { name: "Add question" }));
    expect(screen.getByRole("heading", { name: "Question 4 of 4" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Up" }));
    expect(screen.getByRole("heading", { name: "Question 3 of 4" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("No unsaved changes")).toBeTruthy();
  });

  it("asks before a link would lose unsaved changes, and not after saving", async () => {
    renderPage();
    const input = await screen.findByRole("textbox", { name: "Question" });
    fireEvent.change(input, { target: { value: "Main goal now" } });
    fireEvent.click(screen.getByRole("link", { name: "Back to the form" }));
    const dialog = screen.getByRole("dialog", { name: "Leave without saving?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByDisplayValue("Main goal now")).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: "Back to the form" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(await screen.findByTestId("read-only-page")).toBeTruthy();

    cleanup();
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: "Question" }), {
      target: { value: "Main goal now" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await screen.findByText(/Saved as v4/);
    fireEvent.click(screen.getByRole("link", { name: "Back to the form" }));
    expect(await screen.findByTestId("read-only-page")).toBeTruthy();
  });

  it("sends a FitBud form to its read-only page: there is no editor for it", async () => {
    api.getOnboardingFormTemplate.mockResolvedValue(detail("global", 4));
    renderPage();
    expect(await screen.findByTestId("read-only-page")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save version" })).toBeNull();
  });

  it("saves a new version", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: "Question" }), {
      target: { value: "Main goal now" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await waitFor(() => expect(api.createOnboardingFormTemplateVersion).toHaveBeenCalled());
    const body = api.createOnboardingFormTemplateVersion.mock.calls[0]![1] as {
      fields: Array<{ label: string }>;
    };
    expect(body.fields[0]!.label).toBe("Main goal now");
    expect(
      await screen.findByText(/Saved as v4\. Clients already invited keep their version\./),
    ).toBeTruthy();
  });
});
