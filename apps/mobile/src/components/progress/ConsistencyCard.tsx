import { View } from "react-native";
import type { StrengthReadModel } from "@fitbud/contracts";
import { startOfWeekMonday } from "../../lib/dates";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { DarkCard } from "../DarkCard";
import { Text } from "../Text";
import { consistencyWeeks, weekSpan } from "./strengthModel";

/** Four weeks side by side, this week in coral and spelled out underneath. */
export function ConsistencyCard({
  weeks,
  today,
  showThisWeek = true,
  wrapDates = false,
}: {
  weeks: StrengthReadModel["workoutsPerWeek"];
  today: string;
  /** False where the page already has its own "This week". */
  showThisWeek?: boolean;
  /** Large text takes a second line for the week's date instead of cutting it. */
  wrapDates?: boolean;
}) {
  const styles = useStyles();
  const thisWeek = startOfWeekMonday(today);
  const shown = consistencyWeeks(weeks, thisWeek);
  const current = shown.find((week) => week.current);
  const anyPlanned = shown.some((week) => week.planned > 0);
  return (
    <DarkCard>
      <Text variant="headline" tone="heroFg" accessibilityRole="header">
        Training consistency
      </Text>
      <Text variant="caption" tone="heroSub">
        {anyPlanned ? "Workouts finished each week" : "No workouts planned in the last 4 weeks"}
      </Text>
      {anyPlanned ? (
        <View style={styles.weeks}>
          {shown.map((week) => (
            <View
              key={week.weekStart}
              style={[styles.week, wrapDates ? styles.weekWrap : null]}
              accessible
              accessibilityLabel={
                week.planned > 0
                  ? `Week of ${week.label}: ${week.count} of ${week.planned} workouts finished`
                  : `Week of ${week.label}: no workouts planned`
              }
            >
              <Text variant="caption" tone="heroSub" numberOfLines={wrapDates ? 2 : 1}>
                {week.label}
              </Text>
              <View style={styles.bar}>
                {week.planned > 0 && week.count > 0 ? (
                  <View
                    style={[
                      styles.fill,
                      week.current ? styles.fillNow : null,
                      { width: `${Math.min(1, week.count / week.planned) * 100}%` },
                    ]}
                  />
                ) : null}
              </View>
              <Text variant="numberSm" tone="heroFg">
                {week.planned > 0 ? `${week.count}/${week.planned}` : "–"}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {showThisWeek && current && current.planned > 0 ? (
        <View style={styles.now}>
          <Text variant="caption" tone="heroSub">
            {`This week · ${weekSpan(current.weekStart)}`}
          </Text>
          <Text variant="bodyStrong" tone="heroFg">
            {`${current.count} of ${current.planned} workouts finished`}
          </Text>
        </View>
      ) : null}
    </DarkCard>
  );
}

/** The hairline and empty bars are the panel's own text colour at 16% and 20%. */
const useStyles = createThemedStyles((t) => ({
  weeks: { flexDirection: "row", gap: 9, marginTop: 14 },
  week: { flex: 1, minWidth: 0 },
  /** Keeps the bars level when only some dates wrap. */
  weekWrap: { justifyContent: "flex-end" },
  bar: {
    backgroundColor: `${t.colors.heroFg}33`,
    borderRadius: 4,
    height: 6,
    marginBottom: 5,
    marginTop: 7,
    overflow: "hidden",
  },
  fill: { backgroundColor: t.colors.heroSub, borderRadius: 4, height: "100%" },
  fillNow: { backgroundColor: t.colors.coral },
  now: {
    borderTopColor: `${t.colors.heroFg}29`,
    borderTopWidth: 1,
    gap: 2,
    marginTop: 14,
    paddingTop: 12,
  },
}));
