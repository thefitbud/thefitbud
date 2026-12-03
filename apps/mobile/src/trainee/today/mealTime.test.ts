import { describe, expect, it } from "vitest";
import { mealTimeLabel } from "./mealTime";

const midnight = "2026-12-02T18:30:00.000Z"; // 00:00 on 3 Dec in Asia/Kolkata

function meal(localTime?: string | null) {
  return { windowStartsAt: midnight, prescription: { localTime } };
}

describe("mealTimeLabel", () => {
  it("formats the planned time, not the midnight window start", () => {
    expect(mealTimeLabel(meal("08:00"))).toBe("8:00 am");
    expect(mealTimeLabel(meal("13:30"))).toBe("1:30 pm");
    expect(mealTimeLabel(meal("20:30"))).toBe("8:30 pm");
  });

  it("returns null when there is no localTime", () => {
    expect(mealTimeLabel(meal(undefined))).toBeNull();
    expect(mealTimeLabel(meal(null))).toBeNull();
    expect(mealTimeLabel(meal(""))).toBeNull();
  });

  it("distinct times on a shared midnight window never read 12:00 am", () => {
    const labels = ["08:00", "13:30", "17:00", "20:30"].map((t) =>
      mealTimeLabel(meal(t)),
    );
    expect(new Set(labels).size).toBe(4);
    expect(labels).not.toContain("12:00 am");
  });
});
