/**
 * One rule for a client's initials and colour, so the same person looks the same on
 * Home, Clients, Check-ins, Templates, the review panel and their own page (D-WEB-6).
 * Tones 1..6 are the kit's `ui-av1`..`ui-av6`.
 */
export function clientTone(name: string): number {
  const key = name.trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return (hash % 6) + 1;
}

/** Class for the tone; add it next to the element's own size class. */
export function clientToneClass(name: string): string {
  return `ui-av${clientTone(name)}`;
}
