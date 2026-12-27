import { describe, expect, it } from "vitest";
import type { AttentionGroup, AttentionItem } from "./attentionIssueLine";
import { attentionReasons } from "./attentionReasons";

const TODAY = "2026-12-26";
let n = 0;
const item = (over: Partial<AttentionItem>): AttentionItem =>
  ({
    id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    type: "overdue_meal",
    severity: "critical",
    status: "active",
    ageMinutes: 60,
    summary: "Overdue meal",
    details: null,
    ...over,
  }) as AttentionItem;
const group = (items: AttentionItem[], lastLoggedOn?: string | null): AttentionGroup =>
  ({
    relationshipId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    traineeDisplayName: "Rohan Mehta",
    items,
    lastLoggedOn,
  }) as AttentionGroup;
const texts = (g: AttentionGroup) => attentionReasons(g, TODAY).map((r) => `${r.tone}: ${r.text}`);

describe("attentionReasons (D-WEB-19)", () => {
  it("counts open items per kind, critical first, and leaves noted ones out", () => {
    expect(
      texts(
        group([
          item({ type: "overdue_checkin", severity: "attention" }),
          ...Array.from({ length: 10 }, () => item({ ageMinutes: 90 })),
          item({ type: "missed_workout", summary: "Missed workout" }),
          item({ type: "missed_workout", status: "acknowledged" }),
        ]),
      ),
    ).toEqual(["critical: Workout missed", "critical: 10 meals missed", "attention: Check-in overdue"]);
  });

  it("puts the half of the week on screen first and keeps the rest (D-WEB-33)", () => {
    const g = group([
      item({ type: "missed_workout", summary: "Missed workout" }),
      item({ type: "overdue_checkin", severity: "attention" }),
      item({ summary: "Missed dinner" }),
    ]);
    expect(attentionReasons(g, TODAY, "meal").map((r) => r.text)).toEqual([
      "Dinner missed",
      "Workout missed",
      "Check-in overdue",
    ]);
    expect(attentionReasons(g, TODAY, "workout")[0]?.text).toBe("Workout missed");
  });

  it("names a single meal when the API does", () => {
    expect(texts(group([item({ summary: "Missed dinner" })]))).toEqual(["critical: Dinner missed"]);
    expect(
      texts(group([item({ type: "skipped_meal", severity: "attention", details: { mealName: "Lunch" } })])),
    ).toEqual(["attention: Lunch skipped"]);
    expect(texts(group([item({ summary: "Required meal still unlogged" })]))).toEqual([
      "critical: Meal missed",
    ]);
  });

  it("says a client went quiet only from the third day", () => {
    const one = [item({})];
    expect(texts(group(one, "2026-12-24"))).toHaveLength(1);
    expect(texts(group(one, "2026-12-23"))).toContain("neutral: No logs for 3 days");
    expect(texts(group(one, null))).toContain("neutral: Nothing logged yet");
  });
});
