/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { planContentSchema, type PlanContent } from "@fitbud/contracts";

vi.mock("../ui/LibraryThumb", () => ({ LibraryThumb: () => null }));

import { PlanReadView } from "./PlanReadView";
import { exerciseLine, nutritionFacts, trainingFacts, weekdaysText } from "./planView";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const set = (n: number, reps: number, loadLabel: string | null) => ({
  id: id(100 + n),
  order: n,
  reps,
  loadLabel,
  rpe: null,
  restSeconds: 60,
});

function plan(): PlanContent {
  return planContentSchema.parse({
    workoutDays: [
      {
        id: id(1),
        order: 1,
        name: "Lower body A",
        weekday: 1,
        exercises: [
          {
            id: id(11),
            order: 1,
            name: "Goblet squat",
            instructions: "Knees out",
            primaryMuscles: ["quads"],
            setTargets: [set(1, 12, "12 kg"), set(2, 10, "14 kg"), set(3, 8, "16 kg")],
          },
        ],
      },
      { id: id(2), order: 2, name: "Mobility", weekday: null, exercises: [] },
    ],
    mealPrescriptions: [
      {
        id: id(3),
        order: 1,
        name: "Breakfast",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        localTime: "08:00",
        scheduleHint: null,
        instructions: null,
        photoRequired: false,
        items: [
          { name: "Poha", portionLabel: "1 bowl", calories: 300, proteinGrams: 7, carbsGrams: 50, fatGrams: 8 },
        ],
      },
      {
        id: id(4),
        order: 2,
        name: "Lunch",
        applicableWeekdays: [1, 2, 3, 4, 5],
        localTime: "13:00",
        scheduleHint: null,
        instructions: null,
        photoRequired: false,
        items: [
          { name: "Rajma chawal", portionLabel: "1 plate", calories: 460, proteinGrams: 16, carbsGrams: 80, fatGrams: 7 },
        ],
      },
    ],
  });
}

afterEach(cleanup);

describe("plan view (D-WEB-23)", () => {
  it("writes targets that differ per set in full", () => {
    const exercise = plan().workoutDays[0]!.exercises[0]!;
    expect(exerciseLine(exercise)).toBe("3 × 12, 10, 8 · 12 kg, 14 kg, 16 kg · 1 min rest");
    const same = { ...exercise, setTargets: [set(1, 10, null), set(2, 10, null)] };
    expect(exerciseLine(same as typeof exercise)).toBe("2 × 10 · 1 min rest");
  });

  it("sums the week for the header", () => {
    expect(trainingFacts(plan())).toEqual(["2 training days", "3 sets per week"]);
    expect(nutritionFacts(plan())).toEqual(["1–2 meals a day", "300–760 kcal per day"]);
  });

  it("names the weekdays a meal covers", () => {
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(weekdaysText([1, 2, 3, 4, 5])).toBe("Mon to Fri");
    expect(weekdaysText([0, 6])).toBe("Sat, Sun");
    expect(weekdaysText([1, 3])).toBe("Mon, Wed");
    expect(weekdaysText([])).toBe("Not on a day yet");
  });

  it("opens on the first training day, moves with the arrow keys, and shows work with no day", () => {
    render(<PlanReadView content={plan()} />);
    const tabs = within(screen.getByRole("tablist", { name: "Day of the week" }));
    expect(tabs.getByRole("tab", { selected: true }).textContent).toContain("Lower body A");
    expect(screen.getByRole("rowheader", { name: /Goblet squat/ })).toBeTruthy();
    fireEvent.keyDown(tabs.getByRole("tab", { selected: true }), { key: "ArrowRight" });
    expect(screen.getByText("Tuesday is a rest day.")).toBeTruthy();
    fireEvent.click(tabs.getByRole("tab", { name: /No day yet/ }));
    expect(screen.getByRole("heading", { name: "Mobility" })).toBeTruthy();
  });

  it("shows the whole week, and the meals of the chosen day", () => {
    render(<PlanReadView content={plan()} initialWeekday={6} />);
    fireEvent.click(screen.getByRole("radio", { name: "Full week" }));
    expect(screen.getByRole("group", { name: "Full week" }).querySelectorAll("section")).toHaveLength(7);
    fireEvent.click(screen.getByRole("radio", { name: "Nutrition" }));
    expect(screen.getByRole("region", { name: "Breakfast, 8:00 am" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Details" }));
    expect(screen.getByRole("region", { name: "Breakfast" })).toBeTruthy();
    // Saturday has no lunch in this plan.
    expect(screen.queryByRole("region", { name: "Lunch" })).toBeNull();
  });

  it("names the half on show for a screen reader when the plan has both", () => {
    render(<PlanReadView content={plan()} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Weekly schedule");
    fireEvent.click(screen.getByRole("radio", { name: "Nutrition" }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Meals by day");
  });
});
