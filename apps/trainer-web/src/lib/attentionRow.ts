import { formatCivilDate } from "@fitbud/core";
import type { AttentionGroup, AttentionItem } from "./attentionIssueLine";

/** Shared by Home and the full "Needs attention" list, so both rows agree. */

const DAY_MINUTES = 24 * 60;

export function isOpenAttention(item: AttentionItem): boolean {
  return item.status === "detected" || item.status === "active";
}

export function severityRank(severity: AttentionItem["severity"]): number {
  return severity === "critical" ? 0 : 1;
}

/**
 * The item a row names: critical first, then the newest. This is the review
 * panel's own order (D-W13-21), so "Review" opens the item the row talks about.
 */
export function leadItem(group: AttentionGroup): AttentionItem | undefined {
  const open = group.items.filter(isOpenAttention);
  const pool = open.length > 0 ? open : group.items;
  return [...pool].sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.ageMinutes - b.ageMinutes,
  )[0];
}

/** How long the client's oldest open item has waited. */
export function oldestOpenMinutes(group: AttentionGroup): number {
  const open = group.items.filter(isOpenAttention);
  if (open.length === 0) return group.items[0]?.ageMinutes ?? 0;
  return Math.max(...open.map((i) => i.ageMinutes));
}

/**
 * How long something has been open: "12 min", "3 h", "2 days", then the day it
 * opened ("since Wed 18 Nov"), because a date is easier to place than "36 d".
 */
export function formatOpenFor(ageMinutes: number, now = new Date()): string {
  const minutes = Math.max(0, ageMinutes);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(minutes / DAY_MINUTES);
  if (days < 7) return days === 1 ? "1 day" : `${days} days`;
  const opened = new Date(now.getTime() - minutes * 60_000);
  const civil = [
    opened.getFullYear(),
    String(opened.getMonth() + 1).padStart(2, "0"),
    String(opened.getDate()).padStart(2, "0"),
  ].join("-");
  return `since ${formatCivilDate(civil)}`;
}

/** The same age as a sentence, for screen readers and tooltips. */
export function openForSentence(ageMinutes: number, now = new Date()): string {
  const age = formatOpenFor(ageMinutes, now);
  return age.startsWith("since") ? `open ${age}` : `open for ${age}`;
}

/** The same age for one item, as a line of its own: "Open for 2 days". */
export function openForLine(detectedAt: string, now: number = Date.now()): string {
  const detected = Date.parse(detectedAt);
  const minutes = Number.isNaN(detected) ? 0 : Math.floor((now - detected) / 60_000);
  const age = openForSentence(minutes, new Date(now));
  return `${age[0]!.toUpperCase()}${age.slice(1)}`;
}
