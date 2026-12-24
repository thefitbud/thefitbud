import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkinDueText, isCheckinPastDue, localToday } from "./checkinDue";

// Dates outside the current year show it, so pin "now".
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T06:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("next check-in wording", () => {
  const today = "2026-12-24";
  it("never shows a past day as the next check-in", () => {
    expect(checkinDueText("2026-11-20", today)).toBe("Due since Fri 20 Nov");
    expect(checkinDueText("2026-12-23", today)).toBe("Due since Wed 23 Dec");
    expect(isCheckinPastDue("2026-12-23", today)).toBe(true);
    expect(isCheckinPastDue(today, today)).toBe(false);
  });
  it("names today, tomorrow and later days", () => {
    expect(checkinDueText(today, today)).toBe("Today");
    expect(checkinDueText("2026-12-25", today)).toBe("Tomorrow");
    expect(checkinDueText("2026-12-28", today)).toBe("Mon 28 Dec");
  });
  it("reads the local civil day", () => {
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });
});
