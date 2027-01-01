import { describe, expect, it } from "vitest";
import type { AttentionGroup, AttentionItem } from "./attentionIssueLine";
import {
  formatOpenFor,
  leadItem,
  oldestOpenMinutes,
  openForLine,
  openForSentence,
} from "./attentionRow";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

const item = (id: string, over: Partial<AttentionItem>): AttentionItem => ({
  id,
  type: "overdue_meal",
  severity: "attention",
  status: "active",
  ageMinutes: 10,
  summary: "Required meal still unlogged",
  ...over,
});
const group = (items: AttentionItem[]): AttentionGroup => ({
  relationshipId: "778a793a-d04e-44bc-b7aa-187f70573275",
  traineeDisplayName: "Farhan Qureshi",
  items,
});

describe("attention rows", () => {
  it("names the critical item first, then the newest, like the review panel", () => {
    expect(
      leadItem(
        group([
          item("old", { ageMinutes: 900 }),
          item("crit-old", { severity: "critical", ageMinutes: 800 }),
          item("crit-new", { severity: "critical", ageMinutes: 400 }),
          item("new", { ageMinutes: 5 }),
        ]),
      )?.id,
    ).toBe("crit-new");
  });

  it("skips noted items while something is still un-noted", () => {
    expect(
      leadItem(
        group([
          item("noted", {
            status: "acknowledged",
            severity: "critical",
            ageMinutes: 1,
          }),
          item("open", { ageMinutes: 50 }),
        ]),
      )?.id,
    ).toBe("open");
  });

  it("shows the oldest open item's age", () => {
    expect(
      oldestOpenMinutes(
        group([
          item("a", { ageMinutes: 30 }),
          item("b", { ageMinutes: 300 }),
          item("c", { ageMinutes: 9000, status: "acknowledged" }),
        ]),
      ),
    ).toBe(300);
  });

  it("uses one style for every age and a date from a week on", () => {
    const now = new Date(2026, 11, 24, 12, 0);
    expect(formatOpenFor(0, now)).toBe("0 min");
    expect(formatOpenFor(59, now)).toBe("59 min");
    expect(formatOpenFor(60, now)).toBe("1 h");
    expect(formatOpenFor(23 * 60 + 40, now)).toBe("1 day");
    expect(formatOpenFor(6 * 24 * 60, now)).toBe("6 days");
    expect(formatOpenFor(36 * 24 * 60, now)).toBe("since Wed 18 Nov");
    expect(openForSentence(120, now)).toBe("open for 2 h");
    expect(openForSentence(36 * 24 * 60, now)).toBe("open since Wed 18 Nov");
  });

  it("says one item's age as a line of its own", () => {
    const now = new Date(2026, 11, 24, 12, 0).getTime();
    const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    expect(openForLine(ago(5), now)).toBe("Open for 5 min");
    expect(openForLine(ago(2 * 24 * 60), now)).toBe("Open for 2 days");
    expect(openForLine(ago(36 * 24 * 60), now)).toBe("Open since Wed 18 Nov");
    // A time it cannot read, or one in the future, never shows a negative age.
    expect(openForLine("", now)).toBe("Open for 0 min");
    expect(openForLine(ago(-30), now)).toBe("Open for 0 min");
  });
});
