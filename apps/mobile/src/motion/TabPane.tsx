import { useEffect, useRef } from "react";
import { Animated, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { move } from "./timing";

export const TAB_FADE_MS = 200;

/**
 * One tab of a shell. It stays mounted when left, and fades in when it comes
 * on screen; the tab the app opens with is simply there (`appear` off).
 */
export function TabPane({
  shown,
  appear,
  children,
  style,
  ...rest
}: Omit<ViewProps, "style"> & {
  shown: boolean;
  /** Fade in when it mounts on screen: every tab but the first one opened. */
  appear: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(shown && !appear ? 1 : 0)).current;
  const first = useRef(shown && !appear);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!shown || reduced) {
      // Hidden, it waits at 0, so it never flashes when it is shown again.
      opacity.stopAnimation();
      opacity.setValue(reduced ? 1 : 0);
      return;
    }
    const run = move(opacity, 1, TAB_FADE_MS);
    run.start();
    return () => run.stop();
  }, [opacity, reduced, shown]);
  return (
    <Animated.View {...rest} style={[style, { opacity }]}>
      {children}
    </Animated.View>
  );
}
