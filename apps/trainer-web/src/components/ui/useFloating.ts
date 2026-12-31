import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const GAP = 6;
const EDGE = 8;

/**
 * What an open list or calendar belongs to: the dialog its button is in, whose readers
 * hear nothing outside it, or the page. Where it shows is the same either way.
 */
export function floatsIn(anchor: HTMLElement | null): HTMLElement {
  return anchor?.closest<HTMLElement>('[aria-modal="true"]') ?? document.body;
}

/**
 * Keeps an open list or calendar beside its button. It sits in the browser's top
 * layer, so no card, table or dialog can cut it off, and turns upwards when there is
 * more room above. Follows the page when it scrolls and closes on a press elsewhere.
 */
export function useFloating(
  open: boolean,
  onClose: () => void,
  anchor: RefObject<HTMLElement | null>,
  floating: RefObject<HTMLElement | null>,
  { maxHeight = 360 }: { maxHeight?: number } = {},
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const box = floating.current;
    const from = anchor.current;
    if (!open || !box || !from) return;
    if (box.showPopover) {
      box.setAttribute("popover", "manual");
      box.showPopover();
    }

    function place() {
      if (!box || !from) return;
      const at = from.getBoundingClientRect();
      const below = window.innerHeight - at.bottom - GAP - EDGE;
      const above = at.top - GAP - EDGE;
      box.style.minWidth = `${at.width}px`;
      box.style.maxHeight = "none";
      const wanted = Math.min(box.scrollHeight, maxHeight);
      const up = below < wanted && above > below;
      const room = Math.max(up ? above : below, 120);
      box.dataset.side = up ? "top" : "bottom";
      box.style.maxHeight = `${Math.min(room, maxHeight)}px`;
      box.style.top = up ? "auto" : `${at.bottom + GAP}px`;
      box.style.bottom = up ? `${window.innerHeight - at.top + GAP}px` : "auto";
      const width = box.offsetWidth;
      const left = Math.min(at.left, document.documentElement.clientWidth - width - EDGE);
      box.style.left = `${Math.max(EDGE, left)}px`;
    }

    place();
    window.addEventListener("resize", place);
    const onScroll = (event: Event) => {
      if (!box.contains(event.target as Node)) place();
    };
    document.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [open, anchor, floating, maxHeight]);

  useEffect(() => {
    if (!open) return;
    function onPress(event: PointerEvent) {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !floating.current?.contains(target)) {
        onCloseRef.current();
      }
    }
    document.addEventListener("pointerdown", onPress, true);
    return () => document.removeEventListener("pointerdown", onPress, true);
  }, [open, anchor, floating]);
}
