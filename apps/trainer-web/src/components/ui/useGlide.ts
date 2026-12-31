import { useLayoutEffect, type RefObject } from "react";

/**
 * Tells the CSS where the chosen part of a switch or a row of tabs is, so one mark can
 * slide from the old choice to the new one. The first position is not animated.
 */
export function useGlide(box: RefObject<HTMLElement | null>, chosen = ".is-on") {
  // Every render: the choice, the labels or the counts may have changed.
  useLayoutEffect(() => {
    const root = box.current;
    if (root) place(root, chosen);
  });

  useLayoutEffect(() => {
    const root = box.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(() => place(root, chosen));
    seen.observe(root);
    return () => seen.disconnect();
  }, [box, chosen]);
}

function place(root: HTMLElement, chosen: string) {
  const on = root.querySelector<HTMLElement>(chosen);
  if (!on || on.offsetWidth === 0) {
    delete root.dataset.glide;
    root.style.removeProperty("--glide-w");
    return;
  }
  const fresh = !root.style.getPropertyValue("--glide-w");
  root.style.setProperty("--glide-x", `${on.offsetLeft}px`);
  root.style.setProperty("--glide-y", `${on.offsetTop}px`);
  root.style.setProperty("--glide-w", `${on.offsetWidth}px`);
  root.style.setProperty("--glide-h", `${on.offsetHeight}px`);
  if (fresh) requestAnimationFrame(() => (root.dataset.glide = ""));
}
