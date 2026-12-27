import { describe, expect, it } from "vitest";
import { coachingPrefillFromIntake } from "./intakePrefill";

describe("coachingPrefillFromIntake", () => {
  it("maps the long goals answer to the goal description and supporting answers to notes", () => {
    expect(
      coachingPrefillFromIntake({
        goals: " Lose fat ",
        schedule: "Evenings",
        preferences: "Vegetarian",
        relevant_history: "",
      }),
    ).toEqual({
      goalDescription: "Lose fat",
      notes: "Schedule:\nEvenings\n\nPreferences:\nVegetarian",
    });
  });

  it("returns empty strings when intake has no useful answers", () => {
    expect(coachingPrefillFromIntake({})).toEqual({
      goalDescription: "",
      notes: "",
    });
  });
});
