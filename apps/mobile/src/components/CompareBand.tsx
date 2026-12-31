import { View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

/** What was planned beside what was logged. A logged value that differs is the one in full ink. */
export function CompareBand({
  planned,
  logged,
  plannedLabel = "Planned",
  loggedLabel = "Logged",
  style,
}: {
  planned: string;
  logged: string;
  plannedLabel?: string;
  loggedLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.band, style]}>
      <View
        style={styles.side}
        accessible
        accessibilityLabel={`${plannedLabel}: ${planned}`}
      >
        <Text variant="caption">{plannedLabel}</Text>
        <Text variant="bodyStrong" tone="ink3">
          {planned}
        </Text>
      </View>
      <View
        style={[styles.side, styles.rule]}
        accessible
        accessibilityLabel={`${loggedLabel}: ${logged}`}
      >
        <Text variant="caption">{loggedLabel}</Text>
        <Text variant="bodyStrong" tone={planned === logged ? "ink3" : "ink"}>
          {logged}
        </Text>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  band: {
    backgroundColor: t.colors.inset,
    borderRadius: t.radii.tile,
    flexDirection: "row",
    paddingVertical: 10,
  },
  side: { flex: 1, gap: 2, minWidth: 0, paddingHorizontal: 12 },
  rule: { borderLeftColor: t.colors.line2, borderLeftWidth: 1 },
}));
