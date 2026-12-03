import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "../../test/render";
import { TodaySummaryCard } from "./TodaySummaryCard";

const base = {
  rings: [],
  workoutDone: 0,
  workoutTotal: 1,
  mealsDone: 1,
  mealsTotal: 4,
  steps: { status: "unavailable" } as const,
};

describe("TodaySummaryCard chips (D-MFX1-3)", () => {
  it("Workout and Meals chips call their callbacks", () => {
    const onOpenWorkout = vi.fn();
    const onOpenMeals = vi.fn();
    render(
      <TodaySummaryCard
        {...base}
        onOpenWorkout={onOpenWorkout}
        onOpenMeals={onOpenMeals}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Workout 0 of 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Meals 1 of 4" }));
    expect(onOpenWorkout).toHaveBeenCalledTimes(1);
    expect(onOpenMeals).toHaveBeenCalledTimes(1);
  });

  it("a rest day Workout chip still opens Workout", () => {
    const onOpenWorkout = vi.fn();
    render(
      <TodaySummaryCard {...base} workoutTotal={0} onOpenWorkout={onOpenWorkout} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Workout: rest day" }));
    expect(onOpenWorkout).toHaveBeenCalledTimes(1);
  });

  it("an unavailable Workout chip is not a button", () => {
    render(
      <TodaySummaryCard {...base} workoutUnknown onOpenWorkout={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Workout unavailable" })).toBeNull();
    expect(screen.getByLabelText("Workout unavailable")).toBeTruthy();
  });
});
