import type { Checkin } from "@fitbud/contracts";

/**
 * The client's own words from a check-in, for a card or a list row: their notes,
 * else the longest thing they wrote. Null when they only ticked and typed numbers.
 */
export function checkinExcerpt(answers: Checkin["answers"], max = 160): string | null {
  if (!answers) return null;
  const written = Object.values(answers.fieldAnswers ?? {})
    // A choice is stored as its option's id, one word; only prose has spaces.
    .filter((value): value is string => typeof value === "string" && /\S\s+\S/.test(value))
    .sort((a, b) => b.length - a.length);
  const text = answers.notes?.trim() || written[0]?.trim() || answers.wellbeing?.trim();
  if (!text) return null;
  const line = text.replace(/\s+/g, " ");
  if (line.length <= max) return line;
  return `${line.slice(0, max).replace(/\s+\S*$/, "")}…`;
}
