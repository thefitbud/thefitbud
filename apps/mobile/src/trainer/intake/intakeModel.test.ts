import { describe, expect, it } from "vitest";
import { onboardingFieldDefinitionSchema } from "@fitbud/contracts";
import { readIntake } from "./intakeModel";

const field = (value: Record<string, unknown>) =>
  onboardingFieldDefinitionSchema.parse({ required: false, ...value });

const fields = [
  field({ id: "goals", type: "textarea", label: "Goals", section: "About you" }),
  field({
    id: "conditions",
    type: "multiple_choice",
    label: "Any medical conditions?",
    section: "Health",
    highlight: true,
    options: [
      { id: "thyroid", label: "Thyroid" },
      { id: "bp", label: "High BP" },
    ],
  }),
  field({ id: "medicines", type: "short_text", label: "Medicines", section: "Health", highlight: true }),
  field({ id: "injuries", type: "long_text", label: "Injuries or pain", section: "Health" }),
  field({ id: "sleep", type: "number", label: "Average sleep", unit: "hours", section: "Lifestyle" }),
];

describe("readIntake", () => {
  it("puts flagged answers first, then the limitation, and leaves them out of their section", () => {
    const read = readIntake(
      { fields },
      {
        answers: {
          goals: "Lose 6 kg",
          conditions: ["thyroid", "bp"],
          injuries: "Right knee, no deep lunges",
          sleep: 6,
        },
      },
    );
    expect(read.first.map((group) => [group.title, group.answers.map((a) => a.text)])).toEqual([
      ["Keep in mind", ["Thyroid, High BP"]],
      ["Limitations and injuries", ["Right knee, no deep lunges"]],
    ]);
    expect(read.first[0]?.answers[0]?.choices).toEqual(["Thyroid", "High BP"]);
    // A flagged question nobody answered stays in its section, marked empty.
    expect(read.groups.map((group) => [group.title, group.answers.map((a) => [a.id, a.text])])).toEqual([
      ["About you", [["goals", "Lose 6 kg"]]],
      ["Health", [["medicines", null]]],
      ["Lifestyle", [["sleep", "6 hours"]]],
    ]);
  });

  it("does not lead with a limitation answered 'None', and names an unsectioned form", () => {
    const plain = [
      field({ id: "goals", type: "textarea", label: "Goals" }),
      field({ id: "limitations", type: "textarea", label: "Limitations" }),
    ];
    const read = readIntake({ fields: plain }, { answers: { goals: "Run 5 km", limitations: "None" } });
    expect(read.first).toEqual([]);
    expect(read.groups).toEqual([
      {
        title: "Answers",
        answers: [
          { id: "goals", question: "Goals", text: "Run 5 km", choices: null },
          { id: "limitations", question: "Limitations", text: "None", choices: null },
        ],
      },
    ]);
  });
});
