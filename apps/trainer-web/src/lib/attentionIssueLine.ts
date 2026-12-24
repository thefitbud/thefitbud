import { formatCivilDate, labelFor } from "@fitbud/core";
import type { AttentionGroupsResponse } from "@fitbud/contracts";

export type AttentionGroup = AttentionGroupsResponse["groups"][number];
export type AttentionItem = AttentionGroup["items"][number];

function weekdayShortFromCivil(localDate: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  });
}

function localDateFromDetails(
  details: Record<string, unknown> | null | undefined,
): string | null {
  if (!details) return null;
  const value = details.localDate;
  return typeof value === "string" ? value : null;
}

function isWorkoutType(type: AttentionItem["type"]): boolean {
  return type === "missed_workout" || type === "skipped_workout";
}

function isUnloggedMealType(type: AttentionItem["type"]): boolean {
  return type === "overdue_meal" || type === "skipped_meal";
}

type RollUp = (n: number) => string;

/** Items told in one phrase, or null when this kind is always told one by one. */
function rollUpFor(
  primary: AttentionItem,
  items: AttentionItem[],
): { related: AttentionItem[]; say: RollUp } | null {
  const allSkipped = (rows: AttentionItem[], type: AttentionItem["type"]) =>
    rows.every((row) => row.type === type);
  if (isWorkoutType(primary.type)) {
    const related = items.filter((i) => isWorkoutType(i.type));
    const verb = allSkipped(related, "skipped_workout") ? "Skipped" : "Missed";
    return { related, say: (n) => `${verb} ${n} workouts` };
  }
  if (isUnloggedMealType(primary.type)) {
    const related = items.filter((i) => isUnloggedMealType(i.type));
    const verb = allSkipped(related, "skipped_meal") ? "Skipped" : "Missed";
    return { related, say: (n) => `${verb} ${n} meals` };
  }
  // A late log is logged, so it never counts as missed.
  if (primary.type === "meal_logged_later") {
    const related = items.filter((i) => i.type === "meal_logged_later");
    return { related, say: (n) => `${n} meals logged late` };
  }
  return null;
}

/**
 * The days an issue covers: weekdays while they are within the last week
 * ("Mon, Tue"), otherwise full dates, because a bare "Tue" from last month
 * misleads ("Wed 18 Nov to Sat 21 Nov").
 */
function dayPhrase(rows: AttentionItem[], now: Date): string | null {
  const days = [
    ...new Set(
      rows
        .map((i) => localDateFromDetails(i.details))
        .filter((d): d is string => Boolean(d)),
    ),
  ].sort();
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return null;
  const weekAgo = new Date(now.getTime() - 6 * 86_400_000);
  const cutoff = [
    weekAgo.getFullYear(),
    String(weekAgo.getMonth() + 1).padStart(2, "0"),
    String(weekAgo.getDate()).padStart(2, "0"),
  ].join("-");
  if (first >= cutoff) {
    const names = days
      .map(weekdayShortFromCivil)
      .filter((d): d is string => Boolean(d));
    return names.length > 0 ? names.join(", ") : null;
  }
  return first === last
    ? formatCivilDate(first)
    : `${formatCivilDate(first)} to ${formatCivilDate(last)}`;
}

/**
 * Plain-words issue line for a Needs attention row.
 * When meals/workouts are rolled into "Missed N …", `more` counts only
 * items not already covered by that phrase (QA-PR28 finding 4 / NA1).
 */
export function issueLine(
  group: AttentionGroup,
  primary: AttentionItem,
  now = new Date(),
): {
  text: string;
  more: number;
  title: string;
} {
  const open = group.items.filter(
    (i) => i.status === "detected" || i.status === "active",
  );
  const items = open.length > 0 ? open : group.items;
  const roll = rollUpFor(primary, items);
  const rolledUp = roll !== null && roll.related.length >= 2;
  const covered = rolledUp ? roll.related : [primary];
  const days = dayPhrase(covered, now);

  let text = rolledUp
    ? roll.say(covered.length)
    : primary.summary?.trim() || labelFor("exception_type", primary.type);
  if (days && (rolledUp || !/\([A-Z][a-z]{2}/.test(text))) {
    text = `${text} (${days})`;
  }

  // Items already named in the rolled-up phrase must not appear again as "+N more".
  const more = Math.max(0, items.length - covered.length);
  const title = items
    .map((i) => i.summary || labelFor("exception_type", i.type))
    .join("; ");
  return { text, more, title };
}
