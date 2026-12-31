import type { ReactNode } from "react";
import { View } from "react-native";
import { formatCivilDate } from "@fitbud/core";
import { Card } from "../../components/Card";
import { SectionTitle } from "../../components/Mast";
import { Sparkline } from "../../components/Sparkline";
import { Text } from "../../components/Text";
import { Ticks } from "../../components/Ticks";
import { createThemedStyles } from "../../providers/ThemeProvider";
import type { ReviewMeasureTile, ReviewRatingTile, ReviewTextRow } from "../checkinReviewRows";
import { signedDelta } from "./savedReview";

/** The week's numbers and picked answers, one row each. Changes stay neutral. */
export function NumbersCard({
  measures,
  ratings,
  answers,
  workouts,
}: {
  measures: readonly ReviewMeasureTile[];
  ratings: readonly ReviewRatingTile[];
  /** Picked answers (choices, yes or no, plain numbers), not written ones. */
  answers: readonly ReviewTextRow[];
  workouts: { done: number; total: number };
}) {
  const styles = useStyles();
  const rows: { key: string; node: ReactNode }[] = [
    ...measures.map((item) => ({
      key: item.fieldId,
      node: (
        <View style={styles.measure}>
          <View style={styles.copy}>
            <Text variant="subhead">{item.label}</Text>
            <Text variant="numberMd">{`${item.value} ${item.unit}`}</Text>
            {item.since ? (
              <Text variant="caption">
                {`${signedDelta(item.since.delta)} since ${formatCivilDate(
                  item.since.previousObservedAt.slice(0, 10),
                )}`}
              </Text>
            ) : null}
          </View>
          <Sparkline values={item.series} height={34} style={styles.spark} />
        </View>
      ),
    })),
    ...ratings.map((item) => ({
      key: item.fieldId,
      node: (
        <View style={styles.stack}>
          <View style={styles.pair}>
            <Text variant="body" style={styles.copy}>
              {item.label}
            </Text>
            <Text variant="bodyStrong">{`${item.value} of 5`}</Text>
          </View>
          <Ticks done={item.value} total={5} tone="brand" />
        </View>
      ),
    })),
    ...answers.map((item) => ({
      key: item.fieldId,
      node: (
        <View style={styles.pair}>
          <Text variant="body" style={styles.copy}>
            {item.label}
          </Text>
          <Text variant="bodyStrong" style={styles.value}>
            {item.text}
          </Text>
        </View>
      ),
    })),
    {
      key: "workouts",
      node: (
        <View style={styles.stack}>
          <View style={styles.pair}>
            <Text variant="body" style={styles.copy}>
              Workouts
            </Text>
            <Text variant="bodyStrong">
              {workouts.total > 0 ? `${workouts.done} of ${workouts.total}` : "None planned"}
            </Text>
          </View>
          <Ticks done={workouts.done} total={workouts.total} />
        </View>
      ),
    },
  ];
  return (
    <Card>
      <SectionTitle first title="This week" />
      {rows.map((row, index) => (
        <View key={row.key} style={[styles.row, index > 0 ? styles.rule : null]}>
          {row.node}
        </View>
      ))}
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: { paddingVertical: 11 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  measure: { alignItems: "center", flexDirection: "row", gap: 12 },
  stack: { gap: 7 },
  pair: { flexDirection: "row", gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  value: { flexShrink: 1, textAlign: "right" },
  spark: { width: 88 },
}));
