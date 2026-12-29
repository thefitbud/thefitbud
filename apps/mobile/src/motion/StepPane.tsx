import { useEffect, useRef, type ReactNode } from "react";
import { Animated, StyleSheet } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { move } from "./timing";

export const STEP_MS = 260;
const STEP_SLIDE = 28;

type Side = "right" | "left" | null;

/** The side step number `at` came from; null for the step the flow opened on. */
export function useStepSide(at: number): Side {
  const last = useRef<{ at: number; from: Side }>({ at, from: null });
  if (last.current.at !== at) {
    last.current = { at, from: at > last.current.at ? "right" : "left" };
  }
  return last.current.from;
}

/**
 * One step of a short flow. It comes in from the side it was reached from:
 * the right going on, the left going back. Key it by the step.
 */
export function StepPane({
  from,
  children,
}: {
  /** From `useStepSide`; `null` for a step that is simply there. */
  from: Side;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const start = useRef(from).current;
  const shown = useRef(new Animated.Value(start && !reduced ? 0 : 1)).current;
  useEffect(() => {
    if (!start) return;
    const run = move(shown, 1, reduced ? 1 : STEP_MS);
    run.start();
    return () => run.stop();
  }, [reduced, shown, start]);
  return (
    <Animated.View
      style={[
        styles.fill,
        {
          opacity: shown,
          transform: [
            {
              translateX: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [start === "left" ? -STEP_SLIDE : start ? STEP_SLIDE : 0, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
