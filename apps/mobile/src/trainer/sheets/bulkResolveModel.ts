import {
  isBulkResolvableExceptionType,
  type AttentionGroupsResponse,
  type BulkResolveItemResult,
  type BulkResolveSkipReason,
} from "@fitbud/contracts";
import { labelFor } from "../labels";
import { exceptionDateLabel, exceptionSourceName } from "./exceptionSheetContent";

export type BulkItem = AttentionGroupsResponse["groups"][number]["items"][number];

/** How long Undo stays on screen after the answer (D11, as on the web). */
export const BULK_UNDO_MS = 5000;

/** Above this many items the title asks "Resolve 5 items for Rohan?" (D11). */
export const BULK_CONFIRM_ABOVE = 3;

/** D11: missed and skipped workouts and meals, late logs and check-ins. */
export function isBulkCompatible(item: Pick<BulkItem, "type">): boolean {
  return isBulkResolvableExceptionType(item.type);
}

/** Resolve several is offered only when there are at least two to pick. */
export function canResolveSeveral(
  items: ReadonlyArray<Pick<BulkItem, "type" | "status">>,
): boolean {
  return (
    items.filter((item) => item.status !== "resolved" && isBulkCompatible(item))
      .length >= 2
  );
}

export function itemsLabel(count: number): string {
  return count === 1 ? "1 item" : `${count} items`;
}

function namedMeal(item: BulkItem): string | null {
  return item.type === "overdue_meal" || item.type === "skipped_meal"
    ? exceptionSourceName(item)
    : null;
}

/** "Lunch not logged", "Missed workout"; the item's summary when it has no name. */
export function bulkRowTitle(item: BulkItem): string {
  const meal = namedMeal(item);
  if (meal) return `${meal} not logged`;
  const kind = labelFor("exception_type", item.type);
  if (exceptionSourceName(item)) return kind;
  return item.summary.trim().replace(/\.$/, "") || kind;
}

/** "Lower body A · Thu 24 Dec · Open 2 d", plus "resolve on its own". */
export function bulkRowSubline(item: BulkItem): string {
  const days = Math.max(0, Math.floor(item.ageMinutes / 1440));
  return [
    namedMeal(item) ? null : exceptionSourceName(item),
    exceptionDateLabel(item),
    days === 0 ? "Open today" : `Open ${days} d`,
    isBulkCompatible(item) ? null : "resolve on its own",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Lunch not logged · Thu 24 Dec", where the row's second line is not shown. */
export function bulkItemLabel(item: BulkItem): string {
  return [bulkRowTitle(item), exceptionDateLabel(item)].filter(Boolean).join(" · ");
}

const SKIP_CHIP: Record<BulkResolveSkipReason, string> = {
  already_resolved: "Already resolved",
  not_found: "No longer exists",
  incompatible_type: "Resolve on its own",
};

export function resultChipLabel(result: BulkResolveItemResult): string {
  return result.status === "resolved" ? "Resolved" : SKIP_CHIP[result.reason];
}

const SKIP_PHRASES: ReadonlyArray<
  [BulkResolveSkipReason, (count: number) => string]
> = [
  ["already_resolved", (n) => `${n} already resolved elsewhere`],
  ["not_found", (n) => `${n} no longer ${n === 1 ? "exists" : "exist"}`],
  [
    "incompatible_type",
    (n) => `${n} must be resolved on ${n === 1 ? "its" : "their"} own`,
  ],
];

/**
 * "2 resolved, 1 already resolved elsewhere. Dinner not logged · Fri 25 Dec
 * was left as it was." Null when every selected item was resolved.
 */
export function bulkResultSummary(
  results: readonly BulkResolveItemResult[],
  items: readonly BulkItem[],
): string | null {
  const skipped = results.filter((result) => result.status === "skipped");
  if (skipped.length === 0) return null;
  const resolved = results.length - skipped.length;
  const parts = [resolved === 0 ? "Nothing was resolved" : `${resolved} resolved`];
  for (const [reason, phrase] of SKIP_PHRASES) {
    const count = skipped.filter((result) => result.reason === reason).length;
    if (count > 0) parts.push(phrase(count));
  }
  const head = `${parts.join(", ")}.`;
  if (skipped.length > 1) return `${head} Those items were left as they were.`;
  const item = items.find((entry) => entry.id === skipped[0]!.id);
  return item ? `${head} ${bulkItemLabel(item)} was left as it was.` : head;
}

/** "1 item still open · Meal change" once the result is in. */
export function stillOpenText(items: readonly BulkItem[]): string {
  if (items.length === 0) return "Every item is resolved";
  const kinds = [
    ...new Set(items.map((item) => labelFor("exception_type", item.type))),
  ];
  return `${itemsLabel(items.length)} still open · ${kinds.join(", ")}`;
}

export function reviewNextLabel(item: BulkItem): string {
  return `Review ${labelFor("exception_type", item.type).toLowerCase()} item`;
}
