/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  CHECKIN_STANDARD_KEYS,
  type CheckinFieldDefinition,
  type CheckinFormTemplateDetail,
} from "@fitbud/contracts";
import { findCheckinFormKeyProblem, GLOBAL_CHECKIN_FORM_V2_FIELDS } from "@fitbud/core";

const api = vi.hoisted(() => ({
  getCheckinFormTemplate: vi.fn(),
  createCheckinFormTemplateVersion: vi.fn(),
}));

vi.mock("../../lib/api", () => ({ apiClient: api }));
vi.mock("../../hooks/useOnline", () => ({ useOnline: () => true }));

import { CheckinTemplateBuilderPage } from "./CheckinTemplateBuilderPage";

const TEMPLATE_ID = "7b0c9d52-3f9e-4a51-9a64-3e1f7d2c8a10";
const VERSION_ID = "7b0c9d52-3f9e-4a51-9a64-3e1f7d2c8a11";

function forkFields(): CheckinFieldDefinition[] {
  return [
    ...GLOBAL_CHECKIN_FORM_V2_FIELDS.map((field) => ({ ...field })),
    {
      id: "went-well",
      label: "What went well this week?",
      type: "long_text",
      required: false,
    },
  ] as CheckinFieldDefinition[];
}

function detail(
  fields: CheckinFieldDefinition[],
  version = 2,
  ownership: "global" | "trainer" = "trainer",
): CheckinFormTemplateDetail {
  return {
    id: TEMPLATE_ID,
    name: "Weekly check-in",
    ownership,
    latestVersionId: VERSION_ID,
    latestVersionNumber: version,
    versions: [{ id: VERSION_ID, version, fields }],
  } as unknown as CheckinFormTemplateDetail;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/templates/checkins/${TEMPLATE_ID}/edit`]}>
      <Routes>
        <Route path="/templates/checkins/:templateId/edit" element={<CheckinTemplateBuilderPage />} />
        <Route path="/templates/checkins/:templateId" element={<p data-testid="read-only-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  api.getCheckinFormTemplate.mockResolvedValue(detail(forkFields()));
  api.createCheckinFormTemplateVersion.mockImplementation(
    async (_id: string, body: { fields: CheckinFieldDefinition[] }) => detail(body.fields, 3),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function savedFields(): CheckinFieldDefinition[] {
  const call = api.createCheckinFormTemplateVersion.mock.calls.at(-1);
  expect(call).toBeDefined();
  return (call![1] as { fields: CheckinFieldDefinition[] }).fields;
}

describe("CheckinTemplateBuilderPage", () => {
  it("lists standard questions and the trainer's own apart", async () => {
    renderPage();
    const standard = await screen.findByRole("list", { name: "Standard questions" });
    expect(screen.getByRole("heading", { name: "Standard questions" })).toBeTruthy();
    expect(within(standard).getAllByRole("listitem")).toHaveLength(8);
    expect(within(standard).getByText("Body measurements")).toBeTruthy();
    expect(within(standard).getByText("Waist, hip, chest, arm, thigh · cm · Optional")).toBeTruthy();
    const own = screen.getByRole("list", { name: "Your own questions" });
    expect(within(own).getByText("What went well this week?")).toBeTruthy();
    expect(screen.getByText("Shown in check-in review.")).toBeTruthy();
  });

  it("selecting a row shows its question in the properties card", async () => {
    renderPage();
    const own = await screen.findByRole("list", { name: "Your own questions" });
    fireEvent.click(within(own).getByRole("button", { name: /What went well/ }));
    const total = screen.getAllByRole("listitem").length;
    expect(screen.getByText(`Question ${total} of ${total}`)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Question" }) as HTMLInputElement).value).toBe(
      "What went well this week?",
    );
  });

  it("keeps all 14 standard keys when only a tip changes, and has nothing to save before that", async () => {
    renderPage();
    const save = (await screen.findByRole("button", { name: "Save version" })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Tip for the client"), {
      target: { value: "Before breakfast" },
    });
    fireEvent.click(save);
    await waitFor(() => expect(api.createCheckinFormTemplateVersion).toHaveBeenCalled());
    const fields = savedFields();
    expect(fields.flatMap((field) => (field.key ? [field.key] : []))).toEqual([
      ...CHECKIN_STANDARD_KEYS,
    ]);
    expect(findCheckinFormKeyProblem(fields)).toBeNull();
    expect(fields.at(-1)).toMatchObject({ id: "went-well" });
    expect(fields.at(-1)?.key).toBeUndefined();
    expect(await screen.findByText(/Saved as v3/)).toBeTruthy();
  });

  it("edit then save keeps keys: tip, required and a new own question", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Sleep quality/ }));
    fireEvent.change(screen.getByLabelText("Tip for the client"), {
      target: { value: "Think about the last 7 nights" },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Required" }));

    fireEvent.click(screen.getByRole("button", { name: /Add your own question/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Anything hurting?" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await waitFor(() => expect(api.createCheckinFormTemplateVersion).toHaveBeenCalled());
    const fields = savedFields();
    expect(new Set(fields.flatMap((field) => (field.key ? [field.key] : [])))).toEqual(
      new Set(CHECKIN_STANDARD_KEYS),
    );
    expect(fields.find((field) => field.key === "sleep_quality")).toMatchObject({
      id: "sleep_quality",
      label: "Sleep quality",
      required: true,
      helpText: "Think about the last 7 nights",
    });
    const hurting = fields.find((field) => field.label === "Anything hurting?");
    expect(hurting?.key).toBeUndefined();
  });

  it("measurement picker removes a key and saving drops only that key", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Body measurements/ }));
    fireEvent.click(screen.getByRole("button", { name: "Measurements to collect" }));
    const dialog = screen.getByRole("dialog", { name: "Measurements to collect" });
    expect(within(dialog).getByText("At the navel")).toBeTruthy();
    expect(within(dialog).getByText("5 selected")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Thigh/ }));
    expect(within(dialog).getByText("4 selected")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Waist, hip, chest, arm · cm · Optional")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await waitFor(() => expect(api.createCheckinFormTemplateVersion).toHaveBeenCalled());
    const keys = savedFields().flatMap((field) => (field.key ? [field.key] : []));
    expect(keys).toEqual(CHECKIN_STANDARD_KEYS.filter((key) => key !== "thigh"));
  });

  it("Cancel in the measure picker leaves the form as it was", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Body measurements/ }));
    fireEvent.click(screen.getByRole("button", { name: "Measurements to collect" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Thigh/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Waist, hip, chest, arm, thigh · cm · Optional")).toBeTruthy();
  });

  it("Add standard measure lists the rest, searches, locks added rows and adds with the key", async () => {
    api.getCheckinFormTemplate.mockResolvedValue(
      detail(
        forkFields().filter((field) => field.key !== "hunger" && field.key !== "stress"),
      ),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add standard measure" }));
    const dialog = screen.getByRole("dialog", { name: "Add a standard measure" });
    expect(within(dialog).getByText("0 selected")).toBeTruthy();
    expect(
      (within(dialog).getByRole("button", { name: "Add 0 measures" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    const added = within(dialog).getByRole("checkbox", { name: /Body weight/ }) as HTMLInputElement;
    expect(added.checked).toBe(true);
    expect(added.disabled).toBe(true);
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search measures" }), {
      target: { value: "hung" },
    });
    expect(within(dialog).queryByRole("checkbox", { name: /Body weight/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Hunger/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 1 measure" }));
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await waitFor(() => expect(api.createCheckinFormTemplateVersion).toHaveBeenCalled());
    const fields = savedFields();
    expect(fields.find((field) => field.key === "hunger")).toMatchObject({
      id: "hunger",
      label: "Hunger",
      type: "scale_1_5",
    });
    expect(fields.some((field) => field.key === "stress")).toBe(false);
    expect(fields.at(-1)?.id).toBe("went-well");
  });

  it("has one answer-type control that switches the type and the editor", async () => {
    renderPage();
    const own = await screen.findByRole("list", { name: "Your own questions" });
    fireEvent.click(within(own).getByRole("button", { name: /What went well/ }));
    expect(screen.queryByRole("radiogroup", { name: "Answer type" })).toBeNull();
    expect(screen.getAllByLabelText("Answer type")).toHaveLength(1);
    const select = screen.getByLabelText("Answer type") as HTMLSelectElement;
    expect(select.value).toBe("long_text");
    expect([...select.options].map((option) => option.textContent)).toContain("Yes or no");
    fireEvent.change(select, { target: { value: "scale_1_5" } });
    expect(screen.getByLabelText("Label for 1")).toBeTruthy();
    fireEvent.change(select, { target: { value: "photo_intent" } });
    expect(select.value).toBe("photo_intent");
    fireEvent.change(select, { target: { value: "short_text" } });
    expect(select.value).toBe("short_text");
  });

  it("a choice question takes more than two answers", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /What went well/ }));
    fireEvent.change(screen.getByLabelText("Answer type"), { target: { value: "single_choice" } });
    const remove = screen.getByRole("button", { name: "Remove choice 1" }) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Add choice" }));
    ["All", "Most", "None"].forEach((label, index) =>
      fireEvent.change(screen.getByRole("textbox", { name: `Choice ${index + 1}` }), {
        target: { value: label },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await waitFor(() => expect(api.createCheckinFormTemplateVersion).toHaveBeenCalled());
    const last = savedFields().at(-1) as { options: Array<{ label: string }> };
    expect(last.options.map((option) => option.label)).toEqual(["All", "Most", "None"]);
  });

  it("v1 fork: own charted measurement is not marked Not charted, and adding the standard one converts it", async () => {
    api.getCheckinFormTemplate.mockResolvedValue(
      detail([
        { id: "waist", label: "Waist", type: "measurement", measurementType: "waist_cm", required: true },
        { id: "wellbeing", label: "Wellbeing", type: "short_text", required: true },
      ] as CheckinFieldDefinition[]),
    );
    renderPage();
    const own = await screen.findByRole("list", { name: "Your own questions" });
    const waistRow = within(own).getByText("Waist").closest("li")!;
    expect(within(waistRow).getByText("Charted")).toBeTruthy();
    const wellbeingRow = within(own).getByText("Wellbeing").closest("li")!;
    expect(within(wellbeingRow).queryByText("Charted")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add standard measure" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Waist/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 1 measure" }));
    expect(screen.queryByText("Another question uses this label.")).toBeNull();
    expect(within(screen.getByRole("list", { name: "Your own questions" })).queryByText("Waist")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    await waitFor(() => expect(api.createCheckinFormTemplateVersion).toHaveBeenCalled());
    const waists = savedFields().filter(
      (field) => field.type === "measurement" && field.measurementType === "waist_cm",
    );
    expect(waists).toHaveLength(1);
    expect(waists[0]).toMatchObject({ id: "waist", key: "waist", required: true });
  });

  it("own measurement question offers only the Other metric", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /What went well this week/ }));
    fireEvent.change(screen.getByLabelText("Answer type"), { target: { value: "measurement" } });
    const metric = screen.getByLabelText("Metric") as HTMLSelectElement;
    expect([...metric.options].map((option) => option.value)).toEqual(["other"]);
  });

  it("sends a FitBud form to its read-only page: there is no editor for it", async () => {
    api.getCheckinFormTemplate.mockResolvedValue(detail(forkFields(), 2, "global"));
    renderPage();
    expect(await screen.findByTestId("read-only-page")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save version" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add standard measure" })).toBeNull();
  });

  it("below 1024 a question opens in a panel, and the phone in another", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      renderPage();
      await screen.findByRole("list", { name: "Your own questions" });
      expect(screen.queryByRole("region", { name: "Question details" })).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /What went well/ }));
      const panel = screen.getByRole("dialog", { name: /^Question \d+ of \d+$/ });
      expect(within(panel).getByRole("textbox", { name: "Question" })).toBeTruthy();
      fireEvent.click(within(panel).getByRole("button", { name: "Done" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Preview" }));
      expect(screen.getByLabelText("Trainee phone preview")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Save version" })).toBeTruthy();
    } finally {
      window.matchMedia = original;
    }
  });
});
