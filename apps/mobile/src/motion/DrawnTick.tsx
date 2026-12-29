import { useEffect, useRef } from "react";
import { Animated, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { useTheme } from "../providers/ThemeProvider";
import { EASE_IN_OUT, move } from "./timing";

/** The tick of `Glyph name="check"`, as one line that can be drawn. */
const TICK = "m5 12 4 4L19 6";
/** A little over its length, so a round cap never shows before it starts. */
const TICK_LENGTH = 21;
export const TICK_MS = 260;

const Line = Animated.createAnimatedComponent(Path);

/** A tick that draws itself when `play` is on at mount; otherwise it is there. */
export function DrawnTick({
  play = true,
  color,
  size,
  strokeWidth = 2.4,
  delay = 60,
}: {
  play?: boolean;
  color: string;
  size: number;
  strokeWidth?: number;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  const still = useRef(reduced || !play).current;
  const drawn = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) return;
    const run = move(drawn, 1, TICK_MS, { delay, easing: EASE_IN_OUT, native: false });
    run.start();
    return () => run.stop();
  }, [delay, drawn, still]);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line
        d={TICK}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={[TICK_LENGTH, TICK_LENGTH]}
        strokeDashoffset={drawn.interpolate({ inputRange: [0, 1], outputRange: [TICK_LENGTH, 0] })}
      />
    </Svg>
  );
}

/** A green tile whose tick draws: something is finished. Decorative; the title says what. */
export function DoneTile({
  size = 44,
  delay = 200,
  style,
  testID,
}: {
  size?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const shown = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    const run = move(shown, 1, reduced ? 1 : 200);
    run.start();
    return () => run.stop();
  }, [reduced, shown]);
  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        {
          backgroundColor: colors.doneTint,
          borderRadius: size * 0.32,
          height: size,
          opacity: shown,
          width: size,
        },
        style,
      ]}
    >
      <DrawnTick color={colors.done} size={size * 0.55} delay={delay} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: "center", flexShrink: 0, justifyContent: "center" },
});
