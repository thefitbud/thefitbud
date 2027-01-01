import { describe, expect, it } from "vitest";
import type { StepsDay } from "@fitbud/contracts";
import {
  dayAt,
  hasSavedSteps,
  openingDay,
  stepsChartDays,
  stepsDayText,
  stepsText,
} from "./stepsChartModel";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const TODAY = "2026-12-27";
const saved = (localDate: string, steps: number): StepsDay => ({
  localDate,
  steps,
  source: "apple_health",
  syncedAt: "2026-12-27T06:00:00.000Z",
});

describe("stepsChartDays", () => {
  it("is every day of the range ending today, oldest first", () => {
    const week = stepsChartDays([], TODAY, "1w").map((day) => day.localDate);
    expect(week).toHaveLength(7);
    expect([week[0], week[6]]).toEqual(["2026-12-21", TODAY]);
    const month = stepsChartDays([], TODAY, "1m").map((day) => day.localDate);
    expect(month).toHaveLength(30);
    expect([month[0], month[29]]).toEqual(["2026-11-28", TODAY]);
  });

  it("keeps a missing day apart from a day saved as 0, and drops days outside", () => {
    const days = stepsChartDays(
      [saved("2026-12-20", 9000), saved("2026-12-25", 0), saved("2026-12-26", 7006)],
      TODAY,
      "1w",
    );
    expect(days.map((day) => day.steps)).toEqual([null, null, null, null, 0, 7006, null]);
  });
});

describe("openingDay", () => {
  const open = (...steps: Array<number | null>) =>
    openingDay(steps.map((value, i) => ({ localDate: `2026-12-0${i + 1}`, steps: value })));
  it("is the newest day with steps", () => {
    expect(open(4000, 5000, 0, null)).toBe(1);
  });
  it("falls back to the newest saved day, then to today", () => {
    expect(open(null, 0, null)).toBe(1);
    expect(open(null, null, null)).toBe(2);
  });
});

describe("dayAt", () => {
  it("picks the day the tap falls on, and the end days past the edges", () => {
    expect(dayAt(0, 300, 30)).toBe(0);
    expect(dayAt(154, 300, 30)).toBe(15);
    expect(dayAt(300, 300, 30)).toBe(29);
    expect(dayAt(-4, 300, 30)).toBe(0);
  });
  it("picks none for a press without a place, or before the chart is measured", () => {
    expect(dayAt(NaN, 300, 30)).toBeNull();
    expect(dayAt(20, 0, 30)).toBeNull();
  });
});

describe("wording", () => {
  it("names the day and its steps", () => {
    expect(stepsDayText({ localDate: "2026-12-23", steps: 8240 })).toBe("Wed 23 Dec · 8,240 steps");
    expect(stepsDayText({ localDate: "2026-12-24", steps: null })).toBe(
      "Thu 24 Dec · No steps for this day",
    );
    expect(stepsText(0)).toBe("0 steps");
    expect(stepsText(1)).toBe("1 step");
  });
  it("knows a range with nothing saved", () => {
    expect(hasSavedSteps([{ localDate: TODAY, steps: null }])).toBe(false);
    expect(hasSavedSteps([{ localDate: TODAY, steps: 0 }])).toBe(true);
  });
});
