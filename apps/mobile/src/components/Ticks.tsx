import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { useGlide } from "../motion/useGlide";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";

/**
 * One short bar per item, filled for the ones done ("2 of 4"). Decorative:
 * the count is always written beside it. More than twelve items draw one
 * continuous bar instead, so the segments never get too thin to read.
 */
export function Ticks({
  done,
  total,
  tone = done >= total ? "good" : "brand",
  thin = false,
  play = false,
  style,
}: {
  done: number;
  total: number;
  /**
   * Left out, the bars turn green when the last one fills. Pass `brand` for a
   * step or a rating, which is never "finished".
   */
  tone?: "brand" | "good";
  thin?: boolean;
  /** Fill from empty when it first shows. A change after that always glides. */
  play?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  if (total <= 0) return null;
  const good = tone === "good";
  const count = Math.max(0, Math.min(done, total));
  if (total > 12) {
    return (
      <View style={[styles.track, thin ? styles.thin : null, style]}>
        <Fill fraction={count / total} play={play} good={good} />
      </View>
    );
  }
  return (
    <View style={[styles.row, style]}>
      {Array.from({ length: total }, (_, index) => (
        <View key={index} style={[styles.tick, thin ? styles.thin : null]}>
          <Fill fraction={index < count ? 1 : 0} play={play} good={good} />
        </View>
      ))}
    </View>
  );
}

const TICK_MS = 450;

/** The coloured part of a bar. Green washes over the navy as the last one fills. */
function Fill({
  fraction,
  play,
  good,
}: {
  fraction: number;
  play: boolean;
  good: boolean;
}) {
  const styles = useStyles();
  const width = useGlide(fraction, { play, duration: TICK_MS });
  const green = useGlide(good ? 1 : 0, { duration: TICK_MS });
  return (
    <Animated.View
      style={[
        styles.fill,
        styles.brand,
        {
          width: width.interpolate({
            inputRange: [0, 1],
            outputRange: ["0%", "100%"],
            extrapolate: "clamp",
          }),
        },
      ]}
    >
      <Animated.View style={[styles.fill, styles.good, { opacity: green }]} />
    </Animated.View>
  );
}

/** A continuous progress track; `fraction` is 0 to 1. A new value glides in. */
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
  const width = useGlide(Math.max(0, Math.min(fraction, 1)));
  return (
    <View style={[styles.track, style]}>
      <Animated.View
        style={[
          styles.fill,
          styles.brand,
          color ? { backgroundColor: theme.colors[color] } : null,
          {
            width: width.interpolate({
              inputRange: [0, 1],
              outputRange: ["0%", "100%"],
              extrapolate: "clamp",
            }),
          },
        ]}
      />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: { flexDirection: "row", gap: 3 },
  tick: {
    backgroundColor: t.colors.fill2,
    borderRadius: 4,
    flex: 1,
    height: 6,
    overflow: "hidden",
  },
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
