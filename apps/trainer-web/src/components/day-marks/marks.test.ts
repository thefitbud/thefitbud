import { describe, expect, it } from "vitest";
import type { WeekDay } from "@fitbud/contracts";
import { daysTotal, mealsMark, trackSentence, workoutMark } from "./marks";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const TODAY = "2026-12-26";
const day = (over: Partial<WeekDay>): WeekDay => ({
  date: "2026-12-22",
  state: "rest",
  mealsLogged: 0,
  mealsAssigned: 0,
  mealSlots: [],
  ...over,
});

describe("day marks (D-WEB-18)", () => {
  it.each([
    [{ state: "done" }, "done", "Completed"],
    [{ state: "done", workoutSkipped: true }, "skipped", "Skipped"],
    [{ state: "partial" }, "partial", "Started, not finished"],
    [{ state: "missed" }, "missed", "Missed"],
    [{ state: "due", date: TODAY }, "open", "Not logged yet"],
    [{ state: "future", date: "2026-12-27" }, "later", "Planned"],
    [{ state: "rest" }, "none", "Rest day"],
  ] as const)("workout %o is %s", (over, kind, label) => {
    expect(workoutMark(day(over as Partial<WeekDay>), TODAY)).toMatchObject({ kind, label });
  });

  it("never shows a meal logged as skipped as eaten", () => {
    const all = { mealsAssigned: 4, mealsLogged: 4, mealSlots: Array(4).fill("logged") };
    expect(mealsMark(day(all), TODAY)).toMatchObject({ kind: "done", label: "4 of 4 meals" });
    expect(mealsMark(day({ ...all, mealsSkipped: 1 }), TODAY)).toMatchObject({
      kind: "partial",
      count: "3/4",
      label: "3 of 4 meals, 1 skipped",
    });
    expect(mealsMark(day({ ...all, mealsSkipped: 4 }), TODAY).kind).toBe("skipped");
  });

  it("tells an open today from a missed day", () => {
    const none = { mealsAssigned: 2, mealsLogged: 0 };
    expect(
      mealsMark(day({ ...none, date: TODAY, mealSlots: ["later", "later"] }), TODAY).kind,
    ).toBe("open");
    expect(
      mealsMark(day({ ...none, date: TODAY, mealSlots: ["missed", "later"] }), TODAY).kind,
    ).toBe("missed");
    expect(mealsMark(day({ ...none, mealSlots: ["missed", "missed"] }), TODAY).kind).toBe("missed");
  });

  it("counts only what was due, so an open day is not held against the client", () => {
    const days = [
      day({ date: "2026-12-24", state: "done", mealsAssigned: 2, mealsLogged: 2, mealSlots: ["logged", "logged"] }),
      day({ date: "2026-12-25", state: "missed", mealsAssigned: 2, mealsLogged: 1, mealSlots: ["logged", "missed"] }),
      day({ date: TODAY, state: "due", mealsAssigned: 2, mealsLogged: 1, mealSlots: ["logged", "later"] }),
    ];
    expect(daysTotal("workouts", days, TODAY)).toEqual({ done: 1, of: 2 });
    expect(daysTotal("meals", days, TODAY)).toEqual({ done: 4, of: 5 });
    expect(trackSentence("workouts", days, TODAY)).toBe(
      "Workouts: 1 of 2 workout days done; missed Fri 25 Dec; today still open",
    );
  });
});
