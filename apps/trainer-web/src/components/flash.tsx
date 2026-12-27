import { useCallback, useSyncExternalStore } from "react";
import { Toast } from "./ui";

/**
 * A short confirmation that outlives the page it was said on: "Template saved" is
 * read on the page the save leads to.
 */
let message: string | null = null;
const listeners = new Set<() => void>();

export function flash(next: string | null): void {
  message = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function FlashToast() {
  const shown = useSyncExternalStore(subscribe, () => message);
  const dismiss = useCallback(() => flash(null), []);
  return shown ? <Toast key={shown} message={shown} onDismiss={dismiss} /> : null;
}
