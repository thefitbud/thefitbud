/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { watchListEnds } from "../../test/listEnd";
import { createRef } from "react";
import type { ExerciseLibraryItem, FoodLibraryItem, WorkoutDay } from "@fitbud/contracts";
import { apiClient } from "../../lib/api";
import { BuilderExerciseLibrary, BuilderFoodLibrary } from "./BuilderLibraryList";

const exercise: ExerciseLibraryItem = {
  id: "11111111-1111-4111-8111-111111111111",
  ownership: "global",
  trainerUserId: null,
  name: "Goblet squat",
  instructions: null,
  primaryMuscles: ["legs"],
  secondaryMuscles: [],
  equipment: ["dumbbell"],
  difficulty: "beginner",
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const food: FoodLibraryItem = {
  id: "22222222-2222-4222-8222-222222222222",
  ownership: "global",
  trainerUserId: null,
  name: "Jowar roti",
  cuisineRegion: "indian",
  classification: "prepared_food",
  basis: "per_100_g",
  energyKcalScaled: 220_000_000,
  proteinScaled: 8_000_000,
  carbsScaled: 40_000_000,
  fatScaled: 4_000_000,
  servings: [
    {
      id: "33333333-3333-4333-8333-333333333333",
      label: "1 roti",
      unit: "roti",
      conversionScaled: 50_000_000,
    },
  ],
  notes: null,
  description: null,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const day: WorkoutDay = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  order: 1,
  name: "Lower A",
  weekday: 2,
  required: true,
  exercises: [],
};

vi.mock("../../lib/api", () => ({
  apiClient: {
    listExerciseLibrary: vi.fn(async () => ({ items: [exercise], nextCursor: null })),
    listFoodLibrary: vi.fn(async () => ({ items: [food], nextCursor: null })),
  },
}));

afterEach(() => {
  cleanup();
});

describe("BuilderExerciseLibrary", () => {
  it("renders compact Name + Muscle · equipment cards without Add chrome", async () => {
    const onAdd = vi.fn();
    render(
      <BuilderExerciseLibrary day={day} onAdd={onAdd} searchRef={createRef()} />,
    );
    await waitFor(() => {
      expect(screen.getByText("Goblet squat")).toBeTruthy();
    });
    expect(screen.getByText("Legs · Dumbbell")).toBeTruthy();
    expect(screen.queryByText(/Add to session/i)).toBeNull();
    expect(screen.queryByText(/Global/i)).toBeNull();
    expect(screen.queryByText(/Beginner/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add Goblet squat/i }));
    expect(onAdd).toHaveBeenCalledWith(exercise);
  });
});

describe("BuilderExerciseLibrary muscle chips", () => {
  it("filters the library by muscle group through the API and back to All", async () => {
    const list = vi.mocked(apiClient.listExerciseLibrary);
    list.mockClear();
    render(<BuilderExerciseLibrary day={day} onAdd={vi.fn()} searchRef={createRef()} />);
    await waitFor(() => expect(screen.getByText("Goblet squat")).toBeTruthy());
    const group = screen.getByRole("group", { name: "Muscle group" });
    const all = screen.getByRole("button", { name: "All" });
    expect(all.getAttribute("aria-pressed")).toBe("true");
    expect(group.textContent).toMatch(/Chest/);
    expect(group.textContent).toMatch(/Upper back/);
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ muscleGroup: undefined }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Quads" }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ muscleGroup: "quads" })),
    );
    expect(screen.getByRole("button", { name: "Quads" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(all.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(all);
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ muscleGroup: undefined })),
    );
  });
});

describe("BuilderFoodLibrary", () => {
  it("renders compact Name + portion · kcal cards without Add to meal", async () => {
    const onAdd = vi.fn();
    render(
      <BuilderFoodLibrary
        meal={{
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          order: 1,
          name: "Lunch",
          mealType: "lunch",
          applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
          localTime: "13:30",
          scheduleHint: null,
          instructions: null,
          photoRequired: false,
          required: true,
          items: [],
        }}
        onAdd={onAdd}
        searchRef={createRef()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Jowar roti")).toBeTruthy();
    });
    expect(screen.getByText("1 roti · 110 kcal")).toBeTruthy();
    expect(screen.queryByText(/Add to meal/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add Jowar roti/i }));
    expect(onAdd).toHaveBeenCalledWith(food, food.servings[0]!.id);
  });
});

describe("BuilderExerciseLibrary order", () => {
  it("asks for own and used exercises first while browsing, not while searching", async () => {
    const list = vi.mocked(apiClient.listExerciseLibrary);
    list.mockClear();
    render(
      <BuilderExerciseLibrary
        day={day}
        onAdd={vi.fn()}
        searchRef={createRef()}
        usedIds={[exercise.id]}
      />,
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: "suggested", used: [exercise.id] }),
      ),
    );
    fireEvent.change(screen.getByRole("searchbox", { name: "Search exercises" }), {
      target: { value: "squat" },
    });
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "squat" })),
    );
    expect(list.mock.calls.at(-1)![0]).not.toHaveProperty("sort");
  });
});

describe("BuilderLibraryList pages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["exercises", "listExerciseLibrary", exercise] as const,
    ["foods", "listFoodLibrary", food] as const,
  ])("loads more %s as the end comes into view, once, and retries", async (noun, method, first) => {
    const ends = watchListEnds();
    const list = vi.mocked(apiClient[method]) as unknown as ReturnType<typeof vi.fn>;
    const second = { ...first, id: "44444444-4444-4444-8444-444444444444", name: "Second row" };
    list.mockClear();
    list.mockResolvedValueOnce({ items: [first], nextCursor: "c1" });
    let fail!: (err: Error) => void;
    list.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    list.mockResolvedValueOnce({ items: [first, second], nextCursor: null });
    render(
      noun === "exercises" ? (
        <BuilderExerciseLibrary day={day} onAdd={vi.fn()} searchRef={createRef()} />
      ) : (
        <BuilderFoodLibrary meal={null} onAdd={vi.fn()} searchRef={createRef()} />
      ),
    );
    await screen.findByText(first.name);
    await waitFor(() => expect(ends.watching).toBe(1));
    ends.reach(3);
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: "c1" }));
    await act(async () => fail(new Error("boom")));
    ends.reach();
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByText(first.name)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Second row");
    expect(screen.getAllByText(first.name)).toHaveLength(1);
  });
});
