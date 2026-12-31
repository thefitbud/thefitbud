import { useSyncExternalStore } from "react";

export type Greeting = { name: string | null; id: number };

let greeting: Greeting | null = null;
const listeners = new Set<() => void>();

function set(next: Greeting | null) {
  greeting = next;
  listeners.forEach((listener) => listener());
}

/** Someone has just signed in, not merely come back to an open session. */
export function greet(displayName: string | null | undefined) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  set({ name: displayName?.trim().split(/\s+/)[0] || null, id: (greeting?.id ?? 0) + 1 });
}

export function endGreeting() {
  if (greeting) set(null);
}

export function useGreeting() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => greeting,
  );
}
