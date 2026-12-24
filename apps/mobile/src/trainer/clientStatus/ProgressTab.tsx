import { useState } from "react";
import { View } from "react-native";
import type {
  MeasurementType,
  ProgressSummary,
  StepsRangeResponse,
  StrengthReadModel,
} from "@fitbud/contracts";
import { formatNumber } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Card } from "../../components/Card";
import { DarkCard } from "../../components/DarkCard";
import { Glyph } from "../../components/Glyph";
import { ListRow } from "../../components/ListRow";
import { SectionTitle } from "../../components/Mast";
import { MeasurementTrendCard } from "../../components/MeasurementTrend";
import { Text } from "../../components/Text";
import { localDateInTimezone, startOfWeekMonday, weekdayShort } from "../../lib/dates";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { ExerciseProgressSheet } from "./ExerciseProgressSheet";
import { ProgressPhotos } from "./ProgressPhotos";
import { SectionFailed, SectionLoading } from "./SectionState";
import { consistencyWeeks, weekSpan } from "./strengthModel";
import { useClientRead } from "./useClientRead";

/** Progress: finished workouts by week, the lifts, body measurements, steps and photos. */
export function ProgressTab({
  relationshipId,
  progress,
  first,
  zone,
  startedAt,
  refreshKey,
}: {
  relationshipId: string;
  progress: ProgressSummary;
  first: string;
  /** The client's time zone. */
  zone: string;
  startedAt: string | null;
  refreshKey: number;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const [metric, setMetric] = useState<MeasurementType>("body_weight_kg");
  const [liftsOpen, setLiftsOpen] = useState(false);
  const today = localDateInTimezone(zone);
  const strength = useClientRead<StrengthReadModel>({
    cacheKey: `trainer:client:${relationshipId}:strength`,
    where: "client-progress.strength",
    refreshKey,
    read: () => api.getStrength(relationshipId, { range: "12w" }),
  });
  const steps = useClientRead<StepsRangeResponse>({
    cacheKey: `trainer:client:${relationshipId}:steps`,
    where: "client-progress.steps",
    refreshKey,
    read: () => api.getClientSteps(relationshipId, "7d"),
  });
  const lifts = strength.data?.exercises ?? [];
  const lead = lifts[0];

  return (
    <View style={styles.stack} testID="client-progress">
      {strength.data ? (
        <>
          <ConsistencyCard weeks={strength.data.workoutsPerWeek} today={today} />
          <Card flush>
            <ListRow
              icon={(color) => <Glyph name="lift" size={18} color={color} />}
              title="Exercise progress"
              subtitle={
                lead
                  ? `${lifts.length} ${lifts.length === 1 ? "exercise" : "exercises"} logged · last 12 weeks`
                  : "No sets logged with weights or reps yet"
              }
              onPress={lead ? () => setLiftsOpen(true) : undefined}
            />
          </Card>
        </>
      ) : strength.status === "failed" ? (
        <SectionFailed text="Couldn't load the workouts." onRetry={strength.retry} />
      ) : (
        <SectionLoading label="Training consistency" lines={4} />
      )}

      <View>
        <SectionTitle title="Measurements" />
        <MeasurementTrendCard
          measurements={progress.measurements}
          metric={metric}
          onMetricChange={setMetric}
          timeZone={zone}
          today={today}
          started={startedAt ? { at: startedAt, label: "Coaching started" } : undefined}
        />
      </View>

      {steps.data && steps.data.days.length > 0 ? <StepsCard steps={steps.data} /> : null}
      <ProgressPhotos media={progress.media} zone={zone} />
      <ExerciseProgressSheet
        visible={liftsOpen}
        exercises={lifts}
        onDismiss={() => setLiftsOpen(false)}
      />
      {progress.measurements.length === 0 && !lead && strength.data ? (
        <Text variant="caption" style={styles.center}>
          {`${first}'s progress fills in as workouts and measurements are logged.`}
        </Text>
      ) : null}
    </View>
  );
}

/** Four weeks side by side, this week in coral and spelled out underneath. */
function ConsistencyCard({
  weeks,
  today,
}: {
  weeks: StrengthReadModel["workoutsPerWeek"];
  today: string;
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
              style={styles.week}
              accessible
              accessibilityLabel={
                week.planned > 0
                  ? `Week of ${week.label}: ${week.count} of ${week.planned} workouts finished`
                  : `Week of ${week.label}: no workouts planned`
              }
            >
              <Text variant="caption" tone="heroSub" numberOfLines={1}>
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
      {current && current.planned > 0 ? (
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

/** The last seven days of synced steps against the daily target. */
function StepsCard({ steps }: { steps: StepsRangeResponse }) {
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
  stack: { gap: 12 },
  center: { textAlign: "center" },
  weeks: { flexDirection: "row", gap: 9, marginTop: 14 },
  week: { flex: 1, minWidth: 0 },
  bar: {
    backgroundColor: "rgba(255,255,255,.2)",
    borderRadius: 4,
    height: 6,
    marginBottom: 5,
    marginTop: 7,
    overflow: "hidden",
  },
  fill: { backgroundColor: t.colors.heroSub, borderRadius: 4, height: "100%" },
  fillNow: { backgroundColor: t.colors.coral },
  now: {
    borderTopColor: "rgba(255,255,255,.16)",
    borderTopWidth: 1,
    gap: 2,
    marginTop: 14,
    paddingTop: 12,
  },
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
