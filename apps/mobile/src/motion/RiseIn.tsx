import { useEffect, useRef, type ReactNode } from "react";
import { Animated } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { move } from "./timing";

export const RISE_MS = 320;

/** A bar that comes up from the bottom edge when it mounts. */
export function RiseIn({ from, children }: { from: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const still = useRef(reduced).current;
  const up = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) return;
    const run = move(up, 1, RISE_MS);
    run.start();
    return () => run.stop();
  }, [still, up]);
  return (
    <Animated.View
      style={{
        opacity: up,
        transform: [
          { translateY: up.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
