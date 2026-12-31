/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { PlanContent } from "@fitbud/contracts";
import { CELL_PAUSE_MS } from "./CellInput";
// The phone is a lazy chunk; loaded here, it is ready when a test opens it.
import "../phone/PhoneStage";
import { pickOption } from "../../test/fields";
import { PlanBuilder } from "./PlanBuilder";

const media = vi.hoisted(() => ({
  /** Queries that currently match. Empty = wide (≥1280). */
  matching: new Set<string>(),
}));

vi.mock("../../hooks/useMediaQuery", () => ({
  useMediaQuery: (query: string) => media.matching.has(query),
}));

vi.mock("../../lib/api", () => ({
  apiClient: {
    listFoodLibrary: vi.fn(async () => ({ items: [], nextCursor: null })),
    listExerciseLibrary: vi.fn(async () => ({ items: [LIBRARY_ROW], nextCursor: null })),
    getExerciseLibraryDetail: vi.fn(async () => ({ item: { thumbnailUrl: null } })),
  },
}));

const LIBRARY_ROW = vi.hoisted(() => ({
  id: "99999999-9999-4999-8999-999999999999",
  ownership: "global",
  trainerUserId: null,
  name: "Goblet squat",
  instructions: null,
  primaryMuscles: ["quads"],
  secondaryMuscles: [],
  equipment: ["dumbbell"],
  difficulty: null,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}));

const workoutContent: PlanContent = {
  workoutDays: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      order: 1,
      name: "Lower A",
      weekday: 2,
      required: true,
      exercises: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          order: 1,
          name: "Back squat",
          instructions: "Brace",
          primaryMuscles: ["quads"],
          secondaryMuscles: [],
          equipment: ["barbell"],
          difficulty: null,
          setTargets: [
            {
              id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              order: 1,
              reps: 6,
              loadLabel: "60 kg",
              rpe: null,
              restSeconds: 120,
            },
          ],
        },
      ],
    },
  ],
  mealPrescriptions: [
    {
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      order: 1,
      name: "Lunch",
      mealType: "lunch",
      applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
      localTime: "13:30",
      scheduleHint: null,
      instructions: "Bajra roti, Moong dal",
      photoRequired: false,
      required: true,
      items: [
        {
          snapshotKind: "legacy",
          name: "Jowar roti",
          classification: null,
          basis: null,
          canonical: null,
          serving: { label: "2 roti", unit: "portion", conversionScaled: null },
          quantityScaled: 1_000_000,
          calculated: {
            energyKcalScaled: 220_000_000,
            proteinScaled: null,
            carbsScaled: null,
            fatScaled: null,
            partial: true,
          },
        },
      ],
    },
  ],
};

function setMode(mode: "wide" | "narrow" | "small") {
  media.matching.clear();
  if (mode === "small") {
    media.matching.add("(max-width: 1023px)");
    media.matching.add("(max-width: 1279px)");
  } else if (mode === "narrow") {
    media.matching.add("(max-width: 1279px)");
  }
}

const LUNCH = workoutContent.mealPrescriptions[0]!;
const LOWER_A = workoutContent.workoutDays[0]!;

/** The strip cards, as read: title, name, facts. */
const cards = (label = "Day of the week") =>
  within(screen.getByRole("tablist", { name: label })).getAllByRole("tab");
const openCard = () => cards().find((tab) => tab.getAttribute("aria-selected") === "true")!;
const cell = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

/** Type into a cell and leave it with Enter, as a trainer would. */
function type(name: string, value: string) {
  fireEvent.change(cell(name), { target: { value } });
  fireEvent.keyDown(cell(name), { key: "Enter" });
}

function menu(label: string, item: string) {
  fireEvent.click(screen.getByRole("button", { name: `Actions for ${label}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

function renderBuilder(
  over: Partial<Parameters<typeof PlanBuilder>[0]> = {},
  tab: "workout" | "nutrition" = "workout",
) {
  const save = vi.fn<(title: string, content: PlanContent) => Promise<void>>(async () => undefined);
  render(
    <MemoryRouter>
      <PlanBuilder
        backTo="/clients/r/plan"
        backLabel="Back to plan"
        initialTitle="Marathon strength"
        initialContent={workoutContent}
        statusLabel="Draft v3"
        tab={tab}
        save={save}
        online
        clientName="Vikram"
        onPublish={() => undefined}
        screenId={tab === "nutrition" ? "screen-TW-14" : "screen-TW-13"}
        {...over}
      />
    </MemoryRouter>,
  );
  return { save };
}

beforeEach(() => {
  setMode("wide");
});

afterEach(() => {
  cleanup();
});

describe("PlanBuilder page", () => {
  it("shows the week, the chosen day as a table, and the library beside it", () => {
    renderBuilder();
    expect(screen.getByRole("heading", { level: 2, name: "Weekly schedule" })).toBeTruthy();
    expect(cards().map((tab) => tab.querySelector(".pv-day-t")?.textContent)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    // The plan opens on its first training day, not on an empty Monday.
    expect(openCard().textContent).toMatch(/^TueLower A1 set/);
    expect(cell("Workout name").value).toBe("Lower A");
    expect(cell("Sets for Back squat").value).toBe("1");
    expect(cell("Reps for Back squat").value).toBe("6");
    expect(cell("Load for Back squat").value).toBe("60 kg");
    expect(cell("Rest for Back squat").value).toBe("2 min");
    expect(screen.getByTestId("library-drawer").textContent).toMatch(/Exercises/);
  });

  it("header: whose plan, its facts and saved state, and one main action", () => {
    renderBuilder();
    expect(screen.getByRole("link", { name: "Vikram's plan" }).getAttribute("href")).toBe(
      "/clients/r/plan",
    );
    expect(cell("Plan title").value).toBe("Marathon strength");
    expect(screen.getByText("1 training day · 1 set per week")).toBeTruthy();
    expect(screen.getByTestId("autosave-status").textContent).toBe("Saved");
    expect(screen.getByRole("button", { name: "Publish & schedule" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Preview" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true);
    // A template has no draft state: the list calls it Published (D-WEB-14).
    expect(screen.queryByTestId("builder-version-pill")).toBeNull();
    cleanup();

    renderBuilder({ clientName: undefined, backLabel: "Workout templates" });
    expect(screen.getByRole("link", { name: "Workout templates" })).toBeTruthy();
  });

  it("offers Training and Nutrition only when the plan can hold both", () => {
    renderBuilder();
    expect(screen.queryByRole("radio", { name: "Nutrition" })).toBeNull();
    cleanup();
    const onTabChange = vi.fn();
    renderBuilder({ onTabChange });
    fireEvent.click(screen.getByRole("radio", { name: "Nutrition" }));
    expect(onTabChange).toHaveBeenCalledWith("nutrition");
  });

  it("status pill follows the version state", () => {
    renderBuilder({ versionPill: { state: "draft", versionNumber: 3 } });
    const draft = screen.getByTestId("builder-version-pill");
    expect(draft.textContent).toBe("Draft · v3");
    expect(draft.querySelector(".ui-p-neutral")).toBeTruthy();
    cleanup();

    renderBuilder({ versionPill: { state: "published", versionNumber: 2 }, readOnly: true });
    const published = screen.getByTestId("builder-version-pill");
    expect(published.textContent).toBe("Published · v2");
    expect(published.querySelector(".ui-p-done")).toBeTruthy();
    expect(published.querySelector("svg")).toBeTruthy();
    expect(screen.queryByText("Draft")).toBeNull();
    cleanup();

    renderBuilder({ versionPill: null, readOnly: true });
    expect(screen.queryByTestId("builder-version-pill")).toBeNull();
  });
});

describe("PlanBuilder at each width", () => {
  it("narrow (1024): the library opens over the page and gives the cursor back", async () => {
    setMode("narrow");
    renderBuilder();
    expect(cell("Reps for Back squat").value).toBe("6");
    expect(screen.queryByTestId("library-drawer")).toBeNull();
    const add = screen.getByRole("button", { name: "Add exercise" });
    add.focus();
    fireEvent.click(add);
    const drawer = screen.getByTestId("library-drawer");
    expect(drawer.textContent).toMatch(/Adds to Lower A/);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("searchbox", { name: "Search exercises" }),
      ),
    );
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByTestId("library-drawer")).toBeNull();
    expect(document.activeElement).toBe(add);
  });

  it("small (<1024): the plan reads, nothing edits, and a note says why", () => {
    setMode("small");
    const { save } = renderBuilder();
    const notice = screen.getByTestId("builder-small-screen");
    expect(notice.textContent).toMatch(/Open on a larger screen to edit/);
    expect(notice.textContent).toMatch(/1024 px/);
    const summary = screen.getByTestId("builder-readonly-summary");
    expect(summary.textContent).toMatch(/Tue/);
    expect(summary.textContent).toMatch(/Lower A/);
    expect(summary.textContent).toMatch(/Back squat/);
    expect(summary.textContent).toMatch(/Rest/);
    expect(
      (screen.getByRole("button", { name: "Publish & schedule" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByRole("heading", { level: 1, name: "Marathon strength" })).toBeTruthy();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryByTestId("library-drawer")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("read-only: the whole plan is there without a field, an action or a library", () => {
    renderBuilder({ readOnly: true, readOnlyNote: "Create a new version to edit this plan." });
    expect(screen.getByText("Create a new version to edit this plan.")).toBeTruthy();
    expect(screen.getByTestId("builder-readonly-summary").textContent).toMatch(/Back squat/);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    for (const name of ["Undo", "Copy day", "Add exercise", "Publish & schedule"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByTestId("library-drawer")).toBeNull();
    expect(screen.getByRole("button", { name: "Preview" })).toBeTruthy();
  });
});

describe("PlanBuilder training days", () => {
  it("a rest day says so and starts a workout only when asked", () => {
    renderBuilder();
    fireEvent.click(cards()[2]!);
    expect(openCard().textContent).toMatch(/^WedRest/);
    expect(screen.getByTestId("rest-day").textContent).toMatch(/Wednesday is a rest day/);
    expect(screen.getByText("1 training day · 1 set per week")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Add a workout" }));
    expect(screen.queryByTestId("rest-day")).toBeNull();
    expect(screen.getByTestId("session-empty")).toBeTruthy();
    expect(openCard().textContent).toMatch(/^Wed/);
    expect(openCard().textContent).not.toMatch(/Rest/);
  });

  it("adding from the library on a rest day starts that day's workout, as one undo step", async () => {
    renderBuilder();
    fireEvent.click(cards()[2]!);
    expect(screen.getByText("Adding an exercise starts a workout on Wednesday.")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /^Add Goblet squat/ }));
    expect(cell("Sets for Goblet squat").value).toBe("1");
    expect(screen.getByText("2 training days · 2 sets per week")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByTestId("rest-day")).toBeTruthy();
  });

  it("two workouts on a day, and one with no day, can all be reached and edited", async () => {
    const content: PlanContent = {
      ...workoutContent,
      workoutDays: [
        LOWER_A,
        { ...LOWER_A, id: "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa", order: 2, name: "Core", exercises: [] },
        { ...LOWER_A, id: "22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa", order: 3, name: "Spare", weekday: null },
      ],
    };
    renderBuilder({ initialContent: content });
    expect(screen.getAllByTestId("session-board")).toHaveLength(2);
    // The library adds to the workout last worked in, and says which.
    const core = screen.getByRole("region", { name: "Core" });
    fireEvent.click(within(core).getByRole("button", { name: "Add exercise" }));
    expect(screen.getByTestId("library-drawer").textContent).toMatch(/Adds to Core/);
    fireEvent.click(await screen.findByRole("button", { name: /^Add Goblet squat/ }));
    expect(within(core).getByRole("textbox", { name: "Sets for Goblet squat" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /No day yet/ }));
    expect(cell("Workout name").value).toBe("Spare");
    expect(screen.getByText("No weekday yet, so this workout won't be scheduled.")).toBeTruthy();
  });

  it("Copy day copies onto the next free weekday and opens it", () => {
    renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "Copy day" }));
    expect(openCard().textContent).toMatch(/^MonLower A/);
    expect(cell("Reps for Back squat").value).toBe("6");
  });

  it("Copy day is not offered when every weekday has a workout", () => {
    const fullWeek: PlanContent = {
      ...workoutContent,
      workoutDays: [0, 1, 2, 3, 4, 5, 6].map((weekday, index) => ({
        ...LOWER_A,
        id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${index}`,
        order: index + 1,
        weekday,
        exercises: [],
      })),
    };
    renderBuilder({ initialContent: fullWeek });
    expect(screen.queryByRole("button", { name: "Copy day" })).toBeNull();
  });

  it("the last workout of a workout template can't be removed; in a full plan it can, with Undo", () => {
    renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Lower A" }));
    expect(screen.queryByRole("menuitem", { name: "Remove workout" })).toBeNull();
    cleanup();

    renderBuilder({ onTabChange: vi.fn() });
    menu("Lower A", "Remove workout");
    expect(screen.getByTestId("rest-day")).toBeTruthy();
    const toast = screen.getByText("Lower A removed").closest<HTMLElement>(".ui-toast")!;
    fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));
    expect(cell("Workout name").value).toBe("Lower A");
  });

  it("opens on the session named by initialDayId, and on the first day when it is unknown", () => {
    const second = {
      ...LOWER_A,
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      order: 2,
      name: "Upper B",
      weekday: 4,
    };
    const twoDays: PlanContent = { ...workoutContent, workoutDays: [LOWER_A, second] };
    renderBuilder({ initialContent: twoDays, initialDayId: second.id });
    expect(openCard().textContent).toContain("Upper B");
    expect(cell("Workout name").value).toBe("Upper B");
    cleanup();
    renderBuilder({
      initialContent: twoDays,
      initialDayId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    });
    expect(openCard().textContent).toContain("Lower A");
  });

  it("Full week shows every day; an exercise opens in the day editor with the cursor on it", async () => {
    renderBuilder();
    fireEvent.click(screen.getByRole("radio", { name: "Full week" }));
    expect(screen.queryByTestId("day-editor")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Back squat/ }));
    expect(screen.getByTestId("day-editor")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(cell("Sets for Back squat")));

    fireEvent.click(screen.getByRole("radio", { name: "Full week" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a workout, Fri" }));
    expect(openCard().textContent).toMatch(/^Fri/);
    expect(screen.getByTestId("session-empty")).toBeTruthy();
  });
});

describe("PlanBuilder cells", () => {
  const setsOf = (content: PlanContent) =>
    content.workoutDays[0]!.exercises[0]!.setTargets.map((set) => [
      set.reps,
      set.loadLabel,
      set.restSeconds,
    ]);
  const lastSaved = async (save: ReturnType<typeof renderBuilder>["save"]) => {
    await waitFor(() => expect(save).toHaveBeenCalled(), { timeout: 3000 });
    return save.mock.lastCall![1];
  };

  it("sets, reps, load and rest typed in the row reach every set of the saved plan", async () => {
    const { save } = renderBuilder();
    type("Sets for Back squat", "3");
    type("Reps for Back squat", "8");
    type("Load for Back squat", "62.5 kg");
    type("Rest for Back squat", "90");
    expect(cell("Rest for Back squat").value).toBe("90 s");
    expect(screen.getByText("1 training day · 3 sets per week")).toBeTruthy();
    expect(setsOf(await lastSaved(save))).toEqual([
      [8, "62.5 kg", 90],
      [8, "62.5 kg", 90],
      [8, "62.5 kg", 90],
    ]);
  });

  it("keeps what can't be used in the cell, says why, and Publish goes to it", () => {
    const onPublish = vi.fn();
    renderBuilder({ onPublish });
    type("Reps for Back squat", "0");
    const reps = cell("Reps for Back squat");
    expect(reps.value).toBe("0");
    expect(reps.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(reps.getAttribute("aria-describedby")!)?.textContent).toBe(
      "1 to 100",
    );
    fireEvent.click(screen.getByRole("button", { name: "Publish & schedule" }));
    expect(onPublish).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(reps);

    fireEvent.keyDown(reps, { key: "Escape" });
    expect(reps.value).toBe("6");
    expect(reps.getAttribute("aria-invalid")).toBeNull();
  });

  it("reps can be cleared: a set may have none", async () => {
    const { save } = renderBuilder();
    type("Reps for Back squat", "");
    expect(setsOf(await lastSaved(save))).toEqual([[null, "60 kg", 120]]);
  });

  it("a pause on the way to a new number of sets drops none of them", async () => {
    const three = LOWER_A.exercises[0]!.setTargets.flatMap((set) =>
      [12, 10, 8].map((reps, index) => ({
        ...set,
        id: `cccccccc-cccc-4ccc-8ccc-ccccccccccc${index}`,
        order: index + 1,
        reps,
      })),
    );
    const { save } = renderBuilder({
      initialContent: {
        ...workoutContent,
        workoutDays: [
          { ...LOWER_A, exercises: [{ ...LOWER_A.exercises[0]!, setTargets: three }] },
        ],
      },
    });
    const sets = cell("Sets for Back squat");
    fireEvent.change(sets, { target: { value: "1" } });
    await act(() => new Promise((done) => setTimeout(done, CELL_PAUSE_MS + 100)));
    expect(save).not.toHaveBeenCalled();
    type("Sets for Back squat", "10");
    const saved = setsOf(await lastSaved(save));
    expect(saved).toHaveLength(10);
    expect(saved.slice(0, 3).map(([reps]) => reps)).toEqual([12, 10, 8]);
  });

  it("the browser's Back keeps what was just typed in a cell", async () => {
    const { save } = renderBuilder();
    const reps = cell("Reps for Back squat");
    reps.focus();
    fireEvent.change(reps, { target: { value: "8" } });
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    cleanup();
    expect(setsOf(await lastSaved(save))).toEqual([[8, "60 kg", 120]]);
  });

  it("asks before the tab closes on an edit that is not saved, and not otherwise", async () => {
    /** True when the browser would ask. */
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const { save } = renderBuilder();
    expect(closing()).toBe(false);
    const reps = cell("Reps for Back squat");
    reps.focus();
    fireEvent.change(reps, { target: { value: "8" } });
    expect(closing()).toBe(true);
    expect(setsOf(await lastSaved(save))).toEqual([[8, "60 kg", 120]]);
    await waitFor(() => expect(closing()).toBe(false));
    save.mockRejectedValue(new Error("down"));
    type("Reps for Back squat", "9");
    await waitFor(
      () => expect(screen.getByTestId("autosave-status").textContent).toContain("Couldn't save"),
      { timeout: 4000 },
    );
    expect(closing()).toBe(true);
  });

  it("sets that differ are shown one by one and edited one by one, never flattened", async () => {
    const pyramid: PlanContent = {
      ...workoutContent,
      workoutDays: [
        {
          ...LOWER_A,
          exercises: [
            {
              ...LOWER_A.exercises[0]!,
              setTargets: [12, 10, 8].map((reps, index) => ({
                id: `cccccccc-cccc-4ccc-8ccc-ccccccccccc${index}`,
                order: index + 1,
                reps,
                loadLabel: "60 kg",
                rpe: null,
                restSeconds: 120,
              })),
            },
          ],
        },
      ],
    };
    const { save } = renderBuilder({ initialContent: pyramid });
    expect(screen.queryByRole("textbox", { name: "Reps for Back squat" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Reps for Back squat: 12, 10, 8. Edit each set" }),
    );
    expect([1, 2, 3].map((set) => cell(`Set ${set} reps`).value)).toEqual(["12", "10", "8"]);
    type("Set 2 reps", "9");
    // A column the sets agree on still edits them all, and leaves the reps alone.
    type("Load for Back squat", "65 kg");
    expect(setsOf(await lastSaved(save))).toEqual([
      [12, "65 kg", 120],
      [9, "65 kg", 120],
      [8, "65 kg", 120],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Make every set like set 1" }));
    expect(cell("Reps for Back squat").value).toBe("12");
  });

  it("Ctrl/Cmd+D duplicates the set the cursor is in", () => {
    renderBuilder();
    menu("Back squat", "Edit each set");
    fireEvent.keyDown(cell("Set 1 reps"), { key: "d", ctrlKey: true });
    expect(cell("Sets for Back squat").value).toBe("2");
    expect(cell("Set 2 reps").value).toBe("6");
  });

  it("up and down arrows walk a column", async () => {
    renderBuilder();
    fireEvent.click(await screen.findByRole("button", { name: /^Add Goblet squat/ }));
    cell("Reps for Back squat").focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(cell("Reps for Goblet squat"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(cell("Reps for Back squat"));
  });

  it("the row menu duplicates, reorders, moves and removes an exercise", () => {
    const upper = {
      ...LOWER_A,
      id: "33333333-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      order: 2,
      name: "Upper",
      weekday: 4,
      exercises: [],
    };
    renderBuilder({
      initialContent: { ...workoutContent, workoutDays: [LOWER_A, upper] },
    });
    menu("Back squat", "Duplicate");
    expect(screen.getAllByTestId("exercise-row")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Actions for Back squat" })[1]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(screen.getAllByTestId("exercise-row")).toHaveLength(1);

    menu("Back squat", "Move to another day");
    fireEvent.click(screen.getByRole("button", { name: "Thu · Upper" }));
    expect(screen.queryAllByTestId("exercise-row")).toHaveLength(0);
    fireEvent.click(cards()[3]!);
    expect(cell("Reps for Back squat").value).toBe("6");
  });

  it('"/" goes to the library search, and not to the app search behind it', () => {
    renderBuilder();
    const app = vi.fn();
    window.addEventListener("keydown", app);
    fireEvent.keyDown(screen.getByRole("button", { name: "Preview" }), { key: "/" });
    window.removeEventListener("keydown", app);
    expect(app).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search exercises" }),
    );
  });
});

describe("PlanBuilder nutrition", () => {
  const withKcal = (meal: typeof LUNCH, kcal: number) => ({
    ...meal,
    items: (meal.items ?? []).map((item) => ({
      ...item,
      calculated: { ...item.calculated, energyKcalScaled: kcal * 1_000_000 },
    })),
  });

  it("shows the meals, the open meal's foods, its swaps and the day's calories", () => {
    renderBuilder({}, "nutrition");
    expect(screen.getByRole("heading", { level: 2, name: "Daily nutrition" })).toBeTruthy();
    expect(cards("Meals").map((tab) => tab.querySelector(".pv-day-t")?.textContent)).toEqual([
      "Lunch",
    ]);
    const board = screen.getByTestId("meals-board");
    expect(within(board).getByTestId("food-row").textContent).toMatch(/Jowar roti/);
    expect(board.textContent).toMatch(/Swaps allowed Bajra roti, Moong dal/);
    expect(screen.getByTestId("macro-tiles").textContent).toMatch(/Calories/);
    expect(screen.getByTestId("library-drawer").textContent).toMatch(/Foods/);
  });

  it("meal settings hold the time, the days and the swaps", async () => {
    const { save } = renderBuilder({}, "nutrition");
    fireEvent.click(screen.getByRole("button", { name: "Meal settings" }));
    const time = screen.getByRole("combobox", { name: "Time" });
    fireEvent.click(time);
    const typed = screen.getByRole("combobox", { name: "Type a time, like 8:10" });
    fireEvent.change(typed, { target: { value: "2:15 pm" } });
    fireEvent.keyDown(typed, { key: "Enter" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Sun" }));
    const swaps = screen.getByRole("textbox", { name: "Swaps allowed" });
    expect((swaps as HTMLTextAreaElement).value).toBe("Bajra roti, Moong dal");
    fireEvent.change(swaps, { target: { value: "Bajra roti" } });
    fireEvent.blur(swaps);
    await waitFor(() => expect(save).toHaveBeenCalled(), { timeout: 3000 });
    const meal = save.mock.lastCall![1].mealPrescriptions[0]!;
    expect([meal.localTime, meal.applicableWeekdays, meal.instructions]).toEqual([
      "14:15",
      [1, 2, 3, 4, 5, 6],
      "Bajra roti",
    ]);
  });

  it("a new time moves the open meal in the list and keeps it open", () => {
    const dinner = {
      ...LUNCH,
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      name: "Dinner",
      localTime: "20:00",
    };
    renderBuilder(
      { initialContent: { ...workoutContent, mealPrescriptions: [LUNCH, dinner] } },
      "nutrition",
    );
    const list = () =>
      cards("Meals").map((tab) => [
        tab.querySelector(".pv-day-t")?.textContent,
        tab.getAttribute("aria-selected"),
      ]);
    expect(list()).toEqual([
      ["Lunch", "true"],
      ["Dinner", "false"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Meal settings" }));
    pickOption(screen.getByRole("combobox", { name: "Time" }), "21:00");
    expect(list()).toEqual([
      ["Dinner", "false"],
      ["Lunch", "true"],
    ]);
    // Its settings are still open, on the same meal.
    expect(screen.getByRole("combobox", { name: "Time" }).dataset.value).toBe("21:00");
  });

  it("Training and Rest days split the meals, and are offered only when they differ", () => {
    const banana = {
      ...LUNCH,
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      name: "Pre-workout banana",
      localTime: "07:00",
      applicableWeekdays: [2],
    };
    const poha = {
      ...LUNCH,
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      name: "Rest day poha",
      localTime: "10:00",
      applicableWeekdays: [0, 3],
    };
    const meals = [LUNCH, banana, poha];
    renderBuilder({ initialContent: { ...workoutContent, mealPrescriptions: meals } }, "nutrition");
    const row = screen.getByTestId("meal-day-tabs");
    const names = () =>
      cards("Meals").map((tab) => tab.querySelector(".pv-day-t")?.textContent ?? "");
    expect(within(row).getAllByRole("radio").map((option) => option.textContent)).toEqual([
      "Every day",
      "Training days",
      "Rest days",
    ]);
    expect(names()).toEqual(["Pre-workout banana", "Rest day poha", "Lunch"]);

    fireEvent.click(within(row).getByRole("radio", { name: "Training days" }));
    expect(names()).toEqual(["Pre-workout banana", "Lunch"]);
    fireEvent.click(within(row).getByRole("radio", { name: "Rest days" }));
    expect(names()).toEqual(["Rest day poha", "Lunch"]);
    cleanup();

    // No workouts, or the same meals every day: there is nothing to split.
    renderBuilder({ initialContent: { workoutDays: [], mealPrescriptions: meals } }, "nutrition");
    expect(screen.queryByTestId("meal-day-tabs")).toBeNull();
    cleanup();
    renderBuilder({}, "nutrition");
    expect(screen.queryByTestId("meal-day-tabs")).toBeNull();
  });

  it("Every day counts only the meals that apply every day, with a quiet note", () => {
    const lunch = withKcal(LUNCH, 220);
    const banana = {
      ...lunch,
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      name: "Pre-workout banana",
      localTime: "07:00",
      applicableWeekdays: [2],
    };
    renderBuilder(
      { initialContent: { ...workoutContent, mealPrescriptions: [lunch, banana] } },
      "nutrition",
    );
    const tiles = () => screen.getByTestId("macro-tiles").textContent ?? "";
    const row = screen.getByTestId("meal-day-tabs");

    // Both meals are listed, only Lunch (220 kcal) is counted.
    expect(cards("Meals")).toHaveLength(2);
    expect(tiles()).toMatch(/220\s*kcal/);
    expect(screen.getByTestId("tiles-every-day-note").textContent).toBe(
      "Counts the meals that apply every day.",
    );

    // Training days count what is scoped there (Lunch + banana), with no note.
    fireEvent.click(within(row).getByRole("radio", { name: "Training days" }));
    expect(tiles()).toMatch(/440\s*kcal/);
    expect(screen.queryByTestId("tiles-every-day-note")).toBeNull();
    cleanup();

    // Nothing excluded: no note.
    renderBuilder({ initialContent: workoutContent }, "nutrition");
    expect(screen.queryByTestId("tiles-every-day-note")).toBeNull();
  });

  it("Calories by meal gives each meal's own number and never a percentage", () => {
    const dinner = {
      ...withKcal(LUNCH, 440),
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      name: "Dinner",
      localTime: "20:00",
    };
    renderBuilder(
      {
        initialContent: {
          ...workoutContent,
          mealPrescriptions: [withKcal(LUNCH, 220), dinner],
        },
      },
      "nutrition",
    );
    expect(screen.getByTestId("day-total-bar").textContent).toBe("660 kcal a day");
    const card = screen.getByRole("region", { name: "Calories by meal" });
    expect(within(card).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Lunch220 kcal",
      "Dinner440 kcal",
    ]);
    expect(card.textContent).not.toContain("%");
  });

  it("copies a meal beside itself, removes it with Undo, and shows the full day", () => {
    renderBuilder({}, "nutrition");
    fireEvent.click(screen.getByRole("button", { name: "Copy meal" }));
    expect(cards("Meals")).toHaveLength(2);
    menu("Lunch", "Remove meal");
    expect(cards("Meals")).toHaveLength(1);
    expect(screen.getByText("Lunch removed")).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Full day" }));
    expect(screen.queryByTestId("meals-board")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Jowar roti/ }));
    expect(screen.getByTestId("meals-board")).toBeTruthy();
  });
});

describe("PlanBuilder preview", () => {
  it("opens the client's phone on the day being edited, and only on the half being edited", async () => {
    renderBuilder({ onTabChange: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const panel = within(screen.getByRole("dialog", { name: "Preview as Vikram" }));
    fireEvent.click(await panel.findByRole("button", { name: "Lower A, workout details" }));
    expect(panel.getByText("1 × 6 · 60 kg · Rest 120 s")).toBeTruthy();
    fireEvent.click(panel.getByRole("radio", { name: "Nutrition" }));
    expect(panel.getByText(/Jowar roti/)).toBeTruthy();
    cleanup();

    renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const half = within(screen.getByRole("dialog"));
    expect(await half.findByRole("button", { name: "Lower A, workout details" })).toBeTruthy();
    expect(half.queryByRole("radio", { name: "Nutrition" })).toBeNull();
  });

  it("previews what is on screen in a plan that is only read, on a phone too", async () => {
    setMode("small");
    renderBuilder({ onTabChange: vi.fn(), readOnly: true });
    fireEvent.click(screen.getByRole("radio", { name: "Nutrition" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const panel = within(screen.getByRole("dialog", { name: "Preview as Vikram" }));
    expect(await panel.findByRole("button", { name: "Lunch, planned" })).toBeTruthy();
  });
});
