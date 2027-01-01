import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CoachNoteCard } from "../components/CoachNoteCard";
import { Glyph } from "../components/Glyph";
import { HeaderBack } from "../components/HeaderBack";
import { Mast, SectionTitle } from "../components/Mast";
import { StatRow } from "../components/StatRow";
import { Text } from "../components/Text";
import { userFacingMessage } from "@fitbud/api-client";
import type { WorkoutAssignment } from "@fitbud/contracts";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { OverflowMenu } from "../components/OverflowMenu";
import { Screen } from "../components/Screen";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { localDateInTimezone } from "../lib/dates";
import { estimateDurationMinutesFromDay } from "./workoutDuration";
import { assignmentDayEyebrow } from "./workoutDisplay";

type Props = {
  assignmentId: string;
  onBack: () => void;
  onStart?: (assignment: WorkoutAssignment) => void;
  startLoading?: boolean;
  coachName?: string;
  onAskCoach?: (assignment: WorkoutAssignment) => void;
};

function totalSets(day: WorkoutAssignment["workoutDay"]): number {
  return day.exercises.reduce((n, ex) => n + ex.setTargets.length, 0);
}

function formatRepsLabel(
  exercise: WorkoutAssignment["workoutDay"]["exercises"][number],
): string {
  const sets = exercise.setTargets.length;
  const first = exercise.setTargets[0];
  if (first?.reps == null) return `${sets} ${sets === 1 ? "set" : "sets"}`;
  const reps = first.reps;
  const name = exercise.name.toLowerCase();
  if (name.includes("each leg") || name.includes("per leg")) {
    return `${sets} × ${reps} each leg`;
  }
  return `${sets} × ${reps}`;
}

function loadChip(
  exercise: WorkoutAssignment["workoutDay"]["exercises"][number],
): string | null {
  const first = exercise.setTargets[0];
  const load = first?.loadLabel?.trim();
  if (load) return load;
  if (exercise.setTargets.length > 0) return "Bodyweight";
  return null;
}

function restLabel(
  exercise: WorkoutAssignment["workoutDay"]["exercises"][number],
): string | null {
  const first = exercise.setTargets[0];
  const rest = first?.restSeconds;
  if (rest == null || rest <= 0) return null;
  return `Rest ${rest} s`;
}

function canStartWorkout(assignment: WorkoutAssignment): boolean {
  return (
    assignment.status === "assigned" ||
    assignment.status === "missed" ||
    assignment.status === "in_progress" ||
    assignment.status === "paused"
  );
}

function startButtonLabel(assignment: WorkoutAssignment): string {
  if (
    assignment.status === "in_progress" ||
    assignment.status === "paused"
  ) {
    return "Continue workout";
  }
  return "Start workout";
}

/**
 * Opts the whole screen in (MFX-1): the hooks below read the theme above
 * `<Screen v3>`, so the scope has to wrap the component, not just `Screen`.
 */
export function WorkoutOverviewScreen(props: Props) {
  return (
    <ThemeScope scheme="system">
      <WorkoutOverviewBody {...props} />
    </ThemeScope>
  );
}

function WorkoutOverviewBody({
  assignmentId,
  onBack,
  onStart,
  startLoading = false,
  coachName = "Your coach",
  onAskCoach,
}: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const { api, me } = useAuth();
  const [assignment, setAssignment] = useState<WorkoutAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const timeZone = me?.timezone ?? "UTC";
  const today = localDateInTimezone(timeZone);

  const load = useCallback(async () => {
    setError(null);
    try {
      const value = await api.getWorkoutAssignment(assignmentId);
      setAssignment(value);
      setOffline(false);
    } catch (err) {
      setOffline(true);
      setError(
        userFacingMessage(err, { fallback: "Couldn't load workout. Pull to try again." }),
      );
    } finally {
      setLoading(false);
    }
  }, [api, assignmentId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const duration = useMemo(
    () =>
      assignment != null
        ? estimateDurationMinutesFromDay(assignment.workoutDay)
        : null,
    [assignment],
  );

  const exerciseCount = assignment?.workoutDay.exercises.length ?? 0;
  const setCount =
    assignment != null ? totalSets(assignment.workoutDay) : 0;

  const dateEyebrow =
    assignment != null
      ? assignmentDayEyebrow(assignment, timeZone, today)
      : null;

  // The bottom bar always stands: Start or Continue when the day can be
  // logged, otherwise the way back to the week.
  const showStart =
    assignment != null && onStart != null && canStartWorkout(assignment);
  const showFooterBar = assignment != null && onStart != null;

  const menuItems =
    assignment && onAskCoach
      ? [
          {
            id: "ask",
            label: "Ask coach",
            onSelect: () => onAskCoach(assignment),
          },
        ]
      : [];

  const footer = showFooterBar ? (
    showStart ? (
      <Button
        arrow
        label={startButtonLabel(assignment!)}
        loading={startLoading}
        onPress={() => onStart!(assignment!)}
      />
    ) : (
      <Button
        label="Back to week"
        accessibilityLabel="Back to workout week"
        variant="tint"
        onPress={onBack}
      />
    )
  ) : null;

  return (
    <View style={styles.root}>
      <Screen
        v3
        chrome="app"
        title="Workout"
        mast={
          <Mast
            title={assignment?.workoutDayName ?? "Workout"}
            subtitle={dateEyebrow}
            leading={
              <HeaderBack
                label="Workout"
                accessibilityLabel="Back to workout"
                onPress={onBack}
              />
            }
            actions={
              menuItems.length > 0 ? (
                <OverflowMenu label="Workout day options" items={menuItems} />
              ) : null
            }
          />
        }
        refreshing={refreshing}
        onRefresh={() => {
          void onRefresh();
        }}
        footer={footer}
      >
        {error ? <ErrorBanner message={error} /> : null}
        {offline ? (
          <Text variant="caption" style={styles.offline}>
            Saved on phone · Not sent yet
          </Text>
        ) : null}
        {loading && !assignment ? (
          <Text variant="caption">Loading workout…</Text>
        ) : null}

        {assignment ? (
          <View style={styles.stack}>
            <Card>
              <StatRow
                items={[
                  {
                    label: "Time",
                    value: duration != null ? `~${duration}` : "—",
                    unit: duration != null ? " min" : "",
                  },
                  {
                    label: exerciseCount === 1 ? "Exercise" : "Exercises",
                    value: String(exerciseCount),
                  },
                  { label: setCount === 1 ? "Set" : "Sets", value: String(setCount) },
                ]}
              />
            </Card>

            {assignment.workoutDay.instructions?.trim() ? (
              // First name only, as on every screen, whatever the caller passes (Z12-23 → Z12-44).
              <CoachNoteCard
                coachName={coachName.trim().split(/\s+/)[0] || "Your coach"}
                note={assignment.workoutDay.instructions.trim()}
              />
            ) : null}

            <SectionTitle stacked title="Exercises" right={`${exerciseCount} planned`} />
            <View style={styles.list}>
              {assignment.workoutDay.exercises.map((exercise, index) => {
                const note = exercise.instructions?.trim();
                const facts = [
                  formatRepsLabel(exercise),
                  loadChip(exercise),
                  restLabel(exercise),
                ].filter(Boolean);
                return (
                  <Card key={exercise.id} style={styles.exercise}>
                    <View style={styles.number}>
                      <Text variant="bodyStrong" tone="brandInk">
                        {String(index + 1).padStart(2, "0")}
                      </Text>
                    </View>
                    <View style={styles.copy}>
                      <Text variant="bodyStrong">{exercise.name}</Text>
                      <Text variant="caption">{facts.join(" · ")}</Text>
                      {note ? (
                        <View style={styles.note}>
                          <Glyph name="note" size={15} color={theme.colors.brandInk} />
                          <Text variant="caption" tone="brandInk" style={styles.copy}>
                            {note}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </Card>
                );
              })}
            </View>
          </View>
        ) : null}
      </Screen>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  root: { flex: 1 },
  stack: { gap: t.layout.block },
  list: { gap: t.layout.list },
  exercise: { flexDirection: "row", gap: 10, paddingHorizontal: t.layout.tileInset, paddingVertical: 13 },
  number: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tile,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  copy: { flex: 1, gap: 3, minWidth: 0 },
  note: { flexDirection: "row", gap: 6, marginTop: 4 },
  offline: { marginBottom: t.spacing.sm },
}));
