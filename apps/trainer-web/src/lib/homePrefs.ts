/**
 * Trainer's "Home updates" preference: whether Home shows the Recent changes
 * card. On by default. Kept in this browser per trainer, like Units.
 */
function storageKey(userId: string): string {
  return `fitbud.trainer.home-updates.${userId}`;
}

export function readHomeUpdates(userId: string): boolean {
  try {
    return localStorage.getItem(storageKey(userId)) !== "off";
  } catch {
    return true;
  }
}

export function writeHomeUpdates(userId: string, on: boolean): void {
  try {
    if (on) localStorage.removeItem(storageKey(userId));
    else localStorage.setItem(storageKey(userId), "off");
  } catch {
    // Storage blocked: the preference simply stays at its default.
  }
}
