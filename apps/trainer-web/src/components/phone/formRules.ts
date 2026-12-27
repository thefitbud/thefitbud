import type { CheckinFieldDefinition, OnboardingFieldDefinition } from "@fitbud/contracts";
import { validateCheckinAnswer, type CheckinStandardKey } from "@fitbud/core";

/**
 * The client app's own form rules (apps/mobile/src/trainee/CheckinScreen, checkin/MeasureRow and
 * screens/intakeSteps). Change both together.
 */

export type Answer = string | string[] | number | boolean;
export type Answers = Record<string, Answer | undefined>;

export function isBlank(answer: Answer | undefined): boolean {
  if (answer === undefined) return true;
  return typeof answer === "string" ? answer.trim() === "" : Array.isArray(answer) && answer.length === 0;
}

/* ------------------------------------------------------------- check-in */

export type CheckinSection = { title: string; fields: CheckinFieldDefinition[] };
export type CheckinStep = { label: string; sections: CheckinSection[] };

function sectionOf(field: CheckinFieldDefinition): string {
  switch (field.type) {
    case "measurement":
      return "Measurements";
    case "photo_intent":
      return "Photos";
    case "scale_1_5":
    case "single_choice":
    case "multiple_choice":
    case "yes_no":
      return "How was your week";
    default:
      return field.id === "wellbeing" ? "How was your week" : "Reflection";
  }
}

const CHECKIN_STEPS = [
  { label: "Body and photos", titles: ["Measurements", "Photos"] },
  { label: "How was your week", titles: ["How was your week"] },
  { label: "Reflection", titles: ["Reflection"] },
];

/** The app sorts a check-in's questions by kind, and skips a step nothing falls into. */
export function checkinSteps(fields: readonly CheckinFieldDefinition[]): CheckinStep[] {
  const sections: CheckinSection[] = [];
  for (const field of fields) {
    const title = sectionOf(field);
    const section = sections.find((entry) => entry.title === title);
    if (section) section.fields.push(field);
    else sections.push({ title, fields: [field] });
  }
  const steps = CHECKIN_STEPS.map(({ label, titles }) => ({
    label,
    sections: sections.filter((section) => titles.includes(section.title)),
  })).filter((step) => step.sections.length > 0);
  return steps.length > 0 ? steps : [{ label: CHECKIN_STEPS[0]!.label, sections: [] }];
}

export type MeasurementField = Extract<CheckinFieldDefinition, { type: "measurement" }>;

export const isWeight = (field: CheckinFieldDefinition): boolean =>
  field.type === "measurement" && field.measurementType === "body_weight_kg";

const KEY_OF_TYPE: Record<string, CheckinStandardKey> = {
  waist_cm: "waist",
  hip_cm: "hips",
  chest_cm: "chest",
};

/** Blank is fine. A number outside what the app accepts stops Continue. */
export function measureProblem(field: MeasurementField, answer: Answer | undefined): string | null {
  if (isBlank(answer)) return null;
  const value = Number(answer);
  const key = field.key ?? KEY_OF_TYPE[field.measurementType];
  const ok = key ? validateCheckinAnswer(key, value).ok : Number.isFinite(value) && value > 0;
  return ok ? null : `Enter a valid value in ${field.unit ?? "cm"}`;
}

/** Digits and one decimal point, as the phone's number pad allows. */
export function cleanDecimal(raw: string): string {
  const [whole = "", ...rest] = raw.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".");
  return rest.length > 0 ? `${whole}.${rest.join("")}` : whole;
}

export function photoSlot(field: Extract<CheckinFieldDefinition, { type: "photo_intent" }>): string {
  const slot = field.photoSlot;
  return slot && slot !== "any" ? `${slot[0]!.toUpperCase()}${slot.slice(1)}` : field.label;
}

/** One answered question on the Review screen. */
export function answerText(field: CheckinFieldDefinition, answer: Answer | undefined): string {
  if (field.type === "photo_intent") return "Photo added";
  if (field.type === "yes_no") return answer === "yes" ? "Yes" : "No";
  if (field.type === "measurement") return `${String(answer)} ${isWeight(field) ? "kg" : (field.unit ?? "cm")}`;
  if (field.type === "single_choice" || field.type === "multiple_choice") {
    const picked = Array.isArray(answer) ? answer : [String(answer)];
    return field.options
      .filter((option) => picked.includes(option.id))
      .map((option) => option.label)
      .join(", ");
  }
  return String(answer);
}

/* --------------------------------------------------------------- intake */

/** Up to three questions a step and five steps, spread evenly, earlier steps taking the extra one. */
export function intakeSteps<T>(fields: readonly T[]): T[][] {
  const steps = Math.min(5, Math.max(1, Math.ceil(fields.length / 3)));
  const base = Math.floor(fields.length / steps);
  const extra = fields.length % steps;
  let cursor = 0;
  return Array.from({ length: steps }, (_, i) => {
    const from = cursor;
    cursor += base + (i < extra ? 1 : 0);
    return fields.slice(from, cursor);
  });
}

export function choiceOptions(field: OnboardingFieldDefinition): Array<{ id: string; label: string }> {
  if (field.type === "select") return field.options.map((option) => ({ id: option, label: option }));
  return field.type === "single_choice" || field.type === "multiple_choice" ? field.options : [];
}

export const isDaysQuestion = (field: Pick<OnboardingFieldDefinition, "type" | "label">): boolean =>
  field.type === "multiple_choice" && /day/i.test(field.label) && /train/i.test(field.label);

/** The app's own day pills, whatever the options are called. */
export const APP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Options of a training days question the client could never pick, by name. */
export const daysTheAppMisses = (labels: readonly string[]): string[] =>
  labels.filter((label) => label.trim() !== "" && !APP_DAYS.some((day) => day === label.trim()));

export const isSleepQuestion = (field: OnboardingFieldDefinition): boolean =>
  field.type === "number" && /sleep/i.test(field.label);

/* ------------------------------------------------------------- answers */

/** What was typed, if it still suits the question. The trainer may change its type or its options meanwhile. */
export function fitAnswer(
  field: CheckinFieldDefinition | OnboardingFieldDefinition,
  answer: Answer | undefined,
): Answer | undefined {
  if (answer === undefined) return undefined;
  switch (field.type) {
    case "single_choice":
    case "multiple_choice":
    case "select": {
      const ids: string[] = field.options.map((option) => (typeof option === "string" ? option : option.id));
      if (field.type !== "multiple_choice") return ids.includes(String(answer)) ? answer : undefined;
      const picked = Array.isArray(answer) ? answer.filter((id) => ids.includes(id)) : [];
      return picked.length > 0 ? picked : undefined;
    }
    case "scale_1_5":
      return /^[1-5]$/.test(String(answer)) ? answer : undefined;
    case "yes_no":
      return typeof answer === "boolean" || answer === "yes" || answer === "no" ? answer : undefined;
    case "photo_intent":
      return answer === "added" ? answer : undefined;
    case "measurement":
    case "number":
      return typeof answer === "number" || /^[\d.]*$/.test(String(answer)) ? answer : undefined;
    default:
      return typeof answer === "string" && answer !== "added" ? answer : undefined;
  }
}
