import { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { EASE_IN_OUT, move } from "./timing";

/** A bar, ring or line going to its new value. */
export const FILL_MS = 650;

/**
 * `target` as an animated value: there at once on mount (from 0 with `play`),
 * then gliding to each new value. For widths, colours and SVG lines, so it
 * runs without the native driver.
 */
export function useGlide(
  target: number,
  { play = false, duration = FILL_MS }: { play?: boolean; duration?: number } = {},
): Animated.Value {
  const reduced = useReducedMotion();
  const from = useRef(play && !reduced ? 0 : target).current;
  const value = useRef(new Animated.Value(from)).current;
  const at = useRef(from);
  useEffect(() => {
    if (reduced) {
      value.stopAnimation();
      value.setValue(target);
      at.current = target;
      return;
    }
    if (at.current === target) return;
    at.current = target;
    move(value, target, duration, { easing: EASE_IN_OUT, native: false }).start();
  }, [duration, reduced, target, value]);
  useEffect(() => () => value.stopAnimation(), [value]);
  return value;
}
