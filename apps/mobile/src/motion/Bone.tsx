import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { NATIVE_DRIVER } from "./timing";

/** Half a breath: 1 to 0.44 and back takes 1.5 s. */
export const PULSE_HALF_MS = 750;
const PULSE_LOW = 0.44;
/**
 * The blocks change by a dozen shades at most. In 8 steps that looks the same
 * as in one smooth move, and the page is painted again far less often.
 */
const PULSE_STEPS = 8;
const ease = Easing.inOut(Easing.sin);
export const breath = (at: number) => Math.round(ease(at) * PULSE_STEPS) / PULSE_STEPS;

/** One value for every block on screen, so a page breathes as one. */
const pulse = new Animated.Value(1);
let watching = 0;
let loop: Animated.CompositeAnimation | null = null;

function usePulse(on: boolean) {
  useEffect(() => {
    if (!on) return;
    watching += 1;
    if (watching === 1) {
      const half = (toValue: number) =>
        Animated.timing(pulse, {
          toValue,
          duration: PULSE_HALF_MS,
          easing: breath,
          useNativeDriver: NATIVE_DRIVER,
        });
      loop = Animated.loop(Animated.sequence([half(PULSE_LOW), half(1)]));
      loop.start();
    }
    return () => {
      watching -= 1;
      if (watching > 0) return;
      loop?.stop();
      loop = null;
      pulse.setValue(1);
    };
  }, [on]);
}

/**
 * One grey block of a loading shape: it stands where real content lands and
 * breathes slowly until it does. Decorative; the shape around it carries the
 * label a screen reader reads. Still when motion is reduced.
 */
export function Bone({
  style,
  children,
  testID,
}: {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  testID?: string;
}) {
  const reduced = useReducedMotion();
  usePulse(!reduced);
  return (
    <Animated.View testID={testID} style={[style, reduced ? null : { opacity: pulse }]}>
      {children}
    </Animated.View>
  );
}

/** Content that mounts this soon after its loading shape left takes its place. */
const TAKES_PLACE_MS = 600;

/**
 * True for the moment a loading shape gives way to the page: what mounts then
 * fades in (`Reveal`). A page that opens with its data ready is simply there.
 */
export function useWaited(loading: boolean): boolean {
  return useTakesPlace(loading)();
}

/** `useWaited` for a list, whose rows ask as each of them is drawn. */
export function useTakesPlace(loading: boolean): () => boolean {
  const before = useRef(loading);
  const endedAt = useRef<number | null>(null);
  if (before.current && !loading) endedAt.current = Date.now();
  before.current = loading;
  return () => endedAt.current !== null && Date.now() - endedAt.current < TAKES_PLACE_MS;
}
