/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { StrengthWeekCount } from "@fitbud/contracts";
import { SameDays } from "./StrengthPanel";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

afterEach(cleanup);

const week = (
  weekStart: string,
  count: number,
  planned: number,
  same: [number, number],
): StrengthWeekCount => ({
  weekStart,
  count,
  planned,
  sameDays: { count: same[0], planned: same[1] },
});

describe("SameDays", () => {
  const weeks = [
    week("2026-09-28", 3, 3, [2, 2]),
    week("2026-10-05", 2, 3, [1, 2]),
    week("2026-10-12", 1, 3, [1, 1]),
  ];

  it("sets the current week so far beside earlier weeks over the same days", () => {
    render(<SameDays weeks={weeks} elapsedDays={3} today="2026-10-14" />);
    expect(screen.getByText("Same days of each week · Mon–Wed")).toBeTruthy();
    const rows = within(screen.getByRole("list"))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(rows).toEqual([
      "1 of 1This week so far",
      "1 of 2Week of 5 Oct",
      "2 of 2Week of 28 Sep",
    ]);
  });

  it("names a single day on a Monday", () => {
    render(<SameDays weeks={weeks} elapsedDays={1} today="2026-10-12" />);
    expect(screen.getByText("Same days of each week · Mon")).toBeTruthy();
  });

  it("shows nothing without at least two weeks to compare", () => {
    const { container } = render(
      <SameDays weeks={weeks.slice(-1)} elapsedDays={3} today="2026-10-14" />,
    );
    expect(container.textContent).toBe("");
  });
});
