/**
 * @vitest-environment happy-dom
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listPlanTemplatesExtended: vi.fn(),
  listOnboardingFormTemplates: vi.fn(),
  listCheckinFormTemplates: vi.fn(),
  listClients: vi.fn(),
  getPlanTemplate: vi.fn(),
  listExerciseLibrary: vi.fn(),
  listPlans: vi.fn(async () => ({ items: [], nextCursor: null })),
  getClientWorkspace: vi.fn(async () => ({ plan: { plan: null, version: null } })),
  me: vi.fn(),
}));

vi.mock("../lib/http-api", () => ({
  listPlanTemplatesExtended: api.listPlanTemplatesExtended,
}));

vi.mock("../lib/api", () => ({
  apiClient: {
    listOnboardingFormTemplates: api.listOnboardingFormTemplates,
    listCheckinFormTemplates: api.listCheckinFormTemplates,
    listClients: api.listClients,
    getPlanTemplate: api.getPlanTemplate,
    listExerciseLibrary: api.listExerciseLibrary,
    listPlans: api.listPlans,
    getClientWorkspace: api.getClientWorkspace,
    me: api.me,
  },
}));

vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({
    me: {
      trainerProfile: { displayName: "Rahul Verma" },
      timezone: "Asia/Kolkata",
    },
  }),
}));

vi.mock("../hooks/useOnline", () => ({
  useOnline: () => true,
}));

import { TemplatesHub } from "./TemplatesHub";
import { UsedByCell } from "./templates/UsedByCell";

const NOW = "2026-11-12T10:00:00.000Z";

function plan(
  id: string,
  title: string,
  templateType: "workout" | "nutrition" | "combined",
  ownership: "global" | "trainer",
) {
  return {
    id,
    title,
    templateType,
    ownership,
    trainerUserId: ownership === "trainer" ? "11111111-1111-4111-8111-111111111111" : null,
    recordVersion: 2,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function renderHub(path = "/templates") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/templates/*" element={<TemplatesHub />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("TemplatesHub Z12-13", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  beforeEach(() => {
    api.listPlanTemplatesExtended.mockImplementation(
      async (query: { templateType?: string }) => ({
        nextCursor: null,
        items: [
          plan(
            "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
            "Fat loss base · Rahul",
            "workout",
            "trainer",
          ),
          plan(
            "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
            "Strength base",
            "workout",
            "global",
          ),
          plan(
            "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
            "Demo Indian meals",
            "nutrition",
            "trainer",
          ),
          plan(
            "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
            "Veg fat-loss base",
            "nutrition",
            "global",
          ),
        ].filter((item) =>
          query.templateType ? item.templateType === query.templateType : true,
        ),
      }),
    );
    api.listOnboardingFormTemplates.mockResolvedValue({
      nextCursor: null,
      items: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
          name: "FitBud intake",
          ownership: "global",
          trainerUserId: null,
          latestVersionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
          latestVersionNumber: 1,
          updatedAt: NOW,
        },
      ],
    });
    api.listCheckinFormTemplates.mockResolvedValue({
      nextCursor: null,
      items: [
        {
          id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
          name: "Weekly check-in",
          ownership: "global",
          trainerUserId: null,
          latestVersionId: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
          latestVersionNumber: 1,
          updatedAt: NOW,
        },
      ],
    });
    api.listClients.mockResolvedValue({
      nextCursor: null,
      items: [
        {
          relationshipId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
          traineeDisplayName: "Vikram Singh",
          status: "coaching_ready",
        },
        {
          relationshipId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
          traineeDisplayName: "Kavya Ended",
          status: "ended",
        },
      ],
    });
    api.getPlanTemplate.mockResolvedValue({
      content: { workoutDays: [{ exercises: [{}, {}, {}, {}] }] },
    });
    api.listExerciseLibrary.mockResolvedValue({ items: [], nextCursor: null });
  });

  it("renders the unified table with type filters", async () => {
    renderHub("/templates");
    await waitFor(() =>
      expect(screen.getByRole("columnheader", { name: "Template" })).toBeTruthy(),
    );
    expect(screen.getByText("Plans and forms you can reuse for any client")).toBeTruthy();
    expect(screen.getByRole("button", { name: /New template/i })).toBeTruthy();
    const tabs = within(screen.getByRole("tablist", { name: "Template types" }));
    expect(tabs.getByRole("tab", { name: /^All/ })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: /^Workouts/ })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: /^Nutrition/ })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: /^Check-in forms/ })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: /^Intake forms/ })).toBeTruthy();
    expect(screen.getByText("Fat loss base · Rahul")).toBeTruthy();
    expect(screen.getByText("FitBud intake")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Use for client" }).length).toBeGreaterThan(0);
  });

  it("shows Mine empty for nutrition with Show FitBud templates", async () => {
    api.listPlanTemplatesExtended.mockImplementation(
      async (query: { templateType?: string }) => ({
        nextCursor: null,
        items:
          query.templateType === "nutrition"
            ? [
                plan(
                  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
                  "Veg fat-loss base",
                  "nutrition",
                  "global",
                ),
              ]
            : [],
      }),
    );
    api.listOnboardingFormTemplates.mockResolvedValue({
      nextCursor: null,
      items: [],
    });
    api.listCheckinFormTemplates.mockResolvedValue({
      nextCursor: null,
      items: [],
    });

    renderHub("/templates/diets?scope=mine");
    await waitFor(() =>
      expect(screen.getByTestId("templates-mine-empty")).toBeTruthy(),
    );
    expect(
      screen.getByRole("heading", {
        name: "No nutrition templates of your own yet",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Show FitBud templates" }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "Clear filters" }).length,
    ).toBeGreaterThan(0);
  });

  it("sends the selected scope to the API and badges count that scope's rows", async () => {
    api.listPlanTemplatesExtended.mockImplementation(
      async (query: { templateType?: string; scope?: string }) => ({
        nextCursor: null,
        items: [
          plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", "Fat loss base · Rahul", "workout", "trainer"),
          plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", "Strength base", "workout", "global"),
          plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", "Demo Indian meals", "nutrition", "trainer"),
        ].filter(
          (item) =>
            (!query.templateType || item.templateType === query.templateType) &&
            (query.scope === "bases"
              ? item.ownership === "global"
              : query.scope === "mine"
                ? item.ownership === "trainer"
                : true),
        ),
      }),
    );
    renderHub("/templates/workouts?scope=bases");
    await waitFor(() => expect(screen.getByText("Strength base")).toBeTruthy());
    expect(screen.queryByText("Fat loss base · Rahul")).toBeNull();
    const calls = api.listPlanTemplatesExtended.mock.calls.map(
      (c) => c[0] as { templateType?: string; scope?: string },
    );
    expect(
      calls.some((c) => c.templateType === "workout" && c.scope === "bases"),
    ).toBe(true);
    const tabs = within(screen.getByRole("tablist", { name: "Template types" }));
    // Badges equal the loaded rows of the current scope: one base workout, no
    // base nutrition template.
    await waitFor(() =>
      expect(tabs.getByRole("tab", { name: /^Workouts\s*1/ })).toBeTruthy(),
    );
    expect(tabs.getByRole("tab", { name: /^Nutrition\s*0/ })).toBeTruthy();
  });

  it("shows the load error and no misleading 0 badges when a list fails", async () => {
    api.listPlanTemplatesExtended.mockRejectedValue(new Error("boom"));
    renderHub("/templates/workouts");
    await waitFor(() =>
      expect(screen.getAllByText("Could not load this list.").length).toBeGreaterThan(0),
    );
    const tabs = within(screen.getByRole("tablist", { name: "Template types" }));
    expect(tabs.getByRole("tab", { name: /^Workouts/ }).textContent).not.toMatch(/\d/);
    expect(tabs.getByRole("tab", { name: /^Nutrition/ }).textContent).not.toMatch(/\d/);
  });

  it("opens Use modal with Open draft copy", async () => {
    renderHub("/templates/workouts");
    await waitFor(() =>
      expect(screen.getByText("Strength base")).toBeTruthy(),
    );
    const useButtons = screen.getAllByRole("button", { name: "Use for client" });
    fireEvent.click(useButtons[0]!);
    await waitFor(() =>
      expect(screen.getByTestId("use-template-modal")).toBeTruthy(),
    );
    expect(screen.getByRole("button", { name: "Open draft" })).toBeTruthy();
    const modal = screen.getByTestId("use-template-modal");
    fireEvent.click(within(modal).getByRole("combobox", { name: "Client" }));
    fireEvent.click(within(modal).getByRole("option", { name: /Vikram/ }));
    await waitFor(() =>
      expect(modal.textContent).toMatch(/This opens a draft plan for Vikram/i),
    );
    expect(
      within(modal).getByRole("combobox", { name: "Client" }),
    ).toBeTruthy();
    expect(screen.queryByText("Kavya")).toBeNull();
  });

  it("offers Finish it instead of Use for client on an empty template", async () => {
    api.listPlanTemplatesExtended.mockImplementation(
      async (query: { templateType?: string }) => ({
        nextCursor: null,
        items:
          query.templateType === "workout"
            ? [
                {
                  ...plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab1", "Untitled workout", "workout", "trainer"),
                  structureSummary: { workoutDays: 1, exercises: 0, meals: 0 },
                },
              ]
            : [],
      }),
    );
    renderHub("/templates/workouts");
    expect(
      await screen.findByRole("button", { name: "Finish it: Untitled workout" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use for client" })).toBeNull();
  });

  it("Use for client is a Quiet button and the client rows share one separator", async () => {
    renderHub("/templates/workouts");
    await waitFor(() =>
      expect(screen.getByText("Strength base")).toBeTruthy(),
    );
    const useButtons = screen.getAllByRole("button", { name: "Use for client" });
    for (const button of useButtons) {
      expect(button.className).toContain("ui-btn-quiet");
      expect(button.className).not.toContain("ui-btn-secondary");
    }
    fireEvent.click(useButtons[0]!);
    const modal = await screen.findByTestId("use-template-modal");
    fireEvent.click(within(modal).getByRole("combobox", { name: "Client" }));
    const options = within(modal).getAllByRole("option");
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      const seps = option.querySelectorAll(".tpl-combo-sep");
      expect(seps).toHaveLength(1);
      expect(option.querySelector(".tpl-combo-status > .tpl-combo-sep")).toBeTruthy();
    }
  });

  it("loads no template detail and no client directory on hub load (TWL-9b)", async () => {
    api.listPlanTemplatesExtended.mockImplementation(
      async (query: { templateType?: string }) => ({
        nextCursor: null,
        items: [
          {
            ...plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", "Strength base", "workout", "global"),
            structureSummary: {
              workoutDays: 3,
              exercises: 12,
              meals: 0,
              sets: 39,
              trainingWeekdays: [1, 3, 5],
              mealsPerDay: null,
              kcalPerDay: null,
            },
          },
          {
            ...plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4", "Veg fat-loss base", "nutrition", "global"),
            structureSummary: {
              workoutDays: 0,
              exercises: 0,
              meals: 4,
              sets: 0,
              trainingWeekdays: [],
              mealsPerDay: { min: 3, max: 4 },
              kcalPerDay: { min: 1450, max: 1610 },
            },
          },
          {
            ...plan("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5", "Full block", "combined", "global"),
            structureSummary: { workoutDays: 1, exercises: 4, meals: 5 },
          },
        ].filter((i) => (query.templateType ? i.templateType === query.templateType : true)),
      }),
    );
    renderHub("/templates");
    await waitFor(() => expect(screen.getByText("Strength base")).toBeTruthy());
    // Schedule and total come from the list summary.
    const workout = within(screen.getByText("Strength base").closest("tr")!);
    expect(workout.getByText("Workout · FitBud")).toBeTruthy();
    expect(workout.getByText("3 days")).toBeTruthy();
    expect(workout.getByText(": Monday, Wednesday, Friday")).toBeTruthy();
    expect(workout.getByText("39 sets")).toBeTruthy();
    const diet = within(screen.getByText("Veg fat-loss base").closest("tr")!);
    expect(diet.getByText("3–4 meals a day")).toBeTruthy();
    expect(diet.getByText("1,450–1,610 kcal")).toBeTruthy();
    // An older API sends counts only: today's words, nothing made up.
    const full = within(screen.getByText("Full block").closest("tr")!);
    expect(full.getByText("1 day")).toBeTruthy();
    expect(full.getByText("4 exercises")).toBeTruthy();
    expect(api.getPlanTemplate).not.toHaveBeenCalled();
    expect(api.listClients).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "Use for client" })[0]!);
    await screen.findByTestId("use-template-modal");
    expect(api.listClients).toHaveBeenCalledTimes(1);
    expect(api.getPlanTemplate).not.toHaveBeenCalled();
  });

  it("shows no made-up numbers when the list has no summary", async () => {
    renderHub("/templates/workouts");
    await waitFor(() => expect(screen.getByText("Strength base")).toBeTruthy());
    expect(api.getPlanTemplate).not.toHaveBeenCalled();
    const row = within(screen.getByText("Strength base").closest("tr")!);
    expect(row.getByText("Workout · FitBud")).toBeTruthy();
    expect(row.getByText("Schedule not known")).toBeTruthy();
    expect(row.getByText("Total not known")).toBeTruthy();
  });

  it("opens Make your own copy from the base overflow", async () => {
    renderHub("/templates/workouts");
    await waitFor(() =>
      expect(screen.getByText("Strength base")).toBeTruthy(),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /More actions for Strength base/i }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Make a copy/i }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("fork-template-modal")).toBeTruthy(),
    );
    expect(
      screen.getByRole("heading", { name: "Make a copy" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make a copy" })).toBeTruthy();
    expect(screen.getByText(/aren.t affected/)).toBeTruthy();
  });

  it("shows counts on the type tabs", async () => {
    renderHub("/templates");
    await waitFor(() => expect(screen.getByText("Strength base")).toBeTruthy());
    const tabs = within(screen.getByRole("tablist", { name: "Template types" }));
    // 2 workouts, 2 nutrition, 1 check-in form, 1 intake form: 6 in all.
    expect(tabs.getByRole("tab", { name: "All 6" })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: "Workouts 2" })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: "Nutrition 2" })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: "Check-in forms 1" })).toBeTruthy();
    expect(tabs.getByRole("tab", { name: "Intake forms 1" })).toBeTruthy();
  });

  it("opens a template from its row or name, and offers Edit only on the trainer's own", async () => {
    renderHub("/templates/workouts");
    const link = await screen.findByRole("link", { name: "Strength base" });
    expect(link.getAttribute("href")).toBe(
      "/templates/workouts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    );
    fireEvent.click(screen.getByRole("button", { name: "More actions for Strength base" }));
    expect(screen.queryByRole("menuitem", { name: /Edit/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Strength base" }));
    fireEvent.click(screen.getByRole("button", { name: "More actions for Fat loss base · Rahul" }));
    expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Fat loss base · Rahul" }));

    fireEvent.click(link.closest("tr")!.querySelector(".col-total")!);
    await waitFor(() => expect(screen.getByTestId("screen-template-view")).toBeTruthy());
  });

  it("offers no Use button on an intake form, which is picked when adding a client", async () => {
    renderHub("/templates/onboarding");
    const row = within((await screen.findByText("FitBud intake")).closest("tr")!);
    expect(row.queryByRole("button", { name: "Use for client" })).toBeNull();
    expect(row.getByRole("button", { name: "More actions for FitBud intake" })).toBeTruthy();
  });
});

describe("UsedByCell", () => {
  const ids = [
    "11111111-1111-4111-8111-111111111111",
    "22222222-2222-4222-8222-222222222222",
    "33333333-3333-4333-8333-333333333333",
  ];
  const clients = ids.map((id, index) => ({
    relationshipId: id,
    traineeDisplayName: ["Ananya Bose", "Deepak Nair", "Priya Iyer"][index]!,
    status: "coaching_ready",
  })) as never;

  afterEach(cleanup);

  it("says Not used yet only when the count is 0", () => {
    render(<UsedByCell usedBy={{ count: 0, clientIds: [] }} clients={clients} />);
    expect(screen.getByText("Not used yet")).toBeTruthy();
  });

  it("shows one client with one avatar", () => {
    render(<UsedByCell usedBy={{ count: 1, clientIds: [ids[0]!] }} clients={clients} />);
    expect(screen.getByText("1 client")).toBeTruthy();
    expect(screen.getAllByTestId("used-by-avatar")).toHaveLength(1);
  });

  it("shows two clients", () => {
    render(
      <UsedByCell
        usedBy={{ count: 2, clientIds: [ids[0]!, ids[1]!] }}
        clients={clients}
      />,
    );
    expect(screen.getByText("2 clients")).toBeTruthy();
    expect(screen.getAllByTestId("used-by-avatar")).toHaveLength(2);
  });

  it("caps the avatars at three for four or more clients", () => {
    const fourIds = [...ids, "44444444-4444-4444-8444-444444444444"];
    render(
      <UsedByCell
        usedBy={{ count: 4, clientIds: fourIds }}
        clients={clients}
      />,
    );
    expect(screen.getByText("4 clients")).toBeTruthy();
    expect(screen.getAllByTestId("used-by-avatar")).toHaveLength(3);
  });

  it("renders a dash, not a crash, when the field is missing", () => {
    render(<UsedByCell usedBy={undefined} clients={clients} />);
    expect(screen.queryByText("Not used yet")).toBeNull();
    expect(screen.getByTestId("used-by-unknown")).toBeTruthy();
  });
});
