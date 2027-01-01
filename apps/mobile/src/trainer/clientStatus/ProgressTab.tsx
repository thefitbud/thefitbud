import { useState } from "react";
import { View } from "react-native";
import type {
  MeasurementType,
  ProgressSummary,
  StepsRangeResponse,
  StrengthReadModel,
} from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { ListRow } from "../../components/ListRow";
import { SectionTitle } from "../../components/Mast";
import { MeasurementTrendCard } from "../../components/MeasurementTrend";
import { ConsistencyCard } from "../../components/progress/ConsistencyCard";
import { ExerciseProgressSheet } from "../../components/progress/ExerciseProgressSheet";
import { StepsCard } from "../../components/progress/StepsCard";
import { exercisesLoggedText } from "../../components/progress/strengthModel";
import { Text } from "../../components/Text";
import { localDateInTimezone } from "../../lib/dates";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { ProgressPhotos } from "./ProgressPhotos";
import { SectionFailed, SectionLoading } from "./SectionState";
import { useClientRead } from "./useClientRead";
import { layout } from "../../components/pagePadding";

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
                  ? exercisesLoggedText(lifts.length)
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

const useStyles = createThemedStyles(() => ({
  stack: { gap: layout.block },
  center: { textAlign: "center" },
}));
