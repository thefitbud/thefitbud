import type { AttentionGroup, AttentionItem } from "../../lib/attentionIssueLine";
import {
  isOpenAttention,
  leadItem,
  oldestOpenMinutes,
  severityRank,
} from "../../lib/attentionRow";

/** A client on the Needs attention list, with the item the row is about. */
export type AttentionRow = { group: AttentionGroup; primary: AttentionItem };

/** Every client with an open item: critical first, then the longest open, then by name. */
export function openAttentionRows(groups: readonly AttentionGroup[]): AttentionRow[] {
  return groups
    .flatMap((group) => {
      if (!group.items.some(isOpenAttention)) return [];
      const primary = leadItem(group);
      return primary ? [{ group, primary }] : [];
    })
    .sort(
      (a, b) =>
        severityRank(a.primary.severity) - severityRank(b.primary.severity) ||
        oldestOpenMinutes(b.group) - oldestOpenMinutes(a.group) ||
        a.group.traineeDisplayName.localeCompare(b.group.traineeDisplayName),
    );
}

/** Clients whose items the trainer noted and kept open, with those items. */
export function notedGroups(
  groups: readonly AttentionGroup[],
): Array<{ group: AttentionGroup; items: AttentionItem[] }> {
  return groups
    .map((group) => ({
      group,
      items: group.items.filter((item) => item.status === "acknowledged"),
    }))
    .filter(({ items }) => items.length > 0);
}
