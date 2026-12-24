import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import type { StrengthExercise } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { BottomSheet } from "../../components/BottomSheet";
import { DarkCard } from "../../components/DarkCard";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { TrendChart } from "../../components/MeasurementTrend";
import { Sparkline } from "../../components/Sparkline";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { chartSeries, sessionsText, shortDate, topSetText } from "./strengthModel";

/** Every lift with logged sets in the last 12 weeks; one opens to its chart and sessions. */
export function ExerciseProgressSheet({
  visible,
  exercises,
  onDismiss,
}: {
  visible: boolean;
  exercises: readonly StrengthExercise[];
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [openId, setOpenId] = useState<string | null>(null);
  // Always opens on the list, whichever exercise was read last.
  useEffect(() => {
    if (visible) setOpenId(null);
  }, [visible]);
  const open = exercises.find((exercise) => exercise.exerciseId === openId) ?? null;
  return (
    <BottomSheet
      visible={visible}
      title={open ? open.name : "Exercise progress"}
      subtitle="Last 12 weeks"
      onDismiss={onDismiss}
    >
      {open ? (
        <ExerciseDetail exercise={open} onBack={() => setOpenId(null)} />
      ) : (
        exercises.map((exercise, index) => {
          const last = exercise.points[exercise.points.length - 1];
          const line = [
            sessionsText(exercise.sessions),
            last ? `last ${topSetText(last, exercise.chartBy)}` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Pressable
              key={exercise.exerciseId}
              accessibilityRole="button"
              accessibilityLabel={`${exercise.name}, ${line}`}
              onPress={() => setOpenId(exercise.exerciseId)}
              style={({ pressed }) => [
                styles.row,
                index > 0 ? styles.rule : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <View style={styles.copy}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {exercise.name}
                </Text>
                <Text variant="caption">{line}</Text>
              </View>
              <Sparkline
                values={chartSeries(exercise).map((point) => point.value)}
                style={styles.spark}
              />
              <Glyph name="next" size={18} color={colors.ink3} />
            </Pressable>
          );
        })
      )}
    </BottomSheet>
  );
}

function ExerciseDetail({
  exercise,
  onBack,
}: {
  exercise: StrengthExercise;
  onBack: () => void;
}) {
  const styles = useStyles();
  const sessions = [...exercise.points].reverse();
  const [latest, previous] = sessions;
  const series = chartSeries(exercise);
  return (
    <View style={styles.detail}>
      <LinkButton label="‹ All exercises" accessibilityLabel="All exercises" onPress={onBack} />
      {latest ? (
        <DarkCard style={styles.lead}>
          <Text variant="caption" tone="heroSub">
            {`Best set · ${formatCivilDate(latest.localDate)}`}
          </Text>
          <Text variant="title" tone="heroFg">
            {topSetText(latest, exercise.chartBy)}
          </Text>
          <Text variant="caption" tone="heroSub">
            {previous
              ? `Previous · ${topSetText(previous, exercise.chartBy)} on ${formatCivilDate(previous.localDate)}`
              : `${formatNumber(latest.totalReps)} reps in all`}
          </Text>
        </DarkCard>
      ) : null}
      {series.length >= 2 ? (
        <View>
          <Text variant="caption">
            {exercise.chartBy === "reps" ? "Most reps in one set" : "Heaviest set, kg"}
          </Text>
          <TrendChart series={series} label={`${exercise.name} trend`} />
        </View>
      ) : null}
      <View>
        <View style={styles.tableRow}>
          <Text variant="caption" style={styles.when}>
            Session
          </Text>
          <Text variant="caption" style={styles.top}>
            Best set
          </Text>
          <Text variant="caption" style={styles.reps}>
            Total reps
          </Text>
        </View>
        {sessions.map((point) => (
          <View
            key={point.localDate}
            style={[styles.tableRow, styles.rule]}
            accessible
            accessibilityLabel={`${formatCivilDate(point.localDate)}: ${topSetText(point, exercise.chartBy)}, ${point.totalReps} reps in all`}
          >
            <Text variant="body" style={styles.when}>
              {shortDate(point.localDate)}
            </Text>
            <Text variant="bodyStrong" style={styles.top}>
              {topSetText(point, exercise.chartBy)}
            </Text>
            <Text variant="body" style={styles.reps}>
              {formatNumber(point.totalReps)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 62,
    paddingVertical: 10,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  spark: { width: 70 },
  detail: { gap: 14 },
  lead: { gap: 3 },
  tableRow: { alignItems: "center", flexDirection: "row", gap: 10, minHeight: 44 },
  when: { flex: 2 },
  top: { flex: 4 },
  reps: { flex: 2, fontVariant: ["tabular-nums"], textAlign: "right" },
}));
