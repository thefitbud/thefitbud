import { useSyncExternalStore } from "react";

/** Not running, the welcome card, or the number of the stop that is lit. */
export type TourAt = null | "welcome" | number;

const SEEN_KEY = "fitbud.tour";

let at: TourAt = null;
const listeners = new Set<() => void>();

export function goToStop(next: TourAt) {
  if (next === at) return;
  at = next;
  listeners.forEach((listener) => listener());
}

export function useTour(): TourAt {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => at,
  );
}

/** Once per browser: a second offer would only be in the way. */
export function tourSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    // Storage is blocked: the tour could never be remembered, so it is not offered.
    return true;
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "seen");
  } catch {
    // Nothing to keep; Help still starts the tour.
  }
}
