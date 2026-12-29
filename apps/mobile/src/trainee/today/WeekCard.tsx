import { View } from "react-native";
import { Card } from "../../components/Card";
import { SectionTitle } from "../../components/Mast";
import { Text } from "../../components/Text";
import { Ticks } from "../../components/Ticks";
import { createThemedStyles } from "../../providers/ThemeProvider";

/** "2 of 4" with one bar per item under it. */
export function CountRow({
  label,
  done,
  total,
  play = false,
}: {
  label: string;
  done: number;
  total: number;
  /** Fill the bar when it first shows. */
  play?: boolean;
}) {
  const styles = useStyles();
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${label}, ${done} of ${total}`}
    >
      <View style={styles.rowHead}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="body">
          {done} of {total}
        </Text>
      </View>
      <Ticks done={done} total={total} play={play} />
    </View>
  );
}

/**
 * "This week": workouts and meals so far, from the server's week
 * (`GET /me/week`). The day-by-day states are the week strip's job.
 */
export function WeekCard({
  workoutCompleted,
  workoutAssigned,
  mealsLogged,
  mealsAssigned,
  range,
}: {
  workoutCompleted: number;
  workoutAssigned: number;
  mealsLogged: number;
  mealsAssigned: number;
  /** "21 – 27 Dec 2026" */
  range?: string;
}) {
  const styles = useStyles();
  return (
    <Card>
      <SectionTitle title="This week" right={range} first />
      <View style={styles.rows}>
        <CountRow label="Workouts" done={workoutCompleted} total={workoutAssigned} play />
        <CountRow label="Meals" done={mealsLogged} total={mealsAssigned} play />
      </View>
    </Card>
  );
}

const useStyles = createThemedStyles(() => ({
  rows: { gap: 14 },
  row: { gap: 8 },
  rowHead: { flexDirection: "row", justifyContent: "space-between" },
}));
