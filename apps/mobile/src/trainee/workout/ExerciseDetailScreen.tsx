/**
 * Exercise detail from the active log (Z12-45): How to (W-27) and History
 * (W-26). Everything shown has a source: the plan's exercise (muscles,
 * equipment, the coach's note), this session's sets, the earlier sessions of
 * the same workout day, and the strength read model for the bests.
 *
 * Numbered library steps, library muscles and library equipment live in
 * `exercise_library_*` but no trainee API exposes them yet (contracts are
 * outside this task) — see the W12-cursor follow-up. Until then How to only
 * opens when the plan exercise itself carries a note, muscles or equipment.
 */
import { View } from "react-native";
import type { WorkoutExercise } from "@fitbud/contracts";
import { Card } from "../../components/Card";
import { CoachNoteCard } from "../../components/CoachNoteCard";
import { HeaderBack } from "../../components/HeaderBack";
import { Mast } from "../../components/Mast";
import { Screen } from "../../components/Screen";
import { SegmentedControl } from "../../components/SegmentedControl";
import { StatRow } from "../../components/StatRow";
import { Text } from "../../components/Text";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import {
  formatCivilDateShort,
  type ExerciseBest,
  type HistorySet,
} from "../workoutDisplay";
import { Glyph } from "../../components/Glyph";

export type ExerciseDetailTab = "how_to" | "history";

export type ExerciseDetailSession = {
  key: string;
  workoutDayName: string;
  /** "Today", or the civil date ("Sat 7 Nov"). */
  when: string;
  sets: HistorySet[];
  /** Orders of the sets that are records (this session only). */
  recordOrders?: ReadonlySet<number>;
};

/** True when How to would show a coach note, muscles or equipment. */
export function exerciseHasHowTo(
  exercise: Pick<
    WorkoutExercise,
    "instructions" | "primaryMuscles" | "secondaryMuscles" | "equipment"
  > | null,
): boolean {
  if (!exercise) return false;
  if (exercise.instructions?.trim()) return true;
  if ((exercise.primaryMuscles?.length ?? 0) > 0) return true;
  if ((exercise.secondaryMuscles?.length ?? 0) > 0) return true;
  if ((exercise.equipment?.length ?? 0) > 0) return true;
  return false;
}

export function ExerciseDetailScreen({
  name,
  tab,
  onTabChange,
  onBack,
  exercise,
  coachName,
  best,
  sessions,
  historyLoading,
}: {
  name: string;
  tab: ExerciseDetailTab;
  onTabChange: (tab: ExerciseDetailTab) => void;
  onBack: () => void;
  /** The plan's exercise; null when the plan could not be read. */
  exercise: WorkoutExercise | null;
  /** First name, or "your coach". */
  coachName: string;
  /** Heaviest load before today, or null when there is none on record. */
  best: ExerciseBest | null;
  /** Today's sets first, then earlier sessions, newest first. */
  sessions: readonly ExerciseDetailSession[];
  historyLoading: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const cue = exercise?.instructions?.trim() || null;
  const tags = [
    ...(exercise?.primaryMuscles ?? []).map((label) => ({ label, primary: true })),
    ...(exercise?.secondaryMuscles ?? []).map((label) => ({ label, primary: false })),
    ...(exercise?.equipment ?? []).map((label) => ({ label, primary: false })),
  ];
  const hasHowTo = exerciseHasHowTo(exercise);
  // Never land on an empty How to page.
  const activeTab: ExerciseDetailTab = hasHowTo && tab === "how_to" ? "how_to" : "history";
  // The heaviest set on record, this session included.
  const todayBest = sessions
    .flatMap((session) => (session.when === "Today" ? session.sets : []))
    .filter((set) => set.kg != null)
    .reduce<HistorySet | null>(
      (top, set) => (top == null || set.kg! > top.kg! ? set : top),
      null,
    );
  const heaviestKg = Math.max(best?.kg ?? 0, todayBest?.kg ?? 0);
  const bestSetLabel =
    todayBest && todayBest.kg! >= (best?.kg ?? 0)
      ? todayBest.label.replace(" kg", "")
      : best
        ? `${best.kg}${best.reps != null ? ` × ${best.reps}` : ""}`
        : null;

  return (
    <Screen
      v3
      chrome="app"
      title={name}
      mast={
        <Mast
          title={name}
          leading={
            <HeaderBack
              label="Workout"
              accessibilityLabel="Back to workout"
              onPress={onBack}
            />
          }
        />
      }
    >
      {hasHowTo ? (
        <SegmentedControl
          options={[
            { id: "how_to", label: "How to" },
            { id: "history", label: "History" },
          ]}
          value={activeTab}
          onChange={onTabChange}
        />
      ) : null}

      {activeTab === "how_to" ? (
        <View style={styles.section}>
          {cue ? <CoachNoteCard coachName={coachName} note={cue} /> : null}
          {tags.length > 0 ? (
            <View style={styles.tags}>
              {tags.map((tag, index) => (
                <View
                  key={`${tag.label}-${index}`}
                  style={[styles.tag, tag.primary ? styles.tagPrimary : null]}
                >
                  <Text style={[styles.tagText, tag.primary ? styles.tagPrimaryText : null]}>
                    {tag.label}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.section}>
          {heaviestKg > 0 ? (
            <Card>
              <StatRow
                items={[
                  { label: "Best set", value: bestSetLabel ?? "—" },
                  { label: "Heaviest", value: String(heaviestKg), unit: " kg" },
                ]}
              />
            </Card>
          ) : null}
          {sessions.map((session) => (
            <Card key={session.key} style={styles.session}>
              <View style={styles.sessionHead}>
                <Text variant="headline" numberOfLines={1} style={styles.flex1}>
                  {session.workoutDayName}
                </Text>
                <Text variant="caption">{session.when}</Text>
              </View>
              {session.sets.map((set, position) => (
                <View key={set.order} style={[styles.hrow, styles.rule]}>
                  <View style={styles.sn}>
                    <Text style={styles.snText}>{position + 1}</Text>
                  </View>
                  <Text variant="numberSm" style={styles.flex1}>
                    {set.label}
                  </Text>
                  {session.recordOrders?.has(set.order) ? (
                    <View style={styles.prTag} accessibilityLabel="Personal record">
                      <Glyph name="trophy" color={theme.colors.pr} size={11} strokeWidth={2.4} />
                      <Text style={styles.prTagText}>PR</Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </Card>
          ))}
          {sessions.length === 0 ? (
            <Text variant="body" tone="ink2">
              {historyLoading
                ? "Loading your earlier sessions…"
                : "No logged sets for this exercise yet."}
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

/** "Today", else "Sat 7 Nov". */
export function historyWhen(localDate: string, today: string): string {
  return localDate === today ? "Today" : formatCivilDateShort(localDate);
}

const useStyles = createThemedStyles((t) => ({
  flex1: { flex: 1, minWidth: 0 },
  section: { gap: 12, marginTop: 12 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: {
    backgroundColor: t.colors.fill,
    borderRadius: t.radii.tag,
    justifyContent: "center",
    minHeight: 29,
    paddingHorizontal: 10,
  },
  tagPrimary: { backgroundColor: t.colors.brandTint },
  tagText: { color: t.colors.ink2, fontSize: 12, fontWeight: "600" },
  tagPrimaryText: { color: t.colors.brandInk },
  session: { paddingBottom: 4 },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  sessionHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
  },
  hrow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    height: 46,
  },
  sn: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: 8,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  snText: {
    color: t.colors.ink,
    fontSize: 13,
    fontVariant: ["tabular-nums"],
    fontWeight: "700",
  },
  prTag: {
    alignItems: "center",
    backgroundColor: t.colors.prTint,
    borderRadius: 6,
    flexDirection: "row",
    gap: 2,
    height: 19,
    paddingLeft: 4,
    paddingRight: 6,
  },
  prTagText: { color: t.colors.pr, fontSize: 11, fontWeight: "700" },
}));
