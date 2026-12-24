import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { addDaysToLocalDate, formatCivilDate, labelFor } from "@fitbud/core";
import { FitText as Text } from "./FitText.js";
import { themes, type Theme } from "./theme.js";

export type DateNavigatorDay = {
  localDate: string;
  weekdayLabel: string;
  dayLabel: string;
  state: "done" | "partial" | "due" | "open" | "rest" | "future" | "unknown";
};

type Props = {
  days: DateNavigatorDay[];
  selectedDate: string;
  todayDate: string;
  onSelect: (localDate: string) => void;
  onToday: () => void;
  /** Hosts with their own way back to today (a past-day banner) pass false. */
  showTodayPill?: boolean;
  /** Draws a day's mark instead of the state dot (the Workout tab's icons). */
  renderMark?: (day: DateNavigatorDay, selected: boolean) => ReactNode;
  /**
   * The host's theme (`useTheme()`), so the strip follows a screen that opted
   * in to dark (D-W12-12). Light when omitted.
   */
  theme?: Theme;
};

/**
 * The dot under a day (TR-06a/c/d): green when the day is done, grey when it
 * is planned. The colour is never the only signal: every state is also in the
 * day's spoken label. Rest and unknown days have no dot, as in the mocks.
 */
export function dotColor(
  state: DateNavigatorDay["state"],
  colors: Theme["colors"] = themes.light.colors,
): string {
  switch (state) {
    case "done":
      return colors.tickDone;
    case "partial":
      return colors.tickDone;
    case "due":
      // Planned today, nothing logged yet: neutral, never the partial colour
      // (D-W6-10).
      return colors.ink3;
    case "open":
      return colors.crit;
    case "future":
    case "rest":
    case "unknown":
      return "transparent";
  }
}

/**
 * Spoken day state from `labelFor("week_day_state")` (D-W7-13). The strip's
 * `open` is the server's `missed`. `unknown` is not a server state, so it has
 * no shared label: it is the fixed phrase the web strip also speaks.
 */
function stateLabel(state: DateNavigatorDay["state"]): string {
  switch (state) {
    case "open":
      return labelFor("week_day_state", "missed");
    case "unknown":
      return "State not known";
    default:
      return labelFor("week_day_state", state);
  }
}

/** "21 – 27 Dec 2026", or "28 Dec – 3 Jan 2027" across a month end. */
export function weekRangeLabel(first: string, last: string): string {
  const short = (localDate: string) => formatCivilDate(localDate).split(" ").slice(1);
  const [fromDay, fromMonth] = short(first);
  const [toDay, toMonth] = short(last);
  const from = fromMonth === toMonth ? fromDay : `${fromDay} ${fromMonth}`;
  return `${from} – ${toDay} ${toMonth} ${last.slice(0, 4)}`;
}

/**
 * The mark under a day. Shape carries the state as well as colour: a filled
 * dot is done, a ring is partial or still to do, a bar is missed. A day the
 * server has not described draws nothing.
 */
function DayMark({
  state,
  colors,
  selected,
}: {
  state: DateNavigatorDay["state"];
  colors: Theme["colors"];
  selected: boolean;
}) {
  const own = dotColor(state, colors);
  const color = selected && own !== "transparent" ? colors.dayMark : own;
  const shape: ViewStyle =
    state === "partial" || state === "due"
      ? { borderColor: color, borderRadius: 4, borderWidth: 1.5, height: 7, width: 7 }
      : state === "open"
        ? { backgroundColor: color, borderRadius: 2, height: 3, width: 9 }
        : { backgroundColor: color, borderRadius: 3, height: 6, width: 6 };
  return (
    <View style={markSlot}>
      <View style={shape} />
    </View>
  );
}

const markSlot: ViewStyle = { alignItems: "center", height: 16, justifyContent: "center" };

/**
 * The week strip in the header block: the week's dates with previous and next
 * controls, seven day cells, and "Today" when the day shown is another one.
 * Each cell's spoken name is its full date and state.
 */
export function DateNavigator({
  days,
  selectedDate,
  todayDate,
  onSelect,
  onToday,
  showTodayPill: allowTodayPill = true,
  renderMark,
  theme = themes.light,
}: Props) {
  const showTodayPill = allowTodayPill && selectedDate !== todayDate;
  const styles = stylesFor(theme);
  const first = days[0]?.localDate;
  const last = days[days.length - 1]?.localDate;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.weekNav}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous week"
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 4 }}
            onPress={() => onSelect(addDaysToLocalDate(selectedDate, -7))}
            style={styles.chevron}
          >
            <Text style={styles.chevronGlyph} accessibilityElementsHidden importantForAccessibility="no">{"‹"}</Text>
          </Pressable>
          <Text style={styles.range}>
            {first && last ? weekRangeLabel(first, last) : ""}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next week"
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 8 }}
            onPress={() => onSelect(addDaysToLocalDate(selectedDate, 7))}
            style={styles.chevron}
          >
            <Text style={styles.chevronGlyph} accessibilityElementsHidden importantForAccessibility="no">{"›"}</Text>
          </Pressable>
        </View>
        {showTodayPill ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go to today"
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
            onPress={onToday}
            style={styles.todayLink}
          >
            <Text style={styles.todayLinkText}>Today</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.stripRow}>
        {days.map((day) => {
          const selected = day.localDate === selectedDate;
          const isToday = day.localDate === todayDate;
          return (
            <Pressable
              key={day.localDate}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              aria-current={selected ? "date" : undefined}
              accessibilityLabel={`${formatCivilDate(day.localDate)}, ${stateLabel(day.state)}`}
              onPress={() => onSelect(day.localDate)}
              style={[styles.day, selected ? styles.daySelected : null]}
            >
              <Text
                style={[styles.weekday, selected ? styles.onSelected : null]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
              >
                {day.weekdayLabel}
              </Text>
              <Text
                style={[
                  styles.dayNum,
                  isToday ? styles.dayNumToday : null,
                  selected ? styles.onSelected : null,
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {day.dayLabel}
              </Text>
              {renderMark ? (
                <View style={markSlot}>{renderMark(day, selected)}</View>
              ) : (
                <DayMark state={day.state} colors={theme.colors} selected={selected} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const cache = new Map<Theme, ReturnType<typeof buildStyles>>();

function stylesFor(theme: Theme) {
  let styles = cache.get(theme);
  if (!styles) {
    styles = buildStyles(theme);
    cache.set(theme, styles);
  }
  return styles;
}

function buildStyles({ colors, radii }: Theme) {
  return StyleSheet.create({
    wrap: {
      marginTop: 4,
    },
    header: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      minHeight: 32,
    },
    weekNav: {
      alignItems: "center",
      flexDirection: "row",
      marginLeft: -8,
    },
    chevron: {
      alignItems: "center",
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    chevronGlyph: {
      color: colors.brandInk,
      fontSize: 21,
      lineHeight: 24,
    },
    range: {
      color: colors.brandInk,
      fontSize: 13,
      fontWeight: "600",
      lineHeight: 18,
    },
    todayLink: {
      height: 32,
      justifyContent: "center",
    },
    todayLinkText: {
      color: colors.brandInk,
      fontSize: 13,
      fontWeight: "600",
      lineHeight: 18,
    },
    // Runs 6 pt past the header block's gutter each side so seven cells keep
    // a 44 pt target on a 360 pt screen.
    stripRow: {
      flexDirection: "row",
      gap: 3,
      marginHorizontal: -8,
      marginTop: 2,
    },
    day: {
      alignItems: "center",
      borderRadius: radii.day,
      flex: 1,
      minHeight: 64,
      paddingVertical: 6,
    },
    daySelected: {
      backgroundColor: colors.day,
    },
    weekday: {
      color: colors.ink3,
      fontSize: 12,
      fontWeight: "500",
      lineHeight: 16,
    },
    dayNum: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "700",
      lineHeight: 22,
    },
    dayNumToday: {
      color: colors.brandInk,
    },
    onSelected: {
      color: colors.onDay,
    },
  });
}
