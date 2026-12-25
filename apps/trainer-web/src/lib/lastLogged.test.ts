import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lastLoggedText, quietSinceText } from "./lastLogged";

// Dates outside the current year show it, so pin "now".
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T06:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const TODAY = "2026-11-24";

describe("last logged", () => {
  it.each([
    [undefined, null],
    [null, "Nothing logged yet"],
    ["2026-11-25", "Logged today"],
    ["2026-11-24", "Logged today"],
    ["2026-11-23", "Logged yesterday"],
    ["2026-11-20", "Last logged Fri 20 Nov"],
  ])("Clients list: %s reads %s", (value, text) => {
    expect(lastLoggedText(value, TODAY)).toBe(text);
  });

  it.each([
    [undefined, null],
    [null, "nothing logged yet"],
    ["2026-11-24", null],
    ["2026-11-22", null],
    ["2026-11-21", "nothing logged since Sat 21 Nov"],
  ])("attention row: %s reads %s", (value, text) => {
    expect(quietSinceText(value, TODAY)).toBe(text);
  });
});
