import { describe, expect, it } from "vitest";
import type { CheckinFieldDefinition } from "@fitbud/contracts";
import { checkinSteps, daysTheAppMisses, fitAnswer, intakeSteps, measureProblem, type MeasurementField } from "./formRules";

const field = (id: string, type: string, more: object = {}) =>
  ({ id, type, label: id, required: false, ...more }) as unknown as CheckinFieldDefinition;

/** Each step as the client meets it: its name, then every heading with the questions under it. */
const shown = (fields: CheckinFieldDefinition[]) =>
  checkinSteps(fields).map((step) => [
    step.label,
    ...step.sections.map(({ title, fields: asked }) => `${title}: ${asked.map(({ id }) => id).join(", ")}`),
  ]);

describe("the client app's check-in steps", () => {
  it("sorts a mixed form by kind, whatever order the trainer wrote it in", () => {
    expect(
      shown([
        field("win", "short_text"),
        field("energy", "scale_1_5"),
        field("front", "photo_intent"),
        field("steps", "number"),
        field("weight", "measurement", { measurementType: "body_weight_kg" }),
        field("pain", "yes_no"),
        field("wellbeing", "short_text"),
        field("waist", "measurement", { measurementType: "waist_cm" }),
        field("cycle", "single_choice", { options: [] }),
      ]),
    ).toEqual([
      ["Body and photos", "Photos: front", "Measurements: weight, waist"],
      ["How was your week", "How was your week: energy, pain, wellbeing, cycle"],
      ["Reflection", "Reflection: win, steps"],
    ]);
  });

  it("skips a step with nothing in it", () => {
    expect(shown([field("notes", "long_text")])).toEqual([["Reflection", "Reflection: notes"]]);
    expect(shown([])).toEqual([["Body and photos"]]);
  });
});

describe("the client app's intake steps", () => {
  it.each([
    [1, [1]],
    [3, [3]],
    [5, [3, 2]],
    [8, [3, 3, 2]],
    [16, [4, 3, 3, 3, 3]],
    [25, [5, 5, 5, 5, 5]],
  ])("splits %i questions evenly over at most five steps", (count, sizes) => {
    const steps = intakeSteps(Array.from({ length: count }, (_, i) => i));
    expect(steps.map((step) => step.length)).toEqual(sizes);
    expect(steps.flat()).toEqual(Array.from({ length: count }, (_, i) => i));
  });
});

describe("training days", () => {
  it("names the choices the app has no pill for", () => {
    expect(daysTheAppMisses(["Mon", "Sun ", ""])).toEqual([]);
    expect(daysTheAppMisses(["Monday", "Tue", "Weekends"])).toEqual(["Monday", "Weekends"]);
  });
});

describe("answers on the phone", () => {
  it("keeps an answer only while it still suits the question", () => {
    const choice = (...ids: string[]) =>
      field("q", "single_choice", { options: ids.map((id) => ({ id, label: id })) });
    expect(fitAnswer(choice("a", "b"), "b")).toBe("b");
    expect(fitAnswer(choice("a"), "b")).toBeUndefined();
    expect(fitAnswer(field("q", "scale_1_5"), "b")).toBeUndefined();
    expect(fitAnswer(field("q", "short_text"), "Slept well")).toBe("Slept well");
  });

  it("refuses a measurement the app refuses", () => {
    const waist = field("waist", "measurement", { measurementType: "waist_cm", unit: "cm" }) as MeasurementField;
    expect(measureProblem(waist, undefined)).toBeNull();
    expect(measureProblem(waist, "82.5")).toBeNull();
    expect(measureProblem(waist, "999")).toBe("Enter a valid value in cm");
  });
});
