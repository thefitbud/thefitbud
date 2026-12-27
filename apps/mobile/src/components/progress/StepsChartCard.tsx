import { useState } from "react";
import { Pressable, View, type GestureResponderEvent } from "react-native";
import Svg, { Line } from "react-native-svg";
import type { StepsDay } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { weekdayShort } from "../../lib/dates";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { Card } from "../Card";
import { LinkButton } from "../LinkButton";
import { SegmentedControl } from "../SegmentedControl";
import { Text } from "../Text";
import {
  STEPS_RANGES,
  dayAt,
  hasSavedSteps,
  openingDay,
  stepsChartDays,
  stepsDayText,
  stepsText,
  type StepsRangeId,
} from "./stepsChartModel";
import { shortDate } from "./strengthModel";

/** The tallest bar. */
const BAR_HEIGHT = 112;
/** Room over the tallest bar, so the chosen day's column shows behind it. */
const HEADROOM = 8;
/** Room under the bars for the mark on the chosen day. */
const MARK_ROOM = 6;
/** A saved day always leaves a mark, also at 0; a missing day leaves none. */
const MIN_BAR = 3;

/** One bar a day against the target. The chosen day is written out underneath. */
export function StepsChartCard({
  days: saved,
  target,
  today,
  onOpenSteps,
}: {
  /** Saved days only, as the server sends them. */
  days: readonly StepsDay[];
  target: number;
  today: string;
  onOpenSteps?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [pickedRange, setPickedRange] = useState<StepsRangeId | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [width, setWidth] = useState(0);

  // A week by default; the month when the week holds nothing to draw. A chart
  // that opened on the month stays there when a sync fills the week.
  const weekHasSteps = hasSavedSteps(stepsChartDays(saved, today, "1w"));
  const [openedOnMonth] = useState(!weekHasSteps);
  const range: StepsRangeId = pickedRange ?? (openedOnMonth || !weekHasSteps ? "1m" : "1w");
  const days = stepsChartDays(saved, today, range);
  const pickedIndex = days.findIndex((day) => day.localDate === pickedDate);
  const chosenIndex = pickedIndex >= 0 ? pickedIndex : openingDay(days);
  const chosen = days[chosenIndex]!;
  const top = Math.max(target, ...days.map((day) => day.steps ?? 0));
  const month = range === "1m";

  function choose(index: number) {
    setPickedDate(days[Math.min(days.length - 1, Math.max(0, index))]!.localDate);
  }

  function onTap(event: GestureResponderEvent) {
    // The browser's click event has offsetX where the phone's has locationX.
    const at = event.nativeEvent as { locationX?: number; offsetX?: number };
    const index = dayAt(at.locationX ?? at.offsetX ?? NaN, width, days.length);
    if (index != null) choose(index);
  }

  return (
    <Card testID="steps-chart-card">
      <View style={styles.head}>
        <View style={styles.titles}>
          <Text variant="headline" accessibilityRole="header">
            Daily steps
          </Text>
          <Text variant="caption">{`Target ${formatNumber(target)}`}</Text>
        </View>
        <View style={styles.range}>
          <SegmentedControl
            options={STEPS_RANGES.map(({ id, label }) => ({ id, label }))}
            value={range}
            onChange={setPickedRange}
          />
        </View>
      </View>
      <Pressable
        testID="steps-chart"
        accessibilityRole="adjustable"
        accessibilityLabel={`Daily steps, target ${formatNumber(target)}`}
        accessibilityValue={{
          text: `${formatCivilDate(chosen.localDate)}, ${stepsText(chosen.steps)}`,
        }}
        accessibilityActions={[
          { name: "increment", label: "Next day" },
          { name: "decrement", label: "Previous day" },
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "increment") choose(chosenIndex + 1);
          if (event.nativeEvent.actionName === "decrement") choose(chosenIndex - 1);
        }}
        // Taken and ignored: VoiceOver's double tap would otherwise land as a
        // touch in the middle of the chart and move the chosen day.
        onAccessibilityTap={() => undefined}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onPress={onTap}
      >
        {/* Touches belong to the chart itself, so their x is always the chart's. */}
        <View style={styles.untouchable}>
          <View style={styles.plot}>
            {days.map((day, index) => (
              <View
                key={day.localDate}
                testID={`steps-day-${day.localDate}`}
                style={[
                  styles.column,
                  month ? styles.columnMonth : null,
                  index === chosenIndex ? styles.columnChosen : null,
                ]}
              >
                {day.steps != null ? (
                  <View
                    testID={`steps-bar-${day.localDate}`}
                    style={[
                      styles.bar,
                      month ? styles.barMonth : null,
                      day.steps >= target ? styles.barMet : null,
                      { height: Math.max(MIN_BAR, (day.steps / top) * BAR_HEIGHT) },
                    ]}
                  />
                ) : null}
                {index === chosenIndex ? <View style={styles.mark} /> : null}
              </View>
            ))}
            {/* SVG, because iOS draws no dashed border on one side only. */}
            <View
              testID="steps-target-line"
              style={[styles.target, { bottom: MARK_ROOM + (target / top) * BAR_HEIGHT - 1 }]}
            >
              <Svg width="100%" height={2}>
                <Line
                  x1="0"
                  x2="100%"
                  y1={1}
                  y2={1}
                  stroke={colors.ink}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              </Svg>
            </View>
          </View>
          {month ? (
            <View style={styles.ends}>
              <Text variant="caption">{shortDate(days[0]!.localDate)}</Text>
              <Text variant="caption">{shortDate(today)}</Text>
            </View>
          ) : (
            <View style={styles.letters}>
              {days.map((day, index) => (
                <Text
                  key={day.localDate}
                  variant="caption"
                  tone={index === chosenIndex ? "ink" : undefined}
                  style={styles.letter}
                >
                  {weekdayShort("", day.localDate).slice(0, 1)}
                </Text>
              ))}
            </View>
          )}
        </View>
      </Pressable>
      <View style={styles.foot}>
        <Text variant="bodyStrong" style={styles.chosen} testID="steps-chosen-day">
          {stepsDayText(chosen)}
        </Text>
        {onOpenSteps ? (
          <LinkButton label="Steps" arrow accessibilityLabel="Open Steps" onPress={onOpenSteps} />
        ) : null}
      </View>
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  head: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "space-between",
    marginBottom: 14,
  },
  titles: { flexShrink: 1, gap: 2 },
  range: { width: 124 },
  untouchable: { pointerEvents: "none" },
  plot: { flexDirection: "row", height: HEADROOM + BAR_HEIGHT + MARK_ROOM },
  column: {
    borderRadius: 7,
    flex: 1,
    justifyContent: "flex-end",
    minWidth: 0,
    paddingBottom: MARK_ROOM,
    paddingHorizontal: 4,
  },
  columnMonth: { borderRadius: 3, paddingHorizontal: 1.5 },
  columnChosen: { backgroundColor: t.colors.fill2 },
  mark: {
    backgroundColor: t.colors.ink,
    borderRadius: 2,
    bottom: 0,
    height: 3,
    left: 0,
    position: "absolute",
    right: 0,
  },
  bar: { backgroundColor: t.colors.track, borderRadius: 6 },
  barMonth: { borderRadius: 2 },
  barMet: { backgroundColor: t.colors.tickDone },
  target: { height: 2, left: 0, position: "absolute", right: 0 },
  letters: { flexDirection: "row", marginTop: 6 },
  letter: { flex: 1, textAlign: "center" },
  ends: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  foot: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
  },
  chosen: { flex: 1, minWidth: 0 },
}));
