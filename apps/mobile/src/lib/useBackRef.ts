import { useEffect, type MutableRefObject } from "react";

/**
 * Hands a screen's own way back (it saves or asks first) to the layer it is
 * drawn in, for VoiceOver's scrub gesture.
 */
export type BackRef = MutableRefObject<(() => void) | null>;

export function useBackRef(ref: BackRef | undefined, back: () => void, enabled = true) {
  useEffect(() => {
    if (ref && enabled) ref.current = back;
  });
}
