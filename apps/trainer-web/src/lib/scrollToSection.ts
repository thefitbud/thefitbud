/** Every jump inside a page moves the same way: smoothly, or at once with reduced motion. */
export function scrollToSection(
  target: Element | null | undefined,
  block: ScrollLogicalPosition = "start",
): void {
  const still =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target?.scrollIntoView?.({ behavior: still ? "auto" : "smooth", block });
}
