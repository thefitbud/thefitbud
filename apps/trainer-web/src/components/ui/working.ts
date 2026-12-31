/** A button that waits for its own answer says so: "Saving…", "Signing in…" (D-WEB-51). */
export function isWorking(disabled: boolean | undefined, words: unknown): boolean {
  return Boolean(disabled) && typeof words === "string" && /^\w+ing\b.*…$/.test(words);
}
