/**
 * Each day button says its state out loud (BT13, D-W4-16).
 *
 * The strip used to show the state only as a dot colour. These tests read
 * the accessible name react-native-web exposes (`aria-label`), which is what
 * a screen reader announces. The native branch is not exercised here
 * (D-W4-17).
 */
import { describe, expect, it, vi } from "vitest";
import { formatCivilDate, labelFor } from "@fitbud/core";
import {
  DateNavigator,
  themes,
  type DateNavigatorDay,
} from "@fitbud/ui-mobile";
import { fireEvent, render, screen } from "../test/render";

const STATES = ["done", "partial", "due", "open", "rest", "future", "unknown"] as const;

/** `open` is the server's missed state; `unknown` has no shared label. */
function spokenState(state: DateNavigatorDay["state"]): string {
  if (state === "open") return labelFor("week_day_state", "missed");
  if (state === "unknown") return "State not known";
  return labelFor("week_day_state", state);
}

function day(state: DateNavigatorDay["state"], index: number): DateNavigatorDay {
  return {
    localDate: `2026-10-${12 + index}`,
    weekdayLabel: "Wed",
    dayLabel: String(12 + index),
    state,
  };
}

describe("DateNavigator accessible names", () => {
  it.each(STATES)("says %s in that day's accessible name", (state) => {
    const index = STATES.indexOf(state);
    render(
      <DateNavigator
        days={[day(state, index)]}
        selectedDate="2026-10-12"
        todayDate="2026-10-14"
        onSelect={() => {}}
        onToday={() => {}}
      />,
    );
    const spoken = `${formatCivilDate(`2026-10-${12 + index}`)}, ${spokenState(state)}`;
    expect(screen.getByRole("button", { name: spoken })).toBeTruthy();
    expect(spoken).not.toContain(`2026-10-${12 + index}`);
  });
});

/** react-native-web writes a hex colour inline as `rgba(r, g, b, 1.00)`. */
function rgba(hex: string): string {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 1.00)`;
}

/** The day's mark: a filled dot, or a ring for partial and to do. */
function dotColourOf(button: HTMLElement): string {
  for (const node of button.querySelectorAll("div")) {
    const { backgroundColor, borderColor, borderTopColor } = (node as HTMLElement).style;
    const colour = backgroundColor || borderColor || borderTopColor;
    if (colour) return colour;
  }
  return "";
}

describe("DateNavigator dot colours", () => {
  it("draws a day still to do in neutral grey, never the partial colour (D-W6-10)", () => {
    render(
      <DateNavigator
        days={[day("due", 0), day("partial", 1)]}
        selectedDate="2026-10-14"
        todayDate="2026-10-15"
        onSelect={() => {}}
        onToday={() => {}}
      />,
    );
    const due = dotColourOf(
      screen.getByRole("button", {
        name: `${formatCivilDate("2026-10-12")}, ${labelFor("week_day_state", "due")}`,
      }),
    );
    const partial = dotColourOf(
      screen.getByRole("button", {
        name: `${formatCivilDate("2026-10-13")}, ${labelFor("week_day_state", "partial")}`,
      }),
    );
    expect(due).toBe(rgba(themes.light.colors.ink3));
    // Green is for a finished day only (owner, 31 Dec 2026).
    expect(partial).toBe(rgba(themes.light.colors.brand));
    expect(due).not.toBe(partial);
  });

  it.each(["due", "partial", "rest", "unknown"] as const)(
    "marks today in coral while it is still open (%s)",
    (state) => {
      const strip = (selectedDate: string) => (
        <DateNavigator
          days={[day(state, 0), day("done", 1)]}
          selectedDate={selectedDate}
          todayDate="2026-10-12"
          onSelect={() => {}}
          onToday={() => {}}
        />
      );
      const view = render(strip("2026-10-13"));
      const today = () => screen.getByRole("button", { name: /^Mon 12 Oct/ });
      expect(dotColourOf(today())).toBe(rgba(themes.light.colors.coral));
      view.rerender(strip("2026-10-12"));
      expect(dotColourOf(today())).toBe(rgba(themes.light.colors.dayLive));
    },
  );

  it("turns today green once it is done, with no coral left", () => {
    const strip = (state: DateNavigatorDay["state"]) => (
      <DateNavigator
        days={[day(state, 0), day("done", 1)]}
        selectedDate="2026-10-13"
        todayDate="2026-10-12"
        onSelect={() => {}}
        onToday={() => {}}
        calm
      />
    );
    const view = render(strip("partial"));
    view.rerender(strip("done"));
    expect(dotColourOf(screen.getByRole("button", { name: /^Mon 12 Oct/ }))).toBe(
      rgba(themes.light.colors.tickDone),
    );
  });
});

describe("DateNavigator strip (Z10-20, frame 04)", () => {
  const props = {
    days: [day("done", 0), day("partial", 1)],
    todayDate: "2026-10-12",
    onToday: () => {},
  };

  it("moves a week with the chevrons", () => {
    const onSelect = vi.fn();
    render(<DateNavigator {...props} selectedDate="2026-10-12" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(onSelect).toHaveBeenLastCalledWith("2026-10-19");
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(onSelect).toHaveBeenLastCalledWith("2026-10-05");
  });

  it("draws the short weekday over each date; the date is in the spoken label", () => {
    render(
      <DateNavigator
        {...props}
        selectedDate="2026-10-13"
        onSelect={() => {}}
        showTodayPill={false}
      />,
    );
    expect(screen.queryByText("Today")).toBeNull();
    // day("done", 0) is 12 Oct, today; its weekday label is "Wed" in the fixture.
    expect(
      screen.getByRole("button", { name: /^Mon 12 Oct, Done$/ }),
    ).toBeTruthy();
    expect(screen.getAllByText("Wed").length).toBe(2);
  });

  it("follows the host's theme (dark)", () => {
    render(
      <DateNavigator
        {...props}
        selectedDate="2026-10-13"
        onSelect={() => {}}
        theme={themes.dark}
      />,
    );
    const done = dotColourOf(
      screen.getByRole("button", { name: /^Mon 12 Oct, Done$/ }),
    );
    expect(done).toBe(rgba(themes.dark.colors.tickDone));
  });

  it("hides its own Today pill when the host has another way back", () => {
    render(
      <DateNavigator
        {...props}
        selectedDate="2026-10-13"
        onSelect={() => {}}
        showTodayPill={false}
      />,
    );
    expect(screen.queryByRole("button", { name: "Go to today" })).toBeNull();
  });
});
