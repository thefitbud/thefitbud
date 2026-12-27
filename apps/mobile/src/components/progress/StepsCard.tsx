import { View } from "react-native";
import type { StepsRangeResponse } from "@fitbud/contracts";
import { formatNumber } from "@fitbud/core";
import { weekdayShort } from "../../lib/dates";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { Card } from "../Card";
import { SectionTitle } from "../Mast";
import { Text } from "../Text";

/** The last seven days of synced steps against the daily target. */
export function StepsCard({ steps }: { steps: StepsRangeResponse }) {
  const styles = useStyles();
  const latest = steps.days[steps.days.length - 1]!;
  const top = Math.max(steps.target, ...steps.days.map((day) => day.steps));
  return (
    <Card>
      <SectionTitle title="Daily steps" right={`Target ${formatNumber(steps.target)}`} first />
      <View style={styles.stepBars}>
        {steps.days.map((day) => (
          <View
            key={day.localDate}
            style={styles.stepDay}
            accessible
            accessibilityLabel={`${weekdayShort("", day.localDate)}: ${formatNumber(day.steps)} steps`}
          >
            <View style={styles.stepTrack}>
              <View
                style={[
                  styles.stepFill,
                  day.steps >= steps.target ? styles.stepMet : null,
                  { height: `${Math.max(4, (day.steps / top) * 100)}%` },
                ]}
              />
            </View>
            <Text variant="caption">{weekdayShort("", day.localDate).slice(0, 1)}</Text>
          </View>
        ))}
      </View>
      <Text variant="caption" style={styles.stepLine}>
        {`${weekdayShort("", latest.localDate)} · ${formatNumber(latest.steps)} steps`}
      </Text>
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  stepBars: { flexDirection: "row", gap: 8 },
  stepDay: { alignItems: "center", flex: 1, gap: 5 },
  stepTrack: {
    backgroundColor: t.colors.fill,
    borderRadius: 7,
    height: 74,
    justifyContent: "flex-end",
    overflow: "hidden",
    width: "100%",
  },
  stepFill: { backgroundColor: t.colors.track, borderRadius: 7 },
  stepMet: { backgroundColor: t.colors.tickDone },
  stepLine: { marginTop: 11 },
}));
