import { describe, expect, it } from "vitest";
import type { BulkResolveItemResult } from "@fitbud/contracts";
import {
  bulkDayLine,
  bulkDays,
  bulkItemLabel,
  bulkResultSummary,
  bulkRowName,
  bulkRowSubline,
  bulkRowTitle,
  severalCount,
  stillOpenText,
  type BulkItem,
} from "./bulkResolveModel";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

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
    expect(bulkRowName(item())).toBeNull();
    expect(bulkRowSubline(item())).toBe("Thu 15 Oct");
    expect(bulkRowTitle(item({ type: "meal_logged_later" }))).toBe("Lunch logged later");
    const workout = item({
      type: "missed_workout",
      ageMinutes: 60,
      details: { localDate: "2026-10-15", workoutDayName: "Lower body A" },
    });
    expect(bulkRowTitle(workout)).toBe("Missed workout");
    expect(bulkRowName(workout)).toBe("Lower body A");
    expect(bulkRowSubline(workout)).toBe("Lower body A · Thu 15 Oct");
    const bare = item({ summary: "Missed lunch.", details: null });
    expect(bulkRowTitle(bare)).toBe("Missed lunch");
    expect(bulkItemLabel(bare)).toBe("Missed lunch");
  });

  it("counts what goes together, and only from two open items", () => {
    const change = item({ type: "meal_deviation" });
    expect(severalCount([item(), change])).toBe(0);
    expect(severalCount([item(), item({ status: "resolved" })])).toBe(0);
    expect(severalCount([item(), item({ status: "acknowledged" }), change])).toBe(2);
  });
});

describe("bulk resolve by day", () => {
  const meal = (localDate: string | null, mealName: string, hour: string | null) =>
    item({
      id: `${localDate}-${mealName}`,
      details: {
        ...(localDate ? { localDate } : {}),
        mealName,
        ...(hour ? { windowEndsAt: `${localDate}T${hour}:00.000Z` } : {}),
      },
    });

  it("a skip has no planned time: it goes last in its day and reads as skipped", () => {
    const skip = (type: BulkItem["type"], details: BulkItem["details"]) =>
      item({ id: type, type, details, summary: "Skipped workout" });
    const [day] = bulkDays([
      skip("skipped_meal", { localDate: "2026-10-15", mealName: "Breakfast" }),
      skip("skipped_workout", { localDate: "2026-10-15" }),
      meal("2026-10-15", "Dinner", "16:30"),
      meal("2026-10-15", "Lunch", "08:30"),
    ]);
    expect(bulkRowTitle(day!.items[2]!)).toBe("Breakfast skipped");
    expect(bulkDayLine(day!.items)).toBe(
      "Lunch, Dinner not logged · Breakfast skipped · Skipped workout",
    );
  });

  it("groups by day, oldest first, each day in planned order; no date goes last", () => {
    const days = bulkDays([
      meal(null, "Snack", null),
      meal("2026-10-16", "Dinner", "16:30"),
      meal("2026-10-16", "Tea", null),
      meal("2026-10-16", "Breakfast", "04:30"),
      meal("2026-10-15", "Lunch", "08:30"),
    ]);
    expect(
      days.map((day) => [day.label, day.items.map((entry) => entry.details?.mealName)]),
    ).toEqual([
      ["Thu 15 Oct", ["Lunch"]],
      ["Fri 16 Oct", ["Breakfast", "Dinner", "Tea"]],
      ["No date", ["Snack"]],
    ]);
  });

  it("says a day in one line, meals together", () => {
    expect(
      bulkDayLine([
        meal("2026-10-15", "Breakfast", null),
        item({ type: "missed_workout", details: { localDate: "2026-10-15" }, summary: "Missed workout" }),
        meal("2026-10-15", "Lunch", null),
        item({ type: "meal_logged_later", details: { mealName: "Snack" } }),
      ]),
    ).toBe("Breakfast, Lunch not logged · Missed workout · Snack logged later");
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
