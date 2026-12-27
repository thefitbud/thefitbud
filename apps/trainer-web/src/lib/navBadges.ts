const EVENT = "fitbud:nav-badges";

/** The side menu counts again: call after work that takes something off a list. */
export function refreshNavBadges(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onNavBadgesRefresh(run: () => void): () => void {
  window.addEventListener(EVENT, run);
  return () => window.removeEventListener(EVENT, run);
}
