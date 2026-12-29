import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Animated,
  Platform,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { move } from "../motion/timing";
import { createThemedStyles } from "../providers/ThemeProvider";
import { useReducedMotion } from "./notice/useReducedMotion";

/**
 * Z14-18: a pushed screen laid over the screen below it.
 *
 * It fills its parent with an opaque layer, so whatever is rendered beneath
 * (the tab tree, or another pushed screen) stays mounted and keeps its state
 * and scroll position, and is really visible while the layer is dragged away.
 *
 * - Slides in from the right in 300 ms (native driver off web) while the page
 *   under it (`PushedUnder`) moves back a little and dims. With reduced motion
 *   it fades in and nothing slides.
 * - iOS: a pan that starts within 24 pt of the left edge drags it; releasing
 *   past 35 % of the width, or with velocity above 500 pt/s, completes
 *   `onBack`; otherwise it springs back. The pan activates only from the edge
 *   and fails on vertical movement, so scrolling and swipe rows inside keep
 *   working.
 * - Android has no edge pan here: its system back gesture is handled by
 *   `useHardwareBack`.
 * - VoiceOver two-finger scrub calls `onBack` (`onAccessibilityEscape`).
 */
/** Props for a layer that sits under a pushed screen: hidden from screen readers. */
export const HIDDEN_FROM_READERS = {
  "aria-hidden": true,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

export const EDGE_WIDTH = 24;
export const COMPLETE_FRACTION = 0.35;
export const COMPLETE_VELOCITY = 500;
export const SLIDE_MS = 300;
const FADE_MS = 160;
/** How far the page underneath moves back, and how dark it gets. */
const UNDER_SHIFT = 90;
const UNDER_DIM = 0.1;
/** Where a level waits while nothing is pushed on it: right of any screen. */
const AWAY = 100_000;

export function edgeSwipeOutcome(
  translationX: number,
  velocityX: number,
  width: number,
): "complete" | "cancel" {
  if (translationX > width * COMPLETE_FRACTION || velocityX > COMPLETE_VELOCITY) {
    return "complete";
  }
  return "cancel";
}

/** iOS: the screen is modal to VoiceOver, and the two-finger scrub goes back. */
export function voiceOverProps(onBack: () => void) {
  return { accessibilityViewIsModal: true, onAccessibilityEscape: onBack } as const;
}

const useNative = Platform.OS !== "web";

/** The edge pan, built apart from the view so its rules can be tested. */
export function createEdgeSwipeGesture(opts: {
  width: number;
  x: Animated.Value;
  onComplete: () => void;
}) {
  const { width, x, onComplete } = opts;
  return Gesture.Pan()
    .runOnJS(true)
    .hitSlop({ left: 0, width: EDGE_WIDTH })
    .activeOffsetX(10)
    .failOffsetY([-12, 12])
    .onUpdate((event: { translationX: number }) => {
      x.setValue(Math.max(0, event.translationX));
    })
    .onEnd((event: { translationX: number; velocityX: number }) => {
      if (edgeSwipeOutcome(event.translationX, event.velocityX, width) === "complete") {
        Animated.timing(x, {
          toValue: width,
          duration: 150,
          useNativeDriver: useNative,
        }).start(() => onComplete());
      } else {
        Animated.spring(x, { toValue: 0, useNativeDriver: useNative }).start();
      }
    });
}

export type PushedScreenProps = {
  onBack: () => void;
  children: ReactNode;
  /** Slide in on mount. Off for screenshots and tests that need a settled frame. */
  animateIn?: boolean;
  /** iOS edge swipe. Off where leaving has to save or ask first. */
  swipe?: boolean;
  /** Its level in the shell's stack, shared with the `PushedUnder` it covers. */
  level?: Animated.Value | undefined;
  testID?: string;
};

/** The levels of one stack of pushed screens: level 0 lies on the tabs, 1 on the first page. */
export function usePushLevels(): (index: number) => Animated.Value {
  const levels = useRef<Animated.Value[]>([]).current;
  return (index) => (levels[index] ??= new Animated.Value(AWAY));
}

/** A page something can be pushed over: it moves back and dims under the page that covers it. */
export function PushedUnder({
  by,
  children,
  style,
  ...rest
}: Omit<ViewProps, "style"> & {
  /** The level of the page that would cover this one. */
  by: Animated.Value | null;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const follow = (covered: number, free: number) =>
    by!.interpolate({
      inputRange: [0, width],
      outputRange: [covered, free],
      extrapolate: "clamp",
    });
  const moves = by !== null && !reduced;
  return (
    <Animated.View
      {...rest}
      style={[style, moves ? { transform: [{ translateX: follow(-UNDER_SHIFT, 0) }] } : null]}
    >
      {children}
      {moves ? <Animated.View style={[styles.dim, { opacity: follow(UNDER_DIM, 0) }]} /> : null}
    </Animated.View>
  );
}

export function PushedScreen({
  onBack,
  children,
  animateIn = true,
  swipe = true,
  level,
  testID,
}: PushedScreenProps) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const own = useRef(new Animated.Value(animateIn ? width : 0)).current;
  const x = level ?? own;
  const shown = useRef(new Animated.Value(1)).current;
  // Read once: the screen only comes in when it mounts.
  const start = useRef({ animateIn, reduced, width }).current;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useLayoutEffect(() => {
    if (start.reduced && start.animateIn) shown.setValue(0);
    x.setValue(start.animateIn && !start.reduced ? start.width : 0);
    // The page under it is itself again as soon as this one is gone.
    return () => x.setValue(AWAY);
  }, [shown, start, x]);

  useEffect(() => {
    if (!start.animateIn) return;
    if (start.reduced) move(shown, 1, FADE_MS).start();
    else move(x, 0, SLIDE_MS).start();
  }, [shown, start, x]);

  const gesture = useMemo(
    () => createEdgeSwipeGesture({ width, x, onComplete: () => onBackRef.current() }),
    [width, x],
  );

  const body = (
    <Animated.View
      testID={testID ?? "pushed-screen"}
      style={[styles.layer, { opacity: shown, transform: [{ translateX: x }] }]}
      {...voiceOverProps(() => onBackRef.current())}
    >
      {children}
    </Animated.View>
  );

  if (Platform.OS !== "ios" || !swipe) return body;
  return <GestureDetector gesture={gesture}>{body}</GestureDetector>;
}

const useStyles = createThemedStyles((t) => ({
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: `rgb(${t.colors.sh})`,
    pointerEvents: "none",
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: t.colors.bg,
    shadowColor: t.colors.ink,
    shadowOffset: { width: -2, height: 0 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
}));
