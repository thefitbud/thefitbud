/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { watchListEnds } from "../../test/listEnd";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { NUTRIENT_SCALE, type FoodLibraryItem } from "@fitbud/contracts";
import type { ExerciseLibraryItem } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  listExerciseLibrary: vi.fn(),
  listFoodLibrary: vi.fn(),
  createExerciseLibraryItem: vi.fn(),
  createFoodLibraryItem: vi.fn(),
  updateExerciseLibraryItem: vi.fn(),
  updateFoodLibraryItem: vi.fn(),
  deleteExerciseLibraryItem: vi.fn(),
  deleteFoodLibraryItem: vi.fn(),
}));

vi.mock("../../lib/api", () => ({ apiClient: api }));
vi.mock("../../hooks/useOnline", () => ({ useOnline: () => true }));

import { LibrariesPanel } from "./LibrariesPanel";

const now = "2026-11-17T10:00:00.000Z";

function food(overrides: Partial<FoodLibraryItem> = {}): FoodLibraryItem {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    ownership: "global",
    trainerUserId: null,
    name: "Paneer bhurji",
    cuisineRegion: "indian",
    classification: "prepared_food",
    basis: "per_100_g",
    energyKcalScaled: 265 * NUTRIENT_SCALE,
    proteinScaled: 18 * NUTRIENT_SCALE,
    carbsScaled: 6 * NUTRIENT_SCALE,
    fatScaled: 19 * NUTRIENT_SCALE,
    servings: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        label: "100 g",
        unit: "g",
        conversionScaled: 100 * NUTRIENT_SCALE,
      },
    ],
    notes: null,
    description: null,
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function exercise(
  overrides: Partial<ExerciseLibraryItem> = {},
): ExerciseLibraryItem {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    ownership: "global",
    trainerUserId: null,
    name: "Back squat",
    instructions: null,
    primaryMuscles: ["quads"],
    secondaryMuscles: ["glutes"],
    equipment: ["barbell"],
    difficulty: "intermediate",
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function renderLibraries(segment: "foods" | "exercises" = "foods") {
  return render(
    <MemoryRouter initialEntries={[`/templates/libraries/${segment}`]}>
      <Routes>
        <Route
          path="/templates/libraries/:segment"
          element={<LibrariesPanel />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  api.listFoodLibrary.mockResolvedValue({
    items: [food()],
    nextCursor: null,
  });
  api.listExerciseLibrary.mockResolvedValue({
    items: [exercise()],
    nextCursor: null,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("LibrariesPanel", () => {
  it("shows foods as Food + Serving · kcal with Source filter", async () => {
    renderLibraries("foods");
    expect(await screen.findByTestId("screen-TW-26")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Library" })).toBeTruthy();
    expect(
      screen.getByText("Foods and exercises you can add to any plan"),
    ).toBeTruthy();
    // The list loads after the screen frame, so wait for the table itself.
    expect(
      await screen.findByRole("columnheader", { name: "Food" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: "Serving · kcal" }),
    ).toBeTruthy();
    expect(screen.getByText("Paneer bhurji")).toBeTruthy();
    expect(screen.getByText("Prepared")).toBeTruthy();
    expect(screen.getByText(/100 g · 265 kcal/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Source/ })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Basis" })).toBeNull();
  });

  it("shows serving-scaled kcal in the list and drawer for non-100g servings", async () => {
    api.listFoodLibrary.mockResolvedValue({
      items: [
        food({
          servings: [
            {
              id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
              label: "1 katori",
              unit: "g",
              conversionScaled: 150 * NUTRIENT_SCALE,
            },
          ],
        }),
      ],
      nextCursor: null,
    });
    renderLibraries("foods");
    expect(await screen.findByText(/1 katori · 398 kcal/)).toBeTruthy();
    fireEvent.click(screen.getByText("Paneer bhurji"));
    const dialog = await screen.findByRole("dialog", { name: "Paneer bhurji" });
    expect(within(dialog).getByText("1 katori")).toBeTruthy();
    expect(within(dialog).getByText("398 kcal")).toBeTruthy();
    // 18 / 6 / 19 g per 100g → 27 / 9 / 29 g for 150 g
    expect(within(dialog).getByText("27 g")).toBeTruthy();
    expect(within(dialog).getByText("9 g")).toBeTruthy();
    expect(within(dialog).getByText("29 g")).toBeTruthy();
  });

  it("opens the food detail drawer on row click", async () => {
    renderLibraries("foods");
    await screen.findByText("Paneer bhurji");
    fireEvent.click(screen.getByText("Paneer bhurji"));
    const dialog = await screen.findByRole("dialog", { name: "Paneer bhurji" });
    expect(within(dialog).getByText("FitBud")).toBeTruthy();
    expect(within(dialog).getByText("265 kcal")).toBeTruthy();
    expect(within(dialog).getByText(/can't be edited/i)).toBeTruthy();
    expect(
      within(dialog).getByRole("button", { name: /Make my copy/ }),
    ).toBeTruthy();
  });

  it("shows exercises with Equipment / Source columns", async () => {
    renderLibraries("exercises");
    expect(await screen.findByRole("columnheader", { name: "Exercise" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Equipment" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Source" })).toBeTruthy();
    expect(screen.getByText("Back squat")).toBeTruthy();
    expect(screen.getByText("Quads")).toBeTruthy();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Barbell")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Muscle/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Equipment/ })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Primary muscles" })).toBeNull();
  });

  it("filters exercises by Muscle through the API", async () => {
    renderLibraries("exercises");
    await screen.findByText("Back squat");
    fireEvent.click(screen.getByRole("button", { name: /Muscle/ }));
    fireEvent.click(screen.getByRole("option", { name: "Quads" }));
    await waitFor(() =>
      expect(api.listExerciseLibrary).toHaveBeenCalledWith(
        expect.objectContaining({ muscleGroup: "quads" }),
      ),
    );
  });

  it("adds an exercise: says so, and puts it on top of the list, marked", async () => {
    const added = exercise({
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      name: "Zercher carry",
      ownership: "trainer",
      trainerUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    });
    api.createExerciseLibraryItem.mockResolvedValue(added);
    renderLibraries("exercises");
    await screen.findByText("Back squat");
    fireEvent.click(screen.getByRole("button", { name: "New exercise" }));
    const dialog = screen.getByRole("dialog", { name: "New exercise" });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Zercher carry" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add exercise" }));
    expect((await screen.findByText("Added Zercher carry")).closest("[role=status]")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    const [, first, second] = screen.getAllByRole("row");
    expect(first!.textContent).toContain("Zercher carry");
    expect(first!.className).toBe("is-new");
    expect(second!.textContent).toContain("Back squat");
  });

  it("starts a new exercise from a search with no result", async () => {
    api.listExerciseLibrary.mockResolvedValue({ items: [], nextCursor: null });
    renderLibraries("exercises");
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "Zercher carry" } });
    fireEvent.click(await screen.findByRole("button", { name: "Create exercise" }));
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Zercher carry");
  });

  it("archives a trainer's own food after asking", async () => {
    api.listFoodLibrary.mockResolvedValue({
      items: [food({ ownership: "trainer", trainerUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" })],
      nextCursor: null,
    });
    api.deleteFoodLibraryItem.mockResolvedValue(undefined);
    renderLibraries("foods");
    fireEvent.click(await screen.findByText("Paneer bhurji"));
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    const ask = screen.getByRole("dialog", { name: "Archive Paneer bhurji?" });
    expect(api.deleteFoodLibraryItem).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole("button", { name: "Archive" }));
    expect(await screen.findByText("Archived Paneer bhurji")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("filters by Source: Mine", async () => {
    api.listFoodLibrary.mockResolvedValue({
      items: [
        food(),
        food({
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          name: "Rahul's protein oats",
          ownership: "trainer",
          trainerUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        }),
      ],
      nextCursor: null,
    });
    renderLibraries("foods");
    await screen.findByText("Paneer bhurji");
    fireEvent.click(screen.getByRole("button", { name: /Source/ }));
    fireEvent.click(screen.getByRole("option", { name: "You" }));
    await waitFor(() => {
      expect(screen.getByText("Rahul's protein oats")).toBeTruthy();
      expect(screen.queryByText("Paneer bhurji")).toBeNull();
    });
  });
});

describe("LibrariesPanel pages", () => {
  afterEach(() => vi.unstubAllGlobals());

  const SECOND = "99999999-9999-4999-8999-999999999999";

  it.each([
    ["exercises", "listExerciseLibrary", "Back squat", () => exercise()] as const,
    ["foods", "listFoodLibrary", "Paneer bhurji", () => food()] as const,
  ])("loads more %s as the end comes into view, once, and retries", async (segment, method, name, make) => {
    const ends = watchListEnds();
    const list = api[method];
    let fail!: (err: Error) => void;
    list.mockReset();
    list.mockResolvedValueOnce({ items: [make()], nextCursor: "c1" });
    list.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    list.mockResolvedValueOnce({
      items: [make(), { ...make(), id: SECOND, name: "Second row" }],
      nextCursor: null,
    });
    renderLibraries(segment);
    await screen.findByText(name);
    await waitFor(() => expect(ends.watching).toBe(1));
    ends.reach(3);
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: "c1" }));
    await act(async () => fail(new Error("boom")));
    ends.reach();
    expect(list).toHaveBeenCalledTimes(2);
    // The rows already read stay, and only the next page is asked for again.
    expect(screen.getByText(name)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Second row");
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: "c1" }));
    expect(screen.getAllByText(name)).toHaveLength(1);
  });

  it("starts from the top when the search changes, dropping a page still on its way", async () => {
    const ends = watchListEnds();
    let arrive!: (page: unknown) => void;
    api.listExerciseLibrary.mockReset();
    api.listExerciseLibrary.mockResolvedValueOnce({ items: [exercise()], nextCursor: "c1" });
    api.listExerciseLibrary.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
    api.listExerciseLibrary.mockResolvedValue({
      items: [exercise({ id: SECOND, name: "Zercher carry" })],
      nextCursor: "c2",
    });
    renderLibraries("exercises");
    await screen.findByText("Back squat");
    ends.reach();
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "carry" } });
    await screen.findByText("Zercher carry");
    await act(async () => arrive({ items: [exercise({ name: "Old filter row" })], nextCursor: null }));
    expect(screen.queryByText("Old filter row")).toBeNull();
    expect(screen.queryByText("Back squat")).toBeNull();
    ends.reach();
    expect(api.listExerciseLibrary).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: "c2", q: "carry" }),
    );
  });

  it("stops when the server hands the same cursor back, instead of asking for ever", async () => {
    const ends = watchListEnds();
    api.listFoodLibrary.mockReset();
    api.listFoodLibrary.mockResolvedValue({ items: [food()], nextCursor: "c1" });
    renderLibraries("foods");
    await screen.findByText("Paneer bhurji");
    await waitFor(() => expect(ends.watching).toBe(1));
    ends.reach();
    await waitFor(() => expect(ends.watching).toBe(0));
    expect(api.listFoodLibrary).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("Paneer bhurji")).toHaveLength(1);
  });
});
