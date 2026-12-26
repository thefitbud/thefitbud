import type { AttentionGroup, AttentionItem } from "./attentionIssueLine";
import { isOpenAttention, leadItem, severityRank } from "./attentionRow";
import { daysUntil } from "./checkinDue";

export type ReasonIcon = "workout" | "meal" | "checkin" | "quiet";

/** One short reason a client needs the trainer: an icon, a count and a few words. */
export type AttentionReason = {
  key: string;
  icon: ReasonIcon;
  text: string;
  tone: "critical" | "attention" | "neutral";
};

/** From this many days without a log the row says so (same rule as `quietSinceText`). */
const QUIET_AFTER_DAYS = 3;

const TYPES: Record<
  AttentionItem["type"],
  { icon: ReasonIcon; say: (n: number) => string }
> = {
  missed_workout: {
    icon: "workout",
    say: (n) => (n === 1 ? "Workout missed" : `${n} workouts missed`),
  },
  skipped_workout: {
    icon: "workout",
    say: (n) => (n === 1 ? "Workout skipped" : `${n} workouts skipped`),
  },
  overdue_meal: {
    icon: "meal",
    say: (n) => (n === 1 ? "Meal missed" : `${n} meals missed`),
  },
  skipped_meal: {
    icon: "meal",
    say: (n) => (n === 1 ? "Meal skipped" : `${n} meals skipped`),
  },
  meal_deviation: {
    icon: "meal",
    say: (n) => (n === 1 ? "Meal changed" : `${n} meals changed`),
  },
  meal_logged_later: {
    icon: "meal",
    say: (n) => (n === 1 ? "Meal logged late" : `${n} meals logged late`),
  },
  overdue_checkin: {
    icon: "checkin",
    say: (n) => (n === 1 ? "Check-in overdue" : `${n} check-ins overdue`),
  },
};

/**
 * Why this client is on the list, as counts per kind of open item, the lead
 * item's kind first (D-WEB-19). It only counts what the API returned.
 */
export function attentionReasons(group: AttentionGroup, today: string): AttentionReason[] {
  const open = group.items.filter(isOpenAttention);
  const items = open.length > 0 ? open : group.items;
  const lead = leadItem(group);
  const byType = new Map<AttentionItem["type"], AttentionItem[]>();
  for (const item of items) {
    byType.set(item.type, [...(byType.get(item.type) ?? []), item]);
  }
  const reasons = [...byType.entries()]
    .map(([type, rows]) => ({
      type,
      count: rows.length,
      rank: Math.min(...rows.map((row) => severityRank(row.severity))),
    }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Number(b.type === lead?.type) - Number(a.type === lead?.type) ||
        b.count - a.count,
    )
    .map(({ type, count, rank }): AttentionReason => {
      const meal = count === 1 ? mealName(byType.get(type)![0]!) : null;
      const text = TYPES[type].say(count);
      return {
        key: type,
        icon: TYPES[type].icon,
        text: meal ? text.replace(/^Meal/, meal) : text,
        tone: rank === 0 ? "critical" : "attention",
      };
    });
  const quiet = quietReason(group.lastLoggedOn, today);
  return quiet ? [...reasons, quiet] : reasons;
}

/** "Lunch" for a single meal item, when the API names it. */
function mealName(item: AttentionItem): string | null {
  const named = item.details?.mealName;
  if (typeof named === "string" && named.trim()) return named.trim();
  const match = /^(?:Missed|Skipped) (breakfast|lunch|dinner|snack)$/i.exec(item.summary?.trim() ?? "");
  return match ? `${match[1]!.charAt(0).toUpperCase()}${match[1]!.slice(1)}` : null;
}

function quietReason(
  lastLoggedOn: string | null | undefined,
  today: string,
): AttentionReason | null {
  if (lastLoggedOn === undefined) return null;
  if (lastLoggedOn === null) {
    return { key: "quiet", icon: "quiet", text: "Nothing logged yet", tone: "neutral" };
  }
  const days = daysUntil(lastLoggedOn, today);
  if (days === null || days > -QUIET_AFTER_DAYS) return null;
  return { key: "quiet", icon: "quiet", text: `No logs for ${-days} days`, tone: "neutral" };
}
