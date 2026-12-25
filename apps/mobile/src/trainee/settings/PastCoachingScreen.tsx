import { ThemeScope, createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import type { MealAssignment, WorkoutAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatLocalDate, formatPersonName, labelFor } from "@fitbud/core";
import { Button } from "../../components/Button";
import { Glyph } from "../../components/Glyph";
import { ListSkeleton } from "../../components/ListSkeleton";
import { Text } from "../../components/Text";
import { useAuth } from "../../auth/AuthProvider";
import { addDays } from "../../lib/dates";
import { reportError } from "../../lib/reportError";
import { M2Group, M2Page, M2Row, M2Section } from "./m2";

type Props = {
  onBack: () => void;
  relationshipId?: string;
  coachName?: string;
  endedAt?: string | null;
};

type LogRow = {
  id: string;
  localDate: string;
  kind: "meal" | "workout";
  label: string;
  status: string;
};

type CoachRow = { id: string; label: string; hint: string };

/** Days shown at first and added by each "Show earlier days". */
const DAYS_STEP = 14;

function civilFromIso(iso: string | null | undefined): string {
  if (!iso) return "Date unknown";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatCivilDate(iso);
  return formatCivilDate(formatLocalDate(new Date(iso), "Asia/Kolkata"));
}

function mealStatus(status: MealAssignment["status"]): string {
  if (status === "confirmed" || status === "logged_later") return "Logged";
  if (status === "skipped") return "Skipped";
  if (status === "modified") return "Changed";
  // Nothing is due any more once coaching has ended.
  if (status === "pending" || status === "overdue") return "Not logged";
  return labelFor("meal_assignment_status", status);
}

function workoutStatus(status: WorkoutAssignment["status"]): string {
  if (status === "completed") return "Done";
  if (status === "skipped") return "Skipped";
  if (status === "missed") return "Missed";
  return labelFor("workout_assignment_status", status);
}

function PastCoachingScreenBody({
  onBack,
  relationshipId,
  coachName = "Your coach",
  endedAt,
}: Props) {
  const styles = useStyles();
  const theme = useTheme();
  const { api } = useAuth();
  const [coaches, setCoaches] = useState<CoachRow[]>([]);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(DAYS_STEP);
  const days = useMemo(() => byDay(rows), [rows]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await api.listRelationships({ limit: 50 });
      const ended = page.items.filter((row) => row.status === "ended");
      const focus =
        ended.find((row) => row.id === relationshipId) ?? ended[0] ?? null;
      const endDate = focus?.endedAt
        ? formatLocalDate(new Date(focus.endedAt), "Asia/Kolkata")
        : formatLocalDate(new Date(), "Asia/Kolkata");
      const fromDate = addDays(endDate, -90);
      setCoaches(
        ended.map((item) => ({
          id: item.id,
          label: formatPersonName(item.trainerDisplayName) || coachName,
          hint: item.endedAt ? `Ended ${civilFromIso(item.endedAt)}` : "Ended",
        })),
      );
      const logs: LogRow[] = [];
      if (focus) {
        const [meals, workouts] = await Promise.all([
          api.listMealAssignments(focus.id, { fromDate, toDate: endDate }),
          api.listWorkoutAssignments(focus.id, { fromDate, toDate: endDate }),
        ]);
        for (const meal of meals.items) {
          logs.push({
            id: `meal-${meal.id}`,
            localDate: meal.localDate,
            kind: "meal",
            label: meal.mealName,
            status: mealStatus(meal.status),
          });
        }
        for (const workout of workouts.items) {
          logs.push({
            id: `workout-${workout.id}`,
            localDate: workout.localDate,
            kind: "workout",
            label: workout.workoutDayName,
            status: workoutStatus(workout.status),
          });
        }
      }
      setRows(logs);
    } catch (err) {
      reportError("PastCoaching.load", err);
      setError("Couldn\u2019t load past coaching. Pull down to try again.");
    } finally {
      setLoading(false);
    }
  }, [api, coachName, relationshipId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <M2Page
      title="Past coaching"
      subtitle={
        endedAt
          ? `Logs through ${civilFromIso(endedAt)} stay on your account. Read-only.`
          : "Past relationships stay on your account. Logs are read-only."
      }
      onBack={onBack}
      refreshing={loading}
      onRefresh={() => {
        setLoading(true);
        void load();
      }}
    >
      {error ? <Text style={styles.muted}>{error}</Text> : null}
      {loading && coaches.length === 0 ? <ListSkeleton label="Loading past coaching" /> : null}
      {!loading && !error && coaches.length === 0 ? (
        <Text style={styles.muted}>No ended coaching yet.</Text>
      ) : null}
      {coaches.length > 0 ? (
        <M2Group>
          {coaches.map((coach) => (
            <M2Row
              key={coach.id}
              icon={<Glyph name="user" color={theme.colors.brandInk} size={18} />}
              label={coach.label}
              hint={coach.hint}
              showChevron={false}
            />
          ))}
        </M2Group>
      ) : null}
      {days.slice(0, shown).map(([localDate, day]) => (
        <View key={localDate} style={styles.day}>
          <M2Section label={formatCivilDate(localDate, { includeWeekday: true })} />
          <M2Group>
            {day.map((row) => (
              <M2Row
                key={row.id}
                icon={
                  <Glyph
                    name={row.kind === "meal" ? "meal" : "lift"}
                    color={theme.colors.brandInk}
                    size={18}
                  />
                }
                label={row.label}
                value={row.status}
                showChevron={false}
              />
            ))}
          </M2Group>
        </View>
      ))}
      {days.length > shown ? (
        <Button
          label="Show earlier days"
          variant="tint"
          onPress={() => setShown((count) => count + DAYS_STEP)}
        />
      ) : null}
    </M2Page>
  );
}

/** Newest day first. */
function byDay(rows: LogRow[]): Array<[string, LogRow[]]> {
  const byDate = new Map<string, LogRow[]>();
  for (const row of rows) byDate.set(row.localDate, [...(byDate.get(row.localDate) ?? []), row]);
  return [...byDate].sort(([a], [b]) => b.localeCompare(a));
}

const useStyles = createThemedStyles((t) => ({
  day: { gap: 12 },
  muted: { color: t.colors.ink3, fontSize: 13, lineHeight: 18 },
}));

/** PastCoachingScreen in the system theme (Z12-49): its own styles read the scope. */
export function PastCoachingScreen(props: Parameters<typeof PastCoachingScreenBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <PastCoachingScreenBody {...props} />
    </ThemeScope>
  );
}
