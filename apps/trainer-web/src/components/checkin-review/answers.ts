import type { CheckinFieldDefinition, CheckinReviewContext } from "@fitbud/contracts";
import { checkinAnswerEntries, formatCivilDate, formatLocalDate } from "@fitbud/core";

export type ReviewAnswer = {
  fieldId: string;
  label: string;
  text: string;
  /** Written answers are read as sentences; the rest sit in small tiles. */
  written: boolean;
  /** "+0.4 kg since Sun 13 Dec", or "First reading". Measurements only. */
  change: string | null;
  flag: boolean;
};

type Entry = ReturnType<typeof checkinAnswerEntries>[number];

/** The review context carries the newest 10 readings; past that, older ones exist unseen. */
const READINGS_SENT = 10;

function optionLabel(field: CheckinFieldDefinition | undefined, id: string): string {
  const found =
    field && (field.type === "single_choice" || field.type === "multiple_choice")
      ? field.options.find((option) => option.id === id)?.label
      : undefined;
  return found ?? "Another option";
}

/** Answer text as the trainer reads it: the stored value, with its unit. */
function answerText(entry: Entry, field: CheckinFieldDefinition | undefined): string {
  const { value } = entry;
  if (entry.type === "photo_intent") return "Photo noted";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map((id) => optionLabel(field, id)).join(", ");
  if (typeof value === "number") {
    if (entry.type === "scale_1_5") return `${value} of 5`;
    return entry.type === "measurement" && entry.unit ? `${value} ${entry.unit}` : String(value);
  }
  if (typeof value === "string") {
    return entry.type === "single_choice" ? optionLabel(field, value) : value;
  }
  return "";
}

const looksLikePain = (label: string, text: string) =>
  /hurt|pain|ache|stiff|sore|injur/.test(`${label} ${text}`.toLowerCase());

/** The change from the last reading stored before this check-in was sent. */
function changeSince(
  entry: Entry,
  field: CheckinFieldDefinition | undefined,
  context: CheckinReviewContext,
  timeZone: string,
): string | null {
  if (field?.type !== "measurement" || typeof entry.value !== "number") return null;
  const type = field.measurementType;
  // Two questions of one type ("other": arm, thigh) cannot be told apart in the readings.
  const sameType = context.pinnedForm.fields.filter(
    (f) => f.type === "measurement" && f.measurementType === type,
  );
  if (type === "other" || sameType.length > 1) return null;
  const sentAt = Date.parse(context.checkin.submittedAt ?? "");
  if (Number.isNaN(sentAt)) return null;
  // A minute's grace leaves out the reading this check-in itself stored.
  const earlier = context.measurements
    .filter((row) => row.type === type && Date.parse(row.observedAt) < sentAt - 60_000)
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt))[0];
  if (!earlier) {
    return context.measurements.length < READINGS_SENT ? "First reading" : null;
  }
  if (earlier.unit && entry.unit && earlier.unit !== entry.unit) return null;
  const delta = entry.value - Number.parseFloat(earlier.value);
  if (!Number.isFinite(delta)) return null;
  const size = Math.abs(delta).toFixed(1).replace(/\.0$/, "");
  const on = formatCivilDate(formatLocalDate(new Date(earlier.observedAt), timeZone));
  if (size === "0") return `No change since ${on}`;
  return `${delta > 0 ? "+" : "−"}${size}${entry.unit ? ` ${entry.unit}` : ""} since ${on}`;
}

/** Every answered question once, in form order. */
export function reviewAnswers(context: CheckinReviewContext, timeZone: string): ReviewAnswer[] {
  const { fields } = context.pinnedForm;
  return checkinAnswerEntries(fields, context.checkin.answers).map((entry) => {
    const field = fields.find((f) => f.id === entry.fieldId);
    const text = answerText(entry, field);
    return {
      fieldId: entry.fieldId,
      label: entry.label,
      text,
      written: entry.type === "short_text" || entry.type === "long_text",
      change: changeSince(entry, field, context, timeZone),
      flag: looksLikePain(entry.label, text),
    };
  });
}

/** Neighbouring tiles share a grid, so the form's order is kept. */
export function answerGroups(answers: ReviewAnswer[]): ReviewAnswer[][] {
  const groups: ReviewAnswer[][] = [];
  for (const answer of answers) {
    const last = groups.at(-1);
    if (last && !answer.written && !last[0]!.written) last.push(answer);
    else groups.push([answer]);
  }
  return groups;
}
