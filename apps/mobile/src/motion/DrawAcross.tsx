import { useEffect, useRef, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { EASE_IN_OUT, move } from "./timing";

export const DRAW_MS = 650;

/**
 * A chart that draws itself once from left to right: a cover in the card's
 * own colour moves off the plot. The chart under it is complete throughout.
 */
export function DrawAcross({
  left,
  width,
  color,
  children,
}: {
  /** The plot inside the chart; what lies outside it is not covered. */
  left: number;
  width: number;
  /** The colour behind the chart. */
  color: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const drawn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      drawn.stopAnimation();
      drawn.setValue(1);
      return;
    }
    const run = move(drawn, 1, DRAW_MS, { easing: EASE_IN_OUT, delay: 120 });
    run.start();
    return () => run.stop();
  }, [drawn, reduced]);
  return (
    <View>
      {children}
      <View
        style={{
          bottom: 0,
          left,
          overflow: "hidden",
          pointerEvents: "none",
          position: "absolute",
          top: 0,
          width,
        }}
      >
        <Animated.View
          style={{
            backgroundColor: color,
            flex: 1,
            transform: [
              { translateX: drawn.interpolate({ inputRange: [0, 1], outputRange: [0, width + 1] }) },
            ],
          }}
        />
      </View>
    </View>
  );
}
