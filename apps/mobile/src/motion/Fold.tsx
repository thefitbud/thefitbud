import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View, type LayoutChangeEvent } from "react-native";
import { useReducedMotion } from "../components/notice/useReducedMotion";
import { EASE_IN_OUT, move } from "./timing";

export const FOLD_MS = 340;

/**
 * A part of a card that opens and closes: its height grows or shrinks, so what
 * is below moves to its new place instead of jumping. While it closes it keeps
 * drawing what it held, out of reach of taps and screen readers.
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const share = useRef(new Animated.Value(open ? 1 : 0)).current;
  const [height, setHeight] = useState(0);
  const [seen, setSeen] = useState(open);
  const [moving, setMoving] = useState(false);
  const held = useRef<ReactNode>(null);
  if (open) held.current = children;

  // Decided while rendering, so the first frame of a change is already right.
  if (seen !== open) {
    setSeen(open);
    setMoving(!reduced && (open || height > 0));
  }

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const run = move(share, open ? 1 : 0, reduced ? 1 : FOLD_MS, {
      easing: EASE_IN_OUT,
      native: false,
    });
    run.start(({ finished }) => {
      if (finished) setMoving(false);
    });
    return () => run.stop();
  }, [open, reduced, share]);

  if (!open && !moving) return null;
  return (
    <Animated.View
      style={
        moving
          ? {
              height: share.interpolate({ inputRange: [0, 1], outputRange: [0, height] }),
              opacity: share,
              overflow: "hidden",
            }
          : null
      }
      {...(open
        ? {}
        : {
            "aria-hidden": true,
            accessibilityElementsHidden: true,
            importantForAccessibility: "no-hide-descendants" as const,
            pointerEvents: "none" as const,
          })}
    >
      <View
        onLayout={(event: LayoutChangeEvent) => {
          const next = event.nativeEvent.layout.height;
          if (next > 0) setHeight(next);
        }}
      >
        {held.current}
      </View>
    </Animated.View>
  );
}
