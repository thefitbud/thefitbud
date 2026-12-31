import { act } from "@testing-library/react";
import { vi } from "vitest";

/**
 * Stands in for the browser's IntersectionObserver, so a test can bring the end of a
 * list into view. Pair with `vi.unstubAllGlobals()` after the test.
 */
export function watchListEnds() {
  const watching = new Set<() => void>();
  let started = 0;
  class FakeObserver {
    private readonly fire: () => void;
    constructor(callback: IntersectionObserverCallback) {
      this.fire = () =>
        callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        );
    }
    observe(target: Element) {
      // Pictures watch for themselves too; only the ends of lists count here.
      if (!target.classList.contains("ui-endless-mark")) return;
      watching.add(this.fire);
      started += 1;
    }
    disconnect() {
      watching.delete(this.fire);
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return {
    /** The end comes into view; `times` reports it again before anything redraws. */
    reach(times = 1) {
      act(() => {
        for (const fire of [...watching]) for (let i = 0; i < times; i += 1) fire();
      });
    },
    get watching() {
      return watching.size;
    },
    /** How many times a list began to watch for its end. */
    get started() {
      return started;
    },
  };
}
