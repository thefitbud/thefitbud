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

/**
 * How many open items go together, for "Resolve several (10)…". 0 when there
 * are fewer than two: then Resolve several is not offered.
 */
export function severalCount(
  items: ReadonlyArray<Pick<BulkItem, "type" | "status">>,
): number {
  const count = items.filter(
    (item) => item.status !== "resolved" && isBulkCompatible(item),
  ).length;
  return count >= 2 ? count : 0;
}

export function itemsLabel(count: number): string {
  return count === 1 ? "1 item" : `${count} items`;
}

/** What happened to a named meal: it reads after the meal's own name. */
const MEAL_STATE: Partial<Record<BulkItem["type"], string>> = {
  overdue_meal: "not logged",
  skipped_meal: "skipped",
  meal_logged_later: "logged later",
};

function namedMeal(item: BulkItem): string | null {
  return MEAL_STATE[item.type] ? exceptionSourceName(item) : null;
}

/** "Lunch not logged", "Missed workout"; the item's summary when it has no name. */
export function bulkRowTitle(item: BulkItem): string {
  const meal = namedMeal(item);
  if (meal) return `${meal} ${MEAL_STATE[item.type]}`;
  const kind = labelFor("exception_type", item.type);
  if (exceptionSourceName(item)) return kind;
  return item.summary.trim().replace(/\.$/, "") || kind;
}

/** The workout's name; null when the title already has the item's name. */
export function bulkRowName(item: BulkItem): string | null {
  return namedMeal(item) ? null : exceptionSourceName(item);
}

/** "Lower body A · Thu 24 Dec", for a row that is not under its day. */
export function bulkRowSubline(item: BulkItem): string {
  return [bulkRowName(item), exceptionDateLabel(item)].filter(Boolean).join(" · ");
}

/** "Lunch not logged · Thu 24 Dec", where the row's second line is not shown. */
export function bulkItemLabel(item: BulkItem): string {
  return [bulkRowTitle(item), exceptionDateLabel(item)].filter(Boolean).join(" · ");
}

export type BulkDay = { key: string; label: string; items: BulkItem[] };

function detailText(item: BulkItem, key: string): string {
  const raw = item.details?.[key];
  return typeof raw === "string" ? raw : "";
}

/** ISO strings sort as text; an item without one goes last. */
function byText(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? -1 : 1;
}

/**
 * One group per day, oldest first, each in the order the day was planned. A
 * skipped meal or workout carries no planned time, so it goes last in its day.
 */
export function bulkDays(items: readonly BulkItem[]): BulkDay[] {
  const sorted = [...items].sort(
    (a, b) =>
      byText(detailText(a, "localDate"), detailText(b, "localDate")) ||
      byText(detailText(a, "windowEndsAt"), detailText(b, "windowEndsAt")),
  );
  const days: BulkDay[] = [];
  for (const item of sorted) {
    const key = detailText(item, "localDate");
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(item);
    else days.push({ key, label: exceptionDateLabel(item) ?? "No date", items: [item] });
  }
  return days;
}

/** "Breakfast, Lunch not logged · Missed workout": one line for a day. */
export function bulkDayLine(items: readonly BulkItem[]): string {
  const parts: Array<{ state: string | null; names: string[] }> = [];
  for (const item of items) {
    const meal = namedMeal(item);
    const state = meal ? (MEAL_STATE[item.type] ?? null) : null;
    const same = state ? parts.find((part) => part.state === state) : undefined;
    if (same) same.names.push(meal!);
    else parts.push({ state, names: [meal ?? bulkRowTitle(item)] });
  }
  return parts
    .map((part) => [part.names.join(", "), part.state].filter(Boolean).join(" "))
    .join(" · ");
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
