import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, useWindowDimensions } from "react-native";
import { EASE_IN_OUT, move } from "./timing";

export const WASH_MS = 300;

/** The row's new colour, coming over it from the right, where its tick is. */
export function RowWash({ color }: { color: string }) {
  const { width } = useWindowDimensions();
  const across = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = move(across, 1, WASH_MS, { easing: EASE_IN_OUT });
    run.start();
    return () => run.stop();
  }, [across]);
  return (
    <View style={styles.clip}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: color,
            transform: [
              {
                translateX: across.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }),
              },
            ],
          },
        ]}
      />
    </View>
  );
}

/** The row's new colour, fading in once the one above has settled. */
export function RowGlow({ color, delay = 300 }: { color: string; delay?: number }) {
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = move(shown, 1, 220, { delay });
    run.start();
    return () => run.stop();
  }, [delay, shown]);
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: color, opacity: shown, pointerEvents: "none" },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFillObject, overflow: "hidden", pointerEvents: "none" },
});
