import { describe, expect, it } from "vitest";
import { dateTicks } from "./MetricLineChart";

/** One pixel a day keeps the sums readable. */
const at = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000 - 20_454; // 1 Jan 2026 is 0
const day = (n: number) => new Date((20_454 + n) * 86_400_000).toISOString().slice(0, 10);

describe("dateTicks", () => {
  it("leaves the end dates room, as they are written inward from the edge", () => {
    expect(dateTicks([0, 95, 120, 215, 235, 340].map(day), at, 90).map(at)).toEqual([
      0, 120, 215, 340,
    ]);
  });

  it("always keeps the first and the last", () => {
    expect(dateTicks([0, 20, 40].map(day), at, 90).map(at)).toEqual([0, 40]);
    expect(dateTicks([day(7)], at)).toEqual([day(7)]);
  });
});
