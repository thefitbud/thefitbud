/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ExerciseLibraryItem, PlanContent, WorkoutExercise } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  getExerciseAlternatives: vi.fn(),
  getExerciseLibraryDetail: vi.fn(async () => ({ item: { thumbnailUrl: null } })),
}));
vi.mock("../../lib/api", () => ({ apiClient: api }));

import { ExerciseSwap } from "./ExerciseSwap";
import { SessionCard } from "./SessionCard";
import { swapExerciseFromLibrary } from "../plan-composition";

const SQUAT_ID = "11111111-1111-4111-8111-111111111111";
const LEG_PRESS_ID = "22222222-2222-4222-8222-222222222222";
const DAY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EXERCISE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const exercise: WorkoutExercise = {
  id: EXERCISE_ID,
  order: 2,
  name: "Back squat",
  instructions: "Brace and sit between the hips.",
  primaryMuscles: ["quads"],
  secondaryMuscles: [],
  equipment: ["barbell"],
  difficulty: null,
  sourceExerciseLibraryItemId: SQUAT_ID,
  setTargets: [1, 2, 3].map((order) => ({
    id: `cccccccc-cccc-4ccc-8ccc-ccccccccccc${order}`,
    order,
    reps: 8,
    loadLabel: "80 kg",
    rpe: null,
    restSeconds: 120,
  })),
};

const legPress = {
  id: LEG_PRESS_ID,
  ownership: "global",
  trainerUserId: null,
  name: "Leg press",
  instructions: "Press the sled away.",
  primaryMuscles: ["quads"],
  secondaryMuscles: ["glutes"],
  equipment: ["machine"],
  difficulty: "beginner",
  status: "active",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
} as ExerciseLibraryItem;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ExerciseSwap", () => {
  it("previews an option without changing anything, then applies it on Use in editor", async () => {
    api.getExerciseAlternatives.mockResolvedValue({ items: [legPress] });
    const onUse = vi.fn();
    const onCancel = vi.fn();
    render(<ExerciseSwap exercise={exercise} onUse={onUse} onCancel={onCancel} />);
    expect(api.getExerciseAlternatives).toHaveBeenCalledWith(SQUAT_ID);

    const option = await screen.findByRole("radio", { name: /Leg press/ });
    expect(screen.getByText("Machine")).toBeTruthy();
    const use = screen.getByRole("button", { name: "Use in editor" }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);

    fireEvent.click(option);
    expect(onUse).not.toHaveBeenCalled();
    const preview = screen.getByRole("status");
    expect(preview.textContent).toContain("Keeps 3 sets × 8 reps (24 reps in total)");
    expect(preview.textContent).toContain("Equipment: Barbell → Machine.");
    expect(preview.textContent).toContain("The weight is cleared. Set it for Leg press");

    fireEvent.click(screen.getByRole("button", { name: "Use in editor" }));
    expect(onUse).toHaveBeenCalledWith(legPress);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("keeps sets that differ as they are, and says so set by set", async () => {
    api.getExerciseAlternatives.mockResolvedValue({ items: [legPress] });
    const pyramid = {
      ...exercise,
      setTargets: exercise.setTargets.map((set, index) => ({ ...set, reps: [12, 10, 8][index]! })),
    };
    render(<ExerciseSwap exercise={pyramid} onUse={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Leg press/ }));
    expect(screen.getByRole("status").textContent).toContain(
      "Keeps 3 sets × 12, 10, 8 reps (30 reps in total)",
    );
  });

  it("Cancel leaves the exercise alone", async () => {
    api.getExerciseAlternatives.mockResolvedValue({ items: [legPress] });
    const onUse = vi.fn();
    const onCancel = vi.fn();
    render(<ExerciseSwap exercise={exercise} onUse={onUse} onCancel={onCancel} />);
    fireEvent.click(await screen.findByRole("radio", { name: /Leg press/ }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
  });

  it("says so when nothing shares the movement, and for a custom exercise makes no request", async () => {
    api.getExerciseAlternatives.mockResolvedValue({ items: [] });
    const { unmount } = render(
      <ExerciseSwap exercise={exercise} onUse={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await screen.findByText("No other exercises share this movement.")).toBeTruthy();
    unmount();

    api.getExerciseAlternatives.mockClear();
    const custom = { ...exercise, sourceExerciseLibraryItemId: undefined };
    render(<ExerciseSwap exercise={custom} onUse={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText(/not from the library/)).toBeTruthy();
    expect(api.getExerciseAlternatives).not.toHaveBeenCalled();
  });

  it("shows a safe message and retries when the options fail to load", async () => {
    api.getExerciseAlternatives.mockRejectedValueOnce(new Error("HTTP 500 secret"));
    api.getExerciseAlternatives.mockResolvedValueOnce({ items: [legPress] });
    render(<ExerciseSwap exercise={exercise} onUse={vi.fn()} onCancel={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("secret");
    expect(alert.textContent).not.toContain("500");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: /Leg press/ })).toBeTruthy());
  });
});

describe("swapExerciseFromLibrary", () => {
  const content = {
    workoutDays: [
      { id: DAY_ID, order: 1, name: "Lower A", weekday: 2, required: true, exercises: [exercise] },
    ],
    mealPrescriptions: [],
  } as unknown as PlanContent;

  it("keeps place, sets, reps and rest, clears the load and takes the new exercise's identity", () => {
    const next = swapExerciseFromLibrary(content, DAY_ID, EXERCISE_ID, legPress);
    const swapped = next.workoutDays[0]!.exercises[0]!;
    expect(swapped.id).toBe(EXERCISE_ID);
    expect(swapped.order).toBe(2);
    expect(swapped.name).toBe("Leg press");
    expect(swapped.equipment).toEqual(["machine"]);
    expect(swapped.sourceExerciseLibraryItemId).toBe(LEG_PRESS_ID);
    expect(swapped.setTargets.map((t) => [t.id, t.reps, t.restSeconds, t.loadLabel])).toEqual(
      exercise.setTargets.map((t) => [t.id, 8, 120, null]),
    );
    // The original content is untouched.
    expect(content.workoutDays[0]!.exercises[0]!.name).toBe("Back squat");
    expect(content.workoutDays[0]!.exercises[0]!.setTargets[0]!.loadLabel).toBe("80 kg");
  });
});

describe("Swapping from a workout row", () => {
  it("opens from the actions menu and applies the swap to the draft only on Use in editor", async () => {
    api.getExerciseAlternatives.mockResolvedValue({ items: [legPress] });
    const day = {
      id: DAY_ID,
      order: 1,
      name: "Lower A",
      weekday: 2,
      required: true,
      exercises: [exercise],
    };
    const onChange = vi.fn();
    render(
      <SessionCard
        day={day as never}
        days={[day] as never}
        change={onChange}
        onRemove={null}
        onCopy={null}
        onMoved={vi.fn()}
        onActive={vi.fn()}
        onAddExercise={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions for Back squat" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Swap exercise" }));
    fireEvent.click(await screen.findByRole("radio", { name: /Leg press/ }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Use in editor" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const content = {
      workoutDays: [day],
      mealPrescriptions: [],
    } as unknown as PlanContent;
    const updated = onChange.mock.calls[0]![0](content) as PlanContent;
    expect(updated.workoutDays[0]!.exercises[0]!.name).toBe("Leg press");
    expect(screen.queryByRole("radio", { name: /Leg press/ })).toBeNull();
  });
});
