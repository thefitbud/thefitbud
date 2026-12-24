import { describe, expect, it } from "vitest";
import type { PlanContent } from "@fitbud/contracts";
import { replacementText, templateReplacementText } from "./replacement";

const plan = (workouts: number, meals: number) =>
  ({
    workoutDays: Array.from({ length: workouts }, () => ({ weekday: 1 })),
    mealPrescriptions: Array.from({ length: meals }, () => ({
      applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
    })),
  }) as unknown as PlanContent;

const shape = (templateType: "workout" | "nutrition" | "combined") => ({
  templateType,
  structureSummary: {
    workoutDays: templateType === "nutrition" ? 0 : 3,
    exercises: templateType === "nutrition" ? 0 : 9,
    meals: templateType === "workout" ? 0 : 4,
  },
});

describe("what using a template replaces", () => {
  it("names the replaced half with counts and says the other stays", () => {
    expect(templateReplacementText(plan(4, 4), shape("workout"))).toBe(
      "Replaces 4 workouts. Meals stay as they are (4 a day).",
    );
    expect(templateReplacementText(plan(4, 5), shape("nutrition"))).toBe(
      "Replaces 5 meals a day. Workouts stay as they are (4).",
    );
    expect(templateReplacementText(plan(4, 5), shape("combined"))).toBe(
      "Replaces 4 workouts and 5 meals a day.",
    );
    expect(templateReplacementText(plan(0, 1), shape("workout"))).toBe(
      "Adds workouts. Meals stay as they are (1 a day).",
    );
  });

  it("says when a half is removed by the new version", () => {
    expect(
      replacementText(plan(1, 2), { workouts: true, meals: false }, { workouts: false, meals: true }),
    ).toBe("Removes 1 workout. Meals stay as they are (2 a day).");
  });
});
