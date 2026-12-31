/**
 * @vitest-environment happy-dom
 *
 * The Plan tab: the running plan to read, what to do with it, its other
 * versions, and the no-plan state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { NUTRIENT_SCALE, type PlanContent } from "@fitbud/contracts";
import { watchListEnds } from "../test/listEnd";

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
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="builder-probe">{location.pathname + location.search}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

type PageOptions = {
  plan: boolean;
  ended?: boolean;
  gender?: string;
  search?: string;
  from?: string;
  /** Goes up when something about the client changed, so the page loads again. */
  epoch?: number;
};

function pageFor(opts: PageOptions) {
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
    refreshEpoch: opts.epoch ?? 0,
    reloadWorkspace: () => {},
    online: true,
    ended: opts.ended ?? false,
  };
  return (
    <MemoryRouter
      initialEntries={[...(opts.from ? [opts.from] : []), `/clients/${REL}/plan${opts.search ?? ""}`]}
    >
      <Routes>
        <Route path="/clients/:relationshipId" element={<Outlet context={context} />}>
          <Route path="plan" element={<ClientPlanPage />} />
          <Route path="plan/:planId/versions/:versionId/edit" element={<BuilderProbe />} />
        </Route>
        <Route path="/activity" element={<p>Activity page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

function renderPage(opts: PageOptions) {
  return render(pageFor(opts));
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
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("ClientPlanPage: the plan to read, and what to do with it (D-WEB-23, D-WEB-25)", () => {
  it("names the plan, where the client is in it and what it holds", () => {
    renderPage({ plan: true });
    const card = screen.getByRole("region", { name: "Fat loss · phase 2" });
    // Plan status `effective` reads "Active" through labelFor.
    expect(within(card).getByText("Active")).toBeTruthy();
    expect(within(card).getByTestId("plan-effective-line").textContent).toBe(
      // effectiveTo is local midnight Mon 16 Nov (exclusive), so the last day is Sun 15 Nov.
      "Version 2 · Week 5 of 8 · since Mon 21 Sep · until Sun 15 Nov",
    );
    const facts = within(card).getAllByRole("listitem").map((item) => item.textContent);
    expect(facts).toContain("4 training days");
    expect(facts).toContain("4 meals a day");
    expect(document.body.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|effective|%/);
  });

  it("shows the week Monday first and opens on today's session when there is one", () => {
    vi.setSystemTime(new Date("2026-10-22T04:30:00.000Z")); // Thu 22 Oct
    renderPage({ plan: true });
    const days = within(screen.getByRole("tablist", { name: "Day of the week" })).getAllByRole("tab");
    expect(days.map((day) => day.textContent)).toEqual([
      "MonUpper A0 sets",
      "TueLower A0 sets",
      "WedRest",
      "ThuUpper B0 sets",
      "FriLower B0 sets",
      "SatRest",
      "SunRest",
    ]);
    expect(days[3]!.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("heading", { level: 3, name: "Upper B" })).toBeTruthy();
  });

  it("switches to nutrition, and opens there from the Overview's Nutrition row", () => {
    const view = renderPage({ plan: true });
    fireEvent.click(screen.getByRole("radio", { name: "Nutrition" }));
    expect(screen.getByRole("heading", { level: 3, name: "Breakfast" })).toBeTruthy();
    view.unmount();
    renderPage({ plan: true, search: "?part=nutrition" });
    expect(screen.getByRole("radio", { name: "Nutrition" }).getAttribute("aria-checked")).toBe("true");
  });

  it("Adjust on a session opens the draft on that session", async () => {
    api.createPlanDraftFromVersion.mockResolvedValue({ id: V1 });
    renderPage({ plan: true });
    fireEvent.click(screen.getByRole("tab", { name: /^Fri/ }));
    fireEvent.click(screen.getByRole("button", { name: "Adjust Lower B" }));
    const probe = await screen.findByTestId("builder-probe");
    expect(probe.textContent).toBe(
      `/clients/${REL}/plan/${PLAN}/versions/${V1}/edit?day=${uuid(104)}`,
    );
  });

  it("has one primary action, and links to the coaching setup", () => {
    renderPage({ plan: true });
    expect(screen.getByRole("button", { name: "Adjust plan" }).className).toContain("ui-btn-primary");
    expect(document.querySelectorAll(".plan-page .ui-btn-primary")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Replace from template/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Save as template/ })).toBeTruthy();
    expect(
      document.querySelector(`a[href="/clients/${REL}/settings#coaching"]`),
    ).not.toBeNull();
    expect(document.querySelector(".button-primary, .button-secondary, .button-ghost")).toBeNull();
  });

  it("lists what comes next and the earlier versions with inclusive civil dates", async () => {
    renderPage({ plan: true });
    const coming = await screen.findByTestId("plan-coming");
    expect(within(coming).getAllByRole("link").map((row) => row.textContent)).toEqual([
      "Fat loss · phase 3From Mon 16 Novv1",
    ]);
    const earlier = screen.getByTestId("plan-versions");
    const rows = within(earlier).getAllByRole("link");
    // The running version is the page itself, so it is not listed. A mid-day
    // boundary (10:00 on Mon 14 Sep) counts that day as its last.
    expect(rows.map((row) => row.textContent)).toEqual([
      "Fat loss · phase 2Wed 2 Sep – Mon 14 Sepv1",
    ]);
    expect(rows[0]!.getAttribute("href")).toBe(`/clients/${REL}/plan/${PLAN}/versions/${V1}/edit`);
  });

  it("loads the next earlier versions as their end comes into view", async () => {
    const ends = watchListEnds();
    const first = api.listPlans.getMockImplementation()!;
    api.listPlans.mockImplementation(
      async (rel: string, query: { versionStatus?: string; cursor?: string }) => {
        const page = await first(rel, query);
        if (query.versionStatus) return page;
        return query.cursor ? { items: [], nextCursor: null } : { ...page, nextCursor: "next" };
      },
    );
    renderPage({ plan: true });
    const card = await screen.findByTestId("plan-versions");
    await waitFor(() => expect(ends.watching).toBe(1));
    expect(within(card).queryByRole("button", { name: /more/i })).toBeNull();
    ends.reach();
    await waitFor(() =>
      expect(api.listPlans).toHaveBeenCalledWith(REL, { cursor: "next", limit: 20 }),
    );
    await waitFor(() => expect(ends.watching).toBe(0));
    expect(within(card).getAllByRole("link")).toHaveLength(1);
  });

  it("a failed versions load offers Retry and keeps the plan readable", async () => {
    api.listPlans.mockImplementation(async (_rel: string, query: { versionStatus?: string }) => {
      if (query.versionStatus) return { nextCursor: null, items: [] };
      throw new Error("boom");
    });
    renderPage({ plan: true });
    const card = await screen.findByTestId("plan-versions");
    const alert = await within(card).findByRole("alert");
    expect(alert.textContent).not.toContain("boom");
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Fat loss · phase 2" })).toBeTruthy();
  });

  it("a failed reload keeps the versions, says so, and tries the same thing again", async () => {
    const { rerender } = renderPage({ plan: true });
    const card = await screen.findByTestId("plan-versions");
    expect(await within(card).findAllByRole("link")).toHaveLength(1);

    const works = api.listPlans.getMockImplementation()!;
    api.listPlans.mockImplementation(async (rel: string, query: { versionStatus?: string }) => {
      if (query.versionStatus) return works(rel, query);
      throw new Error("boom");
    });
    rerender(pageFor({ plan: true, epoch: 1 }));
    const alert = await within(card).findByRole("alert");
    expect(alert.textContent).not.toContain("boom");
    expect(within(card).getAllByRole("link")).toHaveLength(1);

    api.listPlans.mockClear();
    api.listPlans.mockImplementation(works);
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(within(card).queryByRole("alert")).toBeNull());
    expect(api.listPlans).toHaveBeenCalledWith(REL, { cursor: undefined, limit: 20 });
    expect(within(card).getAllByRole("link")).toHaveLength(1);
  });

  it("is read-only for an ended client: the plan can be read, nothing can be changed", () => {
    renderPage({ plan: true, ended: true });
    expect(screen.queryByRole("button", { name: /Adjust|Replace|Save as template/ })).toBeNull();
    expect(screen.getByText("Coaching has ended. This plan is read-only.")).toBeTruthy();
    expect(screen.getByRole("tablist", { name: "Day of the week" })).toBeTruthy();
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

    it("is not a page Back can land on, which would open the builder again", async () => {
      api.createPlanDraftFromVersion.mockResolvedValue({ id: DRAFT });
      renderPage({ plan: true, search: `?adjust=${DAY}`, from: "/activity" });
      await screen.findByTestId("builder-probe");
      fireEvent.click(screen.getByRole("button", { name: "Browser back" }));
      expect(await screen.findByText("Activity page")).toBeTruthy();
      expect(api.createPlanDraftFromVersion).toHaveBeenCalledTimes(1);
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
    const opener = screen.getByRole("button", { name: /^Replace from template/ });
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
