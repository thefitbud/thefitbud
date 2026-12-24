import { View, type StyleProp, type ViewStyle } from "react-native";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/**
 * One short bar per item, filled for the ones done ("2 of 4"). Decorative:
 * the count is always written beside it. More than twelve items draw one
 * continuous bar instead, so the segments never get too thin to read.
 */
export function Ticks({
  done,
  total,
  tone = "brand",
  thin = false,
  style,
}: {
  done: number;
  total: number;
  /** `good` for finished work, `brand` for progress. */
  tone?: "brand" | "good";
  thin?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  if (total <= 0) return null;
  const on = tone === "good" ? styles.good : styles.brand;
  const count = Math.max(0, Math.min(done, total));
  if (total > 12) {
    return (
      <View style={[styles.track, thin ? styles.thin : null, style]}>
        {count > 0 ? (
          <View style={[styles.fill, on, { width: `${(count / total) * 100}%` }]} />
        ) : null}
      </View>
    );
  }
  return (
    <View style={[styles.row, style]}>
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={[styles.tick, thin ? styles.thin : null, index < count ? on : null]}
        />
      ))}
    </View>
  );
}

/** A continuous progress track; `fraction` is 0 to 1. */
export function Track({
  fraction,
  color,
  style,
}: {
  fraction: number;
  /** One colour per macro; the name and grams are always written beside it. */
  color?: "protein" | "carbs" | "fat";
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const width = Math.max(0, Math.min(fraction, 1));
  return (
    <View style={[styles.track, style]}>
      {width > 0 ? (
        <View style={[styles.fill, styles.brand,
            color ? { backgroundColor: theme.colors[color] } : null,
            { width: `${width * 100}%` }]} />
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: { flexDirection: "row", gap: 3 },
  tick: { backgroundColor: t.colors.fill2, borderRadius: 4, flex: 1, height: 6 },
  thin: { height: 5 },
  track: {
    backgroundColor: t.colors.fill2,
    borderRadius: 4,
    height: 6,
    overflow: "hidden",
  },
  fill: { borderRadius: 4, height: "100%" },
  brand: { backgroundColor: t.colors.track },
  good: { backgroundColor: t.colors.tickDone },
}));
