import { View } from "react-native";
import type { WorkoutExecution } from "@fitbud/contracts";
import { Card } from "../../../components/Card";
import { StatusChip } from "../../../components/StatusChip";
import { Text } from "../../../components/Text";
import { createThemedStyles } from "../../../providers/ThemeProvider";
import { coachInitials } from "../../workoutDisplay";
import {
  coachLogMeta,
  coachLogTitle,
  type CoachLogState,
} from "./coachLogged";

/**
 * DS8-w9: "Logged by your coach" (read-only) and "Edited by your coach"
 * (still the trainee's) share this banner.
 */
export function CoachLogBanner({
  state,
  execution,
  coachName,
  timeZone,
}: {
  state: Exclude<CoachLogState, null>;
  execution: WorkoutExecution;
  coachName: string;
  timeZone: string;
}) {
  const firstName = coachName.trim().split(/\s+/)[0] || "your coach";
  const body =
    state === "logged"
      ? `Your coach logged this in your session. It counts toward your week. If something looks wrong, tell ${firstName}.`
      : "Your coach changed this log. It still counts once toward your week.";
  const styles = useStyles();
  return (
    <Card>
      <View style={styles.top}>
        <View style={styles.av}>
          <Text style={styles.avText}>{coachInitials(coachName)}</Text>
        </View>
        <View style={styles.tx}>
          <Text variant="headline" accessibilityRole="header">
            {coachLogTitle(state)}
          </Text>
          <Text variant="caption">
            {coachLogMeta(state, execution, coachName, timeZone)}
          </Text>
        </View>
        {state === "logged" ? (
          <StatusChip label="Done" tone="positive" />
        ) : null}
      </View>
      <Text variant="body" tone="ink2" style={styles.body}>
        {body}
      </Text>
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  top: { alignItems: "center", flexDirection: "row", gap: 11 },
  av: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 20,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  avText: { color: t.colors.brandInk, fontSize: 13, fontWeight: "700" },
  tx: { flex: 1, gap: 2, minWidth: 0 },
  body: { marginTop: 11 },
}));
