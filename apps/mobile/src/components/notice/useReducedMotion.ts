import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** The last answer, so a screen that opens later starts from it and not from false. */
let known = false;

/**
 * The system "Reduce motion" setting, live. False until the first answer and
 * when the platform cannot tell; a failed read never throws.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(known);
  useEffect(() => {
    let alive = true;
    const learn = (value: boolean) => {
      known = Boolean(value);
      if (alive) setReduced(known);
    };
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(learn)
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener?.("reduceMotionChanged", learn);
    return () => {
      alive = false;
      subscription?.remove?.();
    };
  }, []);
  return reduced;
}
