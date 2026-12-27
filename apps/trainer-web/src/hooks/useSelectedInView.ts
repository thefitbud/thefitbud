import { useLayoutEffect, type RefObject } from "react";

/**
 * On a narrow window a menu is one row that scrolls sideways. This moves it, never the
 * page, so the chosen item is in view.
 */
export function useSelectedInView(strip: RefObject<HTMLElement | null>, selected: string) {
  useLayoutEffect(() => {
    const box = strip.current;
    const item = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !item || box.scrollWidth <= box.clientWidth) return;
    const a = box.getBoundingClientRect();
    const b = item.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) {
      box.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
    }
  }, [strip, selected]);
}
