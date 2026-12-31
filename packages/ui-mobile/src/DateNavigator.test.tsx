import { isValidElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatCivilDate, labelFor } from "@fitbud/core";
import type { DateNavigatorDay } from "./DateNavigator.js";
import { mobileLightColors } from "./palette.js";

vi.mock("react-native", () => ({
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    flatten: (style: unknown) => style,
  },
  Platform: {
    select: (options: { default?: string }) => options.default,
  },
  View: () => null,
  Pressable: () => null,
  ScrollView: () => null,
  Text: () => null,
}));

const { DateNavigator, dayMarkColor } = await import("./DateNavigator.js");

const STATES = [
  "done",
  "partial",
  "due",
  "open",
  "rest",
  "future",
  "unknown",
] as const satisfies readonly DateNavigatorDay["state"][];

function accessibilityLabels(node: ReactNode): string[] {
  if (
    node == null ||
    typeof node === "boolean" ||
    typeof node === "string" ||
    typeof node === "number"
  ) {
    return [];
  }
  if (Array.isArray(node)) return node.flatMap(accessibilityLabels);
  if (!isValidElement(node)) return [];
  const props = node.props as {
    accessibilityLabel?: unknown;
    children?: ReactNode;
  };
  const own =
    typeof props.accessibilityLabel === "string" ? [props.accessibilityLabel] : [];
  return [...own, ...accessibilityLabels(props.children)];
}

function day(state: DateNavigatorDay["state"], index: number): DateNavigatorDay {
  return {
    localDate: `2026-10-${String(12 + index).padStart(2, "0")}`,
    weekdayLabel: "Wed",
    dayLabel: String(12 + index),
    state,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-10T08:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DateNavigator spoken day labels", () => {
  it("says a civil date and labelFor text, never a raw state or ISO date", () => {
    const days = STATES.map((state, index) => day(state, index));
    const labels = accessibilityLabels(
      DateNavigator({
        days,
        selectedDate: "2026-10-14",
        todayDate: "2026-10-12",
        onSelect: () => {},
        onToday: () => {},
      }),
    );
    expect(labels).toContain("Go to today");
    // The week chevrons are controls, not days (Z10-20).
    expect(labels).toContain("Previous week");
    expect(labels).toContain("Next week");
    const dayLabels = labels.filter(
      (label) =>
        label !== "Go to today" &&
        label !== "Previous week" &&
        label !== "Next week",
    );
    expect(dayLabels).toEqual([
      "Mon 12 Oct, Done",
      "Tue 13 Oct, Partial",
      "Wed 14 Oct, To do",
      "Thu 15 Oct, Missed",
      "Fri 16 Oct, Rest",
      "Sat 17 Oct, Upcoming",
      "Sun 18 Oct, State not known",
    ]);
    for (const [index, state] of STATES.entries()) {
      const date = days[index]!.localDate;
      expect(dayLabels[index]).toBe(
        `${formatCivilDate(date)}, ${
          state === "open"
            ? labelFor("week_day_state", "missed")
            : state === "unknown"
              ? "State not known"
              : labelFor("week_day_state", state)
        }`,
      );
      expect(dayLabels[index]).not.toContain(date);
    }
  });
});

/** The day cells on the element tree: spoken name and flattened style. */
function dayCells(node: ReactNode): Array<{ label: string; style: Record<string, unknown> }> {
  if (Array.isArray(node)) return node.flatMap(dayCells);
  if (!isValidElement(node)) return [];
  const props = node.props as {
    accessibilityLabel?: string;
    accessibilityState?: { selected?: boolean };
    style?: unknown;
    children?: ReactNode;
  };
  if (props.accessibilityState && typeof props.accessibilityLabel === "string") {
    const styles = (Array.isArray(props.style) ? props.style : [props.style]).filter(Boolean);
    return [{ label: props.accessibilityLabel, style: Object.assign({}, ...styles) }];
  }
  return dayCells(props.children);
}

describe("DateNavigator selected day", () => {
  it("fills only the selected day, whether or not it is today", async () => {
    const { themes } = await import("./theme.js");
    for (const selectedDate of ["2026-10-12", "2026-10-13"]) {
      const cells = dayCells(
        DateNavigator({
          days: [day("done", 0), day("done", 1), day("future", 2)],
          selectedDate,
          todayDate: "2026-10-12",
          onSelect: () => {},
          onToday: () => {},
        }),
      );
      const filled = cells.filter((cell) => cell.style.backgroundColor);
      expect(filled.map((cell) => cell.label)).toEqual([`${formatCivilDate(selectedDate)}, Done`]);
      expect(filled[0]!.style.backgroundColor).toBe(themes.light.colors.day);
    }
  });
});

describe("the mark under a day", () => {
  const colors = mobileLightColors;
  const mark = (state: DateNavigatorDay["state"], today: boolean) =>
    dayMarkColor(state, { today, selected: false, colors });

  it("is coral only today, and only while something is open", () => {
    expect(STATES.filter((state) => mark(state, true) === colors.coral)).toEqual([
      "partial",
      "due",
      "future",
    ]);
    expect(STATES.filter((state) => mark(state, false) === colors.coral)).toEqual([]);
  });

  it("is green only when done and red only when missed", () => {
    for (const today of [true, false]) {
      expect(STATES.filter((state) => mark(state, today) === colors.tickDone)).toEqual(["done"]);
      expect(STATES.filter((state) => mark(state, today) === colors.crit)).toEqual(["open"]);
    }
  });
});
