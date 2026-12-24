/**
 * @vitest-environment happy-dom
 *
 * Z8-8: the Plan tab shows one current program card (frame 150) with its
 * workout part, nutrition part and a versions row, and the no-plan state of
 * frame 151.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { NUTRIENT_SCALE, type PlanContent } from "@fitbud/contracts";

const REL = "11111111-1111-4111-8111-111111111111";
const PLAN = "22222222-2222-4222-8222-222222222222";
const V2 = "33333333-3333-4333-8333-333333333332";
const V1 = "33333333-3333-4333-8333-333333333331";
const NEXT_PLAN = "44444444-4444-4444-8444-444444444444";
const NEXT_V1 = "55555555-5555-4555-8555-555555555551";

const api = vi.hoisted(() => ({
  listPlans: vi.fn(),
  listPlanTemplates: vi.fn(),
  getPlanVersion: vi.fn(),
  getPlanConsistency: vi.fn(),
  createPlanDraftFromVersion: vi.fn(),
  createPlan: vi.fn(),
  getClientWorkspace: vi.fn(),
  applyPlanTemplate: vi.fn(),
}));

vi.mock("../lib/api", () => ({ apiClient: api }));
vi.mock("../auth/AuthProvider", () => ({ useAuth: () => ({ me: null }) }));

import { ClientPlanPage } from "./ClientPlanPage";

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function food(kcal: number) {
  const scaled = kcal * NUTRIENT_SCALE;
  return {
    snapshotKind: "legacy" as const,
    name: "Dal and rice",
    classification: null,
    basis: null,
    canonical: null,
    serving: { label: "1 bowl", unit: "bowl", conversionScaled: null },
    quantityScaled: NUTRIENT_SCALE,
    calculated: {
      energyKcalScaled: scaled,
      proteinScaled: 10 * NUTRIENT_SCALE,
      carbsScaled: 30 * NUTRIENT_SCALE,
      fatScaled: 5 * NUTRIENT_SCALE,
      partial: false,
    },
  };
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];

/** Fat loss phase 2: 4 sessions, 4 meals a day, 1,950 kcal Mon–Fri and 1,800 at the weekend. */
function content(): PlanContent {
  const day = (n: number, name: string, weekday: number) => ({
    id: uuid(100 + n),
    order: n,
    name,
    weekday,
    required: true,
    instructions: null,
    exercises: [],
  });
  const meal = (n: number, name: string, weekdays: number[], kcal: number) => ({
    id: uuid(200 + n),
    order: n,
    name,
    mealType: null,
    applicableWeekdays: weekdays,
    localTime: null,
    required: true,
    scheduleHint: null,
    instructions: null,
    photoRequired: false,
    items: [food(kcal)],
  });
  return {
    workoutDays: [
      day(1, "Upper A", 1),
      day(2, "Lower A", 2),
      day(3, "Upper B", 4),
      day(4, "Lower B", 5),
    ],
    mealPrescriptions: [
      meal(1, "Breakfast", ALL_DAYS, 450),
      meal(2, "Lunch", ALL_DAYS, 600),
      meal(3, "Snack", ALL_DAYS, 300),
      meal(4, "Dinner", WEEKDAYS, 600),
      meal(5, "Light dinner", [0, 6], 450),
    ],
  } as unknown as PlanContent;
}

function version(over: Record<string, unknown>) {
  return {
    planId: PLAN,
    recordVersion: 0,
    creationSource: "template",
    sourceTemplateId: null,
    createdAt: "2026-09-19T06:00:00.000Z",
    updatedAt: "2026-09-19T06:00:00.000Z",
    ...over,
  };
}

const effective = version({
  id: V2,
  versionNumber: 2,
  status: "effective",
  publishedAt: "2026-09-19T06:00:00.000Z",
  effectiveFrom: "2026-09-20T18:30:00.000Z",
  effectiveTo: "2026-11-15T18:30:00.000Z",
});

function listPlansFor(query: { versionStatus?: string }) {
  if (query.versionStatus === "draft") return { nextCursor: null, items: [] };
  const scheduled = {
    plan: { id: NEXT_PLAN, coachingRelationshipId: REL, title: "Fat loss · phase 3" },
    versions: [
      version({
        id: NEXT_V1,
        planId: NEXT_PLAN,
        versionNumber: 1,
        status: "scheduled",
        publishedAt: "2026-10-17T06:00:00.000Z",
        effectiveFrom: "2026-11-15T18:30:00.000Z",
        effectiveTo: null,
      }),
    ],
  };
  if (query.versionStatus === "scheduled") return { nextCursor: null, items: [scheduled] };
  return {
    nextCursor: null,
    items: [
      scheduled,
      {
        plan: { id: PLAN, coachingRelationshipId: REL, title: "Fat loss · phase 2" },
        versions: [
          effective,
          version({
            id: V1,
            versionNumber: 1,
            status: "superseded",
            publishedAt: "2026-09-01T06:00:00.000Z",
            effectiveFrom: "2026-09-01T18:30:00.000Z",
            // Superseded mid-day (an adjustment sets effectiveTo: now): 10:00 IST Mon 14 Sep.
            effectiveTo: "2026-09-14T04:30:00.000Z",
          }),
        ],
      },
    ],
  };
}

function BuilderProbe() {
  const location = useLocation();
  return <p data-testid="builder-probe">{location.pathname + location.search}</p>;
}

function renderPage(opts: { plan: boolean; ended?: boolean; gender?: string; search?: string }) {
  const workspace = {
    header: {
      relationshipId: REL,
      traineeDisplayName: "Rohan Mehta",
      onboardingStatus: opts.ended ? "ended" : "active",
      traineeTimezone: "Asia/Kolkata",
      traineeProfile: { displayName: "Rohan Mehta", age: 29, gender: opts.gender ?? "male" },
      mealTimeOverrides: [],
    },
    plan: opts.plan
      ? {
          plan: { id: PLAN, coachingRelationshipId: REL, title: "Fat loss · phase 2" },
          version: { ...effective, content: content() },
        }
      : { plan: null, version: null },
    configuration: { configuration: null, subscription: null },
  };
  const context = {
    workspace,
    workspaceLoading: false,
    workspaceError: null,
    refreshEpoch: 0,
    reloadWorkspace: () => {},
    online: true,
    ended: opts.ended ?? false,
  };
  return render(
    <MemoryRouter initialEntries={[`/clients/${REL}/plan${opts.search ?? ""}`]}>
      <Routes>
        <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
          <Route path="plan" element={<ClientPlanPage />} />
          <Route path="plan/:planId/versions/:versionId/edit" element={<BuilderProbe />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  // Wed 21 Oct 2026, 10:00 IST: week 5 of the 21 Sep → 16 Nov block.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-21T04:30:00.000Z"));
  api.listPlans.mockImplementation(async (_rel: string, query: { versionStatus?: string }) =>
    listPlansFor(query),
  );
  api.getPlanConsistency.mockResolvedValue({ acknowledged: false, fingerprint: "" });
  api.listPlanTemplates.mockResolvedValue({ nextCursor: null, items: [] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("ClientPlanPage current program card (frame 150)", () => {
  it("shows one card with header, workout part and nutrition part", async () => {
    renderPage({ plan: true });
    const card = screen.getByRole("region", { name: "Fat loss · phase 2" });
    expect(within(card).getByText("Rohan's current program")).toBeTruthy();
    // Plan status `effective` reads "Active" through labelFor.
    expect(within(card).getByText("Active")).toBeTruthy();
    expect(within(card).getByTestId("plan-effective-line").textContent).toBe(
      // effectiveTo is local midnight Mon 16 Nov (exclusive), so the last day is Sun 15 Nov.
      "Effective since Mon 21 Sep · v2 · ends Sun 15 Nov",
    );
    expect(card.textContent).toContain("Week 5 of 8 · ");
    expect(card.textContent).toContain("what Rohan sees in the app today");

    const workout = within(card).getByRole("heading", { level: 3, name: "4 sessions a week" });
    expect(workout).toBeTruthy();
    expect(
      within(card).getByRole("heading", { level: 3, name: "1,800–1,950 kcal · 4 meals a day" }),
    ).toBeTruthy();
    expect(within(card).getAllByText("Fat loss · phase 2 · v2 · since Mon 21 Sep")).toHaveLength(2);

    const builders = within(card).getAllByRole("link", { name: /Open builder/ });
    expect(builders.map((link) => link.getAttribute("href"))).toEqual([
      `/clients/${REL}/plan/${PLAN}/versions/${V2}/edit?tab=workout`,
      `/clients/${REL}/plan/${PLAN}/versions/${V2}/edit?tab=nutrition`,
    ]);
  });

  it("lists the week Monday first with each day's session and meals, marking today", async () => {
    renderPage({ plan: true });
    const days = within(screen.getByTestId("week-strip")).getAllByRole("listitem");
    expect(days).toHaveLength(7);
    const text = days.map((day) => day.textContent);
    expect(text[0]).toBe("MonUpper AMon4 meals1,950 kcal");
    expect(text[2]).toBe("Wed (today)RestWed4 meals1,950 kcal");
    expect(text[6]).toBe("SunRestSun4 meals1,800 kcal");
    expect(days[2]!.getAttribute("aria-current")).toBe("date");
    expect(days.filter((day) => day.getAttribute("aria-current"))).toHaveLength(1);
  });

  it("shows the next scheduled version as a chip with a civil date", async () => {
    renderPage({ plan: true });
    expect((await screen.findByTestId("plan-next-version")).textContent).toBe(
      "Next: Fat loss · phase 3 from Mon 16 Nov",
    );
  });

  it("keeps Adjust plan and Replace from template beside the Plans / Coaching setup switch", () => {
    renderPage({ plan: true });
    const nav = screen.getByRole("navigation", { name: "Plan sections" });
    expect(within(nav).getByRole("link", { name: "Plans" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Coaching setup" }).getAttribute("href")).toBe(
      `/clients/${REL}/settings#coaching`,
    );
    expect(screen.getByRole("button", { name: "Adjust plan" }).className).toContain(
      "ui-btn-primary",
    );
    expect(screen.getByRole("button", { name: "Replace from template" }).className).toContain(
      "ui-btn-secondary",
    );
    expect(document.querySelector(".button-primary, .button-secondary, .button-ghost")).toBeNull();
    expect(screen.getByRole("button", { name: "Replace from template" })).toBeTruthy();
  });

  it("shows the versions row open with plan, part, version, status and inclusive civil dates", async () => {
    const view = renderPage({ plan: true });
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Fat loss · phase 3Workout · Nutritionv1ScheduledFrom Mon 16 NovYou · Sat 17 OctView Fat loss · phase 3 v1",
      // Exclusive local-midnight boundary → the day before.
      "Fat loss · phase 2Workout · Nutritionv2ActiveMon 21 Sep — Sun 15 NovYou · Sat 19 SepView Fat loss · phase 2 v2",
      // Mid-day boundary → that same civil day.
      "Fat loss · phase 2Workout · Nutritionv1SupersededWed 2 Sep — Mon 14 SepYou · Tue 1 SepView Fat loss · phase 2 v1",
    ]);
    expect(screen.getByTestId("versions-count").textContent).toBe("3 of 3");
    expect(within(table).getByRole("columnheader", { name: "Part" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "All" }).getAttribute("aria-checked")).toBe("true");
    expect(table.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|effective|%/);
    // TWF-1 item 7: the chevron toggle carries aria-expanded and rotates; no Hide/Show text.
    const toggle = screen.getByRole("button", { name: "Versions" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.querySelector(".plan-versions-chevron.is-open")).not.toBeNull();
    expect(toggle.textContent).not.toMatch(/Hide|Show/);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.querySelector(".plan-versions-chevron.is-open")).toBeNull();
    expect(view.container.querySelector(".versions-table")).toBeNull();
  });

  it("filters versions by status through the API and keeps N of M against the total", async () => {
    renderPage({ plan: true });
    await screen.findByRole("table");
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
      target: { value: "scheduled" },
    });
    await waitFor(() =>
      expect(api.listPlans).toHaveBeenCalledWith(REL, {
        cursor: undefined,
        limit: 20,
        versionStatus: "scheduled",
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("versions-count").textContent).toMatch(/^1 of /),
    );
  });

  it("filters the versions table by Workout / Nutrition part (frame 200)", async () => {
    renderPage({ plan: true });
    await screen.findByRole("table");
    expect(screen.getByRole("radiogroup", { name: "Part" }).className).toContain("ui-seg");
    fireEvent.click(screen.getByRole("radio", { name: "Workout" }));
    expect(screen.getByRole("radio", { name: "Workout" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    // Combined plans stay visible under Workout; Part column reads Workout.
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row").slice(1).length).toBeGreaterThan(0);
    expect(table.textContent).toContain("Workout");
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
      target: { value: "superseded" },
    });
    await waitFor(() =>
      expect(api.listPlans).toHaveBeenCalledWith(REL, {
        cursor: undefined,
        limit: 20,
        versionStatus: "superseded",
      }),
    );
  });

  it("is read-only for an ended client: no adjust actions, no app-today copy", () => {
    renderPage({ plan: true, ended: true });
    expect(screen.queryByRole("button", { name: "Adjust plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Replace from template" })).toBeNull();
    expect(screen.getByText("Coaching has ended. This plan is read-only.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("sees in the app today");
  });
});

describe("ClientPlanPage empty state (frame 151)", () => {
  it("explains what the client sees and offers template or scratch", () => {
    renderPage({ plan: false });
    expect(screen.getByRole("heading", { name: "No plan yet" })).toBeTruthy();
    expect(
      screen.getByText(
        "Start from a template or build from scratch. Rohan sees nothing in the app until you publish. Finish Coaching setup first so the expectations are set.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start from a template" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Build from scratch" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Versions/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Adjust plan" })).toBeNull();
  });

  it("reads identically for female, male and unset gender", () => {
    const texts: string[] = [];
    for (const gender of ["female", "male", ""]) {
      const view = renderPage({ plan: false, gender });
      texts.push(document.body.textContent ?? "");
      view.unmount();
    }
    expect(texts[1]).toBe(texts[0]);
    expect(texts[2]).toBe(texts[0]);
    expect(texts[0]).toContain("so the expectations are set.");
  });

  it("shows no actions for an ended client", () => {
    renderPage({ plan: false, ended: true });
    expect(screen.getByText("Coaching has ended, and there was no plan.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start from a template" })).toBeNull();
  });

  describe("Adjust plan deep link from a changed set (?adjust=<workoutDayId>)", () => {
    const DAY = "66666666-6666-4666-8666-666666666661";
    const DRAFT = "77777777-7777-4777-8777-777777777771";

    it("creates the adjustment draft once and opens the builder on that session", async () => {
      api.createPlanDraftFromVersion.mockResolvedValue({ id: DRAFT });
      renderPage({ plan: true, search: `?adjust=${DAY}` });
      const probe = await screen.findByTestId("builder-probe");
      expect(probe.textContent).toBe(`/clients/${REL}/plan/${PLAN}/versions/${DRAFT}/edit?day=${DAY}`);
      expect(api.createPlanDraftFromVersion).toHaveBeenCalledTimes(1);
      expect(api.createPlanDraftFromVersion.mock.calls[0]![1]).toEqual({
        sourceVersionId: V2,
        asAdjustment: true,
      });
    });

    it("reuses the existing draft and creates nothing", async () => {
      api.listPlans.mockImplementation(async (_rel: string, query: { versionStatus?: string }) =>
        query.versionStatus === "draft"
          ? {
              nextCursor: null,
              items: [
                {
                  plan: { id: PLAN, coachingRelationshipId: REL, title: "Fat loss · phase 2" },
                  versions: [version({ id: DRAFT, versionNumber: 3, status: "draft" })],
                },
              ],
            }
          : listPlansFor(query),
      );
      renderPage({ plan: true, search: `?adjust=${DAY}` });
      const probe = await screen.findByTestId("builder-probe");
      expect(probe.textContent).toBe(`/clients/${REL}/plan/${PLAN}/versions/${DRAFT}/edit?day=${DAY}`);
      expect(api.createPlanDraftFromVersion).not.toHaveBeenCalled();
    });

    it("does nothing for an ended client", async () => {
      renderPage({ plan: true, ended: true, search: `?adjust=${DAY}` });
      await screen.findByRole("region", { name: "Fat loss · phase 2" });
      expect(screen.queryByTestId("builder-probe")).toBeNull();
      expect(api.createPlanDraftFromVersion).not.toHaveBeenCalled();
    });
  });
});

describe("a plan that starts later (Wed 21 Oct today)", () => {
  function renderUpcoming() {
    const upcoming = {
      ...effective,
      publishedAt: "2026-10-20T06:00:00.000Z",
      // Mon 28 Dec, local midnight.
      effectiveFrom: "2026-12-27T18:30:00.000Z",
      effectiveTo: "2027-02-20T18:29:59.000Z",
    };
    api.listPlans.mockImplementation(async (_rel: string, query: { versionStatus?: string }) => {
      if (query.versionStatus) return { nextCursor: null, items: [] };
      return {
        nextCursor: null,
        items: [
          {
            plan: { id: PLAN, coachingRelationshipId: REL, title: "Fat loss · phase 2" },
            versions: [upcoming],
          },
          {
            plan: { id: NEXT_PLAN, coachingRelationshipId: REL, title: "Coaching plan" },
            versions: [
              version({
                id: NEXT_V1,
                planId: NEXT_PLAN,
                versionNumber: 1,
                status: "effective",
                publishedAt: "2026-09-01T06:00:00.000Z",
                effectiveFrom: "2026-09-01T18:30:00.000Z",
                effectiveTo: null,
              }),
            ],
          },
        ],
      };
    });
    const context = {
      workspace: {
        header: {
          relationshipId: REL,
          traineeDisplayName: "Rohan Mehta",
          onboardingStatus: "active",
          traineeTimezone: "Asia/Kolkata",
          traineeProfile: { displayName: "Rohan Mehta", age: 29, gender: "male" },
          mealTimeOverrides: [],
        },
        plan: {
          plan: { id: PLAN, coachingRelationshipId: REL, title: "Fat loss · phase 2" },
          version: { ...upcoming, content: content() },
        },
        configuration: { configuration: null, subscription: null },
      },
      workspaceLoading: false,
      workspaceError: null,
      online: true,
      ended: false,
    };
    render(
      <MemoryRouter initialEntries={[`/clients/${REL}/plan`]}>
        <Routes>
          <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
            <Route path="plan" element={<ClientPlanPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
  }

  it("reads Starts, not Active, and says what runs until then", async () => {
    renderUpcoming();
    const card = screen.getByRole("region", { name: "Fat loss · phase 2" });
    expect(within(card).getByText("Starts Mon 28 Dec")).toBeTruthy();
    expect(within(card).queryByText("Active")).toBeNull();
    expect(card.textContent).not.toContain("sees in the app today");
    expect(card.textContent).not.toContain("since");
    await waitFor(() =>
      expect(within(card).getByTestId("plan-starts-later").textContent).toBe(
        "Rohan will see it in the app from Mon 28 Dec. Coaching plan runs until then.",
      ),
    );
  });
});

describe("template picker on the plan page", () => {
  const item = (
    n: number,
    title: string,
    templateType: "workout" | "nutrition" | "combined",
    summary: { workoutDays: number; exercises: number; meals: number },
  ) => ({
    id: uuid(500 + n),
    title,
    templateType,
    ownership: n === 1 ? "trainer" : "global",
    structureSummary: summary,
  });

  beforeEach(() => {
    api.listPlanTemplates.mockResolvedValue({
      nextCursor: null,
      items: [
        item(1, "Push pull legs", "workout", { workoutDays: 3, exercises: 12, meals: 0 }),
        item(2, "Veg cut", "nutrition", { workoutDays: 0, exercises: 0, meals: 4 }),
        item(3, "Untitled workout", "workout", { workoutDays: 1, exercises: 0, meals: 0 }),
      ],
    });
    api.getClientWorkspace.mockResolvedValue({
      plan: { version: { content: content() } },
    });
  });

  async function open() {
    renderPage({ plan: true });
    const opener = screen.getByRole("button", { name: "Replace from template" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Replace from template" });
    await within(dialog).findByRole("radio", { name: /Push pull legs/ });
    return { dialog, opener };
  }

  it("starts with search focused, nothing chosen, and no empty template", async () => {
    const { dialog } = await open();
    expect(document.activeElement).toBe(
      within(dialog).getByRole("searchbox", { name: "Search templates" }),
    );
    const radios = within(dialog).getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((radio) => radio.checked)).toEqual([false, false]);
    expect(dialog.textContent).not.toContain("Untitled workout");
    expect(dialog.textContent).toContain("Workout · 3 days a week");
    expect(
      (within(dialog).getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(within(dialog).getByRole("tab", { name: /^All/ }).textContent).toBe("All2");
    expect(within(dialog).getByRole("tab", { name: /^Workouts/ }).textContent).toBe("Workouts1");
  });

  it("shows a failure inside the picker, re-reads the plan, and retries on the new version", async () => {
    const draftVersion = { id: uuid(601), status: "draft", versionNumber: 3, updatedAt: "2026-11-24T06:00:00.000Z" };
    api.listPlans.mockImplementation(async (_rel: string, query: { versionStatus?: string }) =>
      query.versionStatus === "draft"
        ? {
            nextCursor: null,
            items: [{ plan: { id: uuid(600), title: "Fat loss" }, versions: [draftVersion] }],
          }
        : listPlansFor(query),
    );
    let recordVersion = 3;
    api.getPlanVersion.mockImplementation(async () => ({
      ...draftVersion,
      recordVersion,
      content: content(),
    }));
    api.applyPlanTemplate.mockReset();
    api.applyPlanTemplate.mockImplementation(async () => {
      // Someone else saved the draft meanwhile.
      recordVersion = 4;
      throw new Error("boom");
    });
    const { dialog } = await open();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Push pull legs/ }));
    const confirm = within(dialog).getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    await waitFor(() => expect(confirm.disabled).toBe(false));
    fireEvent.click(confirm);
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBeTruthy();
    expect(alert.textContent).not.toContain("boom");
    await waitFor(() => expect(confirm.disabled).toBe(false));
    fireEvent.click(confirm);
    await waitFor(() => expect(api.applyPlanTemplate).toHaveBeenCalledTimes(2));
    expect(api.applyPlanTemplate.mock.calls.map((call) => call[1].expectedRecordVersion)).toEqual([
      3, 4,
    ]);
  });

  it("says what the chosen template replaces, filters, and returns focus on Escape", async () => {
    const { dialog, opener } = await open();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Push pull legs/ }));
    await waitFor(() =>
      expect(dialog.textContent).toContain(
        "Replaces 4 workouts. Meals stay as they are (4 a day).",
      ),
    );
    const confirm = within(dialog).getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);

    // A choice hidden by the filter cannot be confirmed.
    fireEvent.click(within(dialog).getByRole("tab", { name: /^Nutrition/ }));
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "zzz" } });
    expect(dialog.textContent).toContain("No templates match “zzz”.");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
