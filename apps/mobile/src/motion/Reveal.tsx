import { Children, isValidElement, useEffect, useRef, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { move } from "./timing";

export const REVEAL_MS = 300;
export const REVEAL_STEP_MS = 70;

/**
 * Content that fades in when it takes the place of a loading shape. With
 * `play` off it is simply there, as when the page opened with its data ready.
 */
export function Reveal({
  play = true,
  index = 0,
  rise = 0,
  children,
  style,
  testID,
}: {
  play?: boolean;
  /** Its place in the page: each card follows the one above by 70 ms. */
  index?: number;
  /** Points it comes up from, for a result that arrives rather than loads. */
  rise?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const reduced = useReducedMotion();
  const still = reduced || !play;
  const shown = useRef(new Animated.Value(still ? 1 : 0)).current;
  // Only the first render decides: content never fades out and in again.
  const first = useRef({ still, index }).current;
  useEffect(() => {
    if (first.still) return;
    const run = move(shown, 1, REVEAL_MS, { delay: first.index * REVEAL_STEP_MS });
    run.start();
    return () => run.stop();
  }, [first, shown]);
  useEffect(() => {
    if (reduced) {
      shown.stopAnimation();
      shown.setValue(1);
    }
  }, [reduced, shown]);
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        { opacity: shown },
        rise
          ? {
              transform: [
                { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) },
              ],
            }
          : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Its children, each in a `Reveal`, one after the other. */
export function RevealEach({ play, children }: { play: boolean; children: ReactNode }) {
  return (
    <>
      {Children.toArray(children).map((child, index) => (
        <Reveal
          key={isValidElement(child) && child.key !== null ? child.key : index}
          play={play}
          index={index}
        >
          {child}
        </Reveal>
      ))}
    </>
  );
}

/** Its children fade in again each time `on` changes: a number that got a new value. */
export function FadeOnChange({
  on,
  children,
  style,
}: {
  on: string | number | boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const shown = useRef(new Animated.Value(1)).current;
  const last = useRef(on);
  useEffect(() => {
    if (last.current === on) return;
    last.current = on;
    if (reduced) return;
    shown.setValue(0.15);
    const run = move(shown, 1, 250);
    run.start();
    return () => {
      run.stop();
      shown.setValue(1);
    };
  }, [on, reduced, shown]);
  return <Animated.View style={[style, { opacity: shown }]}>{children}</Animated.View>;
}
