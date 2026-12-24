import { AppState } from "react-native";

/**
 * When the person last opened the app: a cold start, or a return from the
 * background. A glance at Control Centre or a system prompt (`inactive`) is
 * not a new visit.
 *
 * In-app banners use it to announce only what arrives while the app is open.
 * Anything older was already pushed, and waits on Today and in Notifications.
 */
let openedAt = Date.now();
let leftApp = false;

/** Starts a new visit; the app-state listener below calls it, and tests. */
export function markAppOpened(at: number = Date.now()): void {
  openedAt = at;
}

AppState.addEventListener("change", (next) => {
  if (next === "background") leftApp = true;
  else if (next === "active" && leftApp) {
    leftApp = false;
    markAppOpened();
  }
});

/** True when `instant` (ISO text or ms) is after the app was last opened. */
export function isSinceAppOpened(instant: string | number): boolean {
  const at = typeof instant === "number" ? instant : Date.parse(instant);
  return at >= openedAt;
}
