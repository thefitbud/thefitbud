import { useState } from "react";
import { Pressable, View } from "react-native";
import type { WorkoutAssignment, WorkoutExecution } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { Card } from "../../../components/Card";
import { Glyph } from "../../../components/Glyph";
import { HeaderBack } from "../../../components/HeaderBack";
import { IconTile } from "../../../components/IconTile";
import { Mast } from "../../../components/Mast";
import { Screen } from "../../../components/Screen";
import { StatusChip } from "../../../components/StatusChip";
import { Text } from "../../../components/Text";
import { ThemeScope, createThemedStyles, useTheme } from "../../../providers/ThemeProvider";
import { CoachLogBanner } from "./CoachLogBanner";

function loadText(label: string | null): string {
  return label?.trim() ? label.trim() : "—";
}

type Props = {
  execution: WorkoutExecution;
  assignment?: WorkoutAssignment | null;
  coachName: string;
  timeZone: string;
  onBack: () => void;
};

/** Opts the whole screen in (MFX-1): its hooks read the theme above `<Screen v3>`. */
export function CoachLoggedWorkoutScreen(props: Props) {
  return (
    <ThemeScope scheme="system">
      <CoachLoggedWorkoutBody {...props} />
    </ThemeScope>
  );
}

/**
 * Read-only view of a workout the coach logged (DS8-w9, R1). There is no
 * Start, Edit or note box: the trainee can only read it and go back.
 */
function CoachLoggedWorkoutBody({
  execution,
  assignment = null,
  coachName,
  timeZone,
  onBack,
}: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const exercises = [...execution.exercises].sort((a, b) => a.order - b.order);
  const [openId, setOpenId] = useState<string | null>(exercises[0]?.id ?? null);

  return (
    <Screen
      v3
      chrome="app"
      title="Workout"
      mast={
        <Mast
          title={assignment?.workoutDayName ?? "Workout"}
          subtitle={assignment ? formatCivilDate(assignment.localDate) : null}
          leading={<HeaderBack label="Workout" onPress={onBack} />}
        />
      }
    >
      <CoachLogBanner
        state="logged"
        execution={execution}
        coachName={coachName}
        timeZone={timeZone}
      />

      {exercises.map((exercise) => {
        const open = exercise.id === openId;
        const sets = [...exercise.sets].sort((a, b) => a.order - b.order);
        const first = sets.find((s) => s.actualLoadLabel)?.actualLoadLabel;
        return (
          <Card key={exercise.id} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${exercise.name}, ${sets.length} ${sets.length === 1 ? "set" : "sets"}`}
              onPress={() => setOpenId(open ? null : exercise.id)}
              style={styles.exHead}
            >
              <IconTile icon="check" tone="good" />
              <View style={styles.tx}>
                <Text variant="bodyStrong">{exercise.name}</Text>
                <Text variant="caption">
                  {sets.length} {sets.length === 1 ? "set" : "sets"}
                  {!open && first ? ` · ${first}` : ""}
                </Text>
              </View>
              <Glyph name={open ? "up" : "down"} size={20} color={theme.colors.ink} />
            </Pressable>
            {open
              ? sets.map((set) => (
                  <View key={set.id} style={styles.setRow}>
                    <Text variant="caption" style={styles.setNo}>
                      {`Set ${set.order}`}
                    </Text>
                    <Text variant="numberSm" style={styles.setVal}>
                      {loadText(set.actualLoadLabel)}
                    </Text>
                    <Text variant="numberSm" style={styles.setVal}>
                      {set.actualReps ?? "—"}
                    </Text>
                    {set.status === "skipped" ? (
                      <StatusChip label="Skipped" tone="neutral" />
                    ) : (
                      <Glyph name="check" size={18} color={theme.colors.done} />
                    )}
                  </View>
                ))
              : null}
          </Card>
        );
      })}

      <View style={styles.lock}>
        <Glyph name="lock" color={theme.colors.ink3} size={16} />
        <Text variant="caption">Read-only · only your coach can change it</Text>
      </View>
    </Screen>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: { marginTop: 9, paddingVertical: 11 },
  exHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    minHeight: 44,
  },
  tx: { flex: 1, gap: 2, minWidth: 0 },
  setRow: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginTop: 6,
    minHeight: 46,
    paddingTop: 6,
  },
  setNo: { width: 44 },
  setVal: { flex: 1, textAlign: "center" },
  lock: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    marginTop: 18,
  },
}));
