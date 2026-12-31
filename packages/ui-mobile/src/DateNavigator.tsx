import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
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
  /** The phone asks for reduced motion: today's ring closes at once. */
  calm?: boolean;
};

/**
 * The dot under a day (TR-06a/c/d): green only when the day is done, red when
 * something was missed, neutral otherwise. The colour is never the only
 * signal: the shape differs and every state is in the day's spoken label.
 * Rest and unknown days have no dot, as in the mocks. Today, while it is still
 * open, is coral instead (`dayMarkColor`).
 */
export function dotColor(
  state: DateNavigatorDay["state"],
  colors: Theme["colors"] = themes.light.colors,
): string {
  switch (state) {
    case "done":
      return colors.tickDone;
    case "partial":
      return colors.brand;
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

/** Still open today: nothing more to say yet than "this is now". */
function isLive(state: DateNavigatorDay["state"], today: boolean): boolean {
  return today && state !== "done" && state !== "open";
}

/** A mark's colour with today and the selected day taken into account. */
export function dayMarkColor(
  state: DateNavigatorDay["state"],
  { today, selected, colors }: { today: boolean; selected: boolean; colors: Theme["colors"] },
): string {
  if (isLive(state, today)) return selected ? colors.dayLive : colors.coral;
  const own = dotColor(state, colors);
  if (!selected || own === "transparent") return own;
  if (state === "done") return colors.dayMark;
  return state === "open" ? colors.dayMissed : colors.onDay;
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

const CLOSE_MS = 420;

/**
 * The mark under a day. Shape carries the state as well as colour: a filled
 * dot is done, a ring is not finished, a bar is missed. Today is an open coral
 * ring, like the one in the logo, until its last thing is logged: then the
 * ring closes into the green dot in front of the person who logged it.
 */
function DayMark({
  state,
  colors,
  selected,
  today,
  calm,
}: {
  state: DateNavigatorDay["state"];
  colors: Theme["colors"];
  selected: boolean;
  today: boolean;
  calm: boolean;
}) {
  const live = isLive(state, today);
  const closed = useRef(new Animated.Value(1)).current;
  const [closing, setClosing] = useState(false);
  const before = useRef({ live, state });
  // Before the paint, so the finished dot never shows for a frame first.
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { live, state };
    if (calm || state !== "done" || !was.live || was.state === "unknown") return;
    closed.setValue(0);
    setClosing(true);
    const run = Animated.timing(closed, {
      toValue: 1,
      duration: CLOSE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    });
    run.start(({ finished }) => {
      if (finished) setClosing(false);
    });
    return () => {
      run.stop();
      setClosing(false);
    };
  }, [calm, closed, live, state]);

  const color = dayMarkColor(state, { today, selected, colors });
  const ring = (ringColor: string): ViewStyle => ({
    borderColor: ringColor,
    borderRadius: 5,
    borderWidth: today ? 2 : 1.5,
    height: today ? 9 : 7,
    width: today ? 9 : 7,
  });
  if (closing) {
    return (
      <View style={markSlot}>
        <Animated.View
          style={[
            ring(selected ? colors.dayLive : colors.coral),
            { opacity: closed.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), position: "absolute" },
          ]}
        />
        <Animated.View
          style={{
            backgroundColor: color,
            borderRadius: 4,
            height: 7,
            transform: [{ scale: closed }],
            width: 7,
          }}
        />
      </View>
    );
  }
  const shape: ViewStyle =
    live || state === "partial" || state === "due"
      ? ring(color)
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
  calm = false,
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
                style={[
                  styles.weekday,
                  isToday ? styles.weekdayToday : null,
                  selected ? styles.onSelected : null,
                ]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
              >
                {day.weekdayLabel}
              </Text>
              <Text
                style={[styles.dayNum, selected ? styles.onSelected : null]}
                maxFontSizeMultiplier={1.3}
              >
                {day.dayLabel}
              </Text>
              {renderMark ? (
                <View style={markSlot}>{renderMark(day, selected)}</View>
              ) : (
                <DayMark
                  state={day.state}
                  colors={theme.colors}
                  selected={selected}
                  today={isToday}
                  calm={calm}
                />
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
    // Says which day is today once its ring has closed.
    weekdayToday: {
      color: colors.ink,
      fontWeight: "700",
    },
    dayNum: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "700",
      lineHeight: 22,
    },
    onSelected: {
      color: colors.onDay,
    },
  });
}
