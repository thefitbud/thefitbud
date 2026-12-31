/**
 * Trainer's "Home updates" preference: whether Home shows the Recent changes card. Off
 * until the trainer asks for it (D-WEB-42); every change is also under Clients › Updates
 * and on the client's own page. Kept in this browser per trainer, like Units.
 */
function storageKey(userId: string): string {
  return `fitbud.trainer.home-updates.${userId}`;
}

export function readHomeUpdates(userId: string): boolean {
  try {
    return localStorage.getItem(storageKey(userId)) === "on";
  } catch {
    return false;
  }
}

export function writeHomeUpdates(userId: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(storageKey(userId), "on");
    else localStorage.removeItem(storageKey(userId));
  } catch {
    // Storage blocked: the preference simply stays at its default.
  }
}
