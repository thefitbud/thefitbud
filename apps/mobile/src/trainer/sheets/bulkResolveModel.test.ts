import { describe, expect, it } from "vitest";
import type { BulkResolveItemResult } from "@fitbud/contracts";
import {
  bulkItemLabel,
  bulkResultSummary,
  bulkRowSubline,
  bulkRowTitle,
  canResolveSeveral,
  stillOpenText,
  type BulkItem,
} from "./bulkResolveModel";

function item(over: Partial<BulkItem> = {}): BulkItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    type: "overdue_meal",
    severity: "critical",
    status: "active",
    ageMinutes: 2 * 1440 + 30,
    summary: "Required meal still unlogged: Lunch",
    details: { localDate: "2026-10-15", mealName: "Lunch" },
    acknowledgedAt: null,
    ...over,
  };
}
const resolved = (id: string): BulkResolveItemResult => ({ id, status: "resolved" });
const skipped = (
  id: string,
  reason: "already_resolved" | "not_found" | "incompatible_type",
): BulkResolveItemResult => ({ id, status: "skipped", reason });

describe("bulk resolve rows", () => {
  it("names the meal, the workout, or falls back to the summary", () => {
    expect(bulkRowTitle(item())).toBe("Lunch not logged");
    expect(bulkRowSubline(item())).toBe("Thu 15 Oct · Open 2 d");
    const workout = item({
      type: "missed_workout",
      ageMinutes: 60,
      details: { localDate: "2026-10-15", workoutDayName: "Lower body A" },
    });
    expect(bulkRowTitle(workout)).toBe("Missed workout");
    expect(bulkRowSubline(workout)).toBe("Lower body A · Thu 15 Oct · Open today");
    const bare = item({ summary: "Missed lunch.", details: null });
    expect(bulkRowTitle(bare)).toBe("Missed lunch");
    expect(bulkItemLabel(bare)).toBe("Missed lunch");
  });

  it("says when an item is resolved on its own", () => {
    const change = item({ type: "meal_deviation", summary: "Meal change", details: null });
    expect(bulkRowSubline(change)).toBe("Open 2 d · resolve on its own");
  });

  it("offers resolve several only with two open items that go together", () => {
    const change = item({ type: "meal_deviation" });
    expect(canResolveSeveral([item(), change])).toBe(false);
    expect(canResolveSeveral([item(), item({ status: "resolved" })])).toBe(false);
    expect(canResolveSeveral([item(), item({ status: "acknowledged" }), change])).toBe(true);
  });
});

describe("bulk result copy (as on the web)", () => {
  const rows = [item({ id: "a" }), item({ id: "b" }), item({ id: "c" })];

  it("says nothing extra when every item was resolved", () => {
    expect(bulkResultSummary([resolved("a"), resolved("b")], rows)).toBeNull();
  });

  it("names the one item that was left", () => {
    expect(
      bulkResultSummary([resolved("a"), resolved("b"), skipped("c", "already_resolved")], rows),
    ).toBe(
      "2 resolved, 1 already resolved elsewhere. Lunch not logged · Thu 15 Oct was left as it was.",
    );
  });

  it("counts each reason, and says when nothing was resolved", () => {
    expect(
      bulkResultSummary(
        [skipped("a", "already_resolved"), skipped("b", "not_found"), skipped("c", "incompatible_type")],
        rows,
      ),
    ).toBe(
      "Nothing was resolved, 1 already resolved elsewhere, 1 no longer exists, 1 must be resolved on its own. Those items were left as they were.",
    );
  });

  it("lists what is still open", () => {
    expect(stillOpenText([])).toBe("Every item is resolved");
    expect(stillOpenText([item({ type: "meal_deviation" })])).toBe(
      "1 item still open · Meal change",
    );
  });
});
