type Listener = (event: PopStateEvent) => void;

const listeners = new Set<Listener>();

/*
 * The router leaves the page as soon as it hears of the browser's Back. Listeners on
 * the window run in the order they were added, so this one is added when the app
 * loads (`main.tsx` imports it first), before the router's own.
 */
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (event) => {
    for (const listener of [...listeners]) listener(event);
  });
}

/**
 * Runs `listener` on the browser's Back and Forward while the page is still there.
 * `event.stopImmediatePropagation()` keeps the router from hearing of it.
 */
export function onBeforeBack(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
