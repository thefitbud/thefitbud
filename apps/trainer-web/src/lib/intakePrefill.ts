import type { OnboardingAnswers } from "@fitbud/contracts";

function textAnswer(answers: OnboardingAnswers, id: string): string {
  const value = answers[id];
  return typeof value === "string" ? value : "";
}

export function coachingPrefillFromIntake(answers: OnboardingAnswers): {
  goalDescription: string;
  notes: string;
} {
  const goalDescription = textAnswer(answers, "goals").trim();
  const sections: Array<[string, string]> = [
    ["Schedule", textAnswer(answers, "schedule")],
    ["Preferences", textAnswer(answers, "preferences")],
    ["Relevant history", textAnswer(answers, "relevant_history")],
    ["Limitations", textAnswer(answers, "limitations")],
  ];
  const notes = sections
    .filter(([, value]) => value.trim())
    .map(([label, value]) => `${label}:\n${value.trim()}`)
    .join("\n\n");
  return { goalDescription, notes };
}
