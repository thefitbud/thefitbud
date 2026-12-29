import { View, type StyleProp, type ViewStyle } from "react-native";
import { Reveal } from "../motion/Reveal";
import { Text } from "./Text";
import { createThemedStyles } from "../providers/ThemeProvider";

export type StatItem = {
  label: string;
  value: string;
  /** Drawn smaller after the value: " min", " / 9". */
  unit?: string;
};

/** Up to three figures side by side with a rule between them. */
export function StatRow({
  items,
  play = false,
  style,
}: {
  items: readonly StatItem[];
  /** The figures arrive one after the other when the row first shows. */
  play?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.stats, style]}>
      {items.map(({ label, value, unit = "" }, index) => (
        <View
          key={label}
          style={[styles.stat, index > 0 ? styles.statRule : null]}
          accessible
          accessibilityLabel={`${label} ${value}${unit}`}
        >
          <Reveal play={play} index={2 + index * 2} rise={8} style={styles.figure}>
            <Text
              style={styles.statValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {value}
              {unit}
            </Text>
            <Text variant="caption">{label}</Text>
          </Reveal>
        </View>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  stats: { flexDirection: "row" },
  stat: { flex: 1, minWidth: 0, paddingRight: 8 },
  figure: { gap: 3 },
  statRule: {
    borderLeftColor: t.colors.line,
    borderLeftWidth: 1,
    paddingLeft: 10,
  },
  statValue: {
    color: t.colors.ink,
    fontSize: 18,
    fontVariant: ["tabular-nums" as const],
    fontWeight: "700",
    lineHeight: 24,
  },
}));
