import { Animated, Easing, Platform } from "react-native";

/**
 * How FitBud moves (docs/design/v3/DESIGN-SYSTEM-v3.md §7): short, eased, and
 * only for something that changed or is on its way. Every piece in this folder
 * settles at once when the phone asks for reduced motion.
 */
export const NATIVE_DRIVER = Platform.OS !== "web";
export const EASE_OUT = Easing.out(Easing.cubic);
export const EASE_IN_OUT = Easing.inOut(Easing.cubic);

/** Ending a workout: its line turns green, the log fades out, the result fades in. */
export const FINISH_LINE_MS = 400;
export const PAGE_OUT_MS = 120;

type Move = {
  delay?: number;
  easing?: (value: number) => number;
  /** Off for what the native driver cannot move: sizes, colours and SVG lines. */
  native?: boolean;
};

/** One timed move of `value`. `start()` it, alone or in a parallel. */
export function move(
  value: Animated.Value,
  toValue: number,
  duration: number,
  { delay = 0, easing = EASE_OUT, native = true }: Move = {},
): Animated.CompositeAnimation {
  return Animated.timing(value, {
    toValue,
    duration,
    delay,
    easing,
    useNativeDriver: native && NATIVE_DRIVER,
  });
}
