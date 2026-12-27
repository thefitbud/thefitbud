import { useEffect, useRef, type RefObject } from "react";

/**
 * Keys and dismissal for a drop-down list: the chosen (or first) row takes the focus,
 * arrows, Home and End move, Escape goes back to the button, Tab and a press outside
 * close it. `root` holds both the button and the list.
 */
export function useMenu(open: boolean, onClose: () => void, root: RefObject<HTMLElement | null>) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const rows = () =>
      [
        ...(root.current?.querySelectorAll<HTMLElement>(
          ':is([role^="menuitem"], [role="option"]):not(:disabled)',
        ) ?? []),
      ];
    const trigger = () => root.current?.querySelector<HTMLElement>("[aria-expanded]");
    const chosen = rows().find((row) =>
      ["aria-checked", "aria-selected"].some((name) => row.getAttribute(name) === "true"),
    );
    (chosen ?? rows()[0])?.focus({ preventScroll: true });

    function onPress(event: PointerEvent | MouseEvent) {
      if (!root.current?.contains(event.target as Node)) onCloseRef.current();
    }

    function onKey(event: KeyboardEvent) {
      if (event.key === "Tab") {
        trigger()?.focus({ preventScroll: true });
        onCloseRef.current();
        return;
      }
      const list = rows();
      const at = list.indexOf(document.activeElement as HTMLElement);
      let next: number;
      if (event.key === "ArrowDown") next = at + 1;
      else if (event.key === "ArrowUp") next = at < 0 ? list.length - 1 : at - 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = list.length - 1;
      else if (event.key === "Escape") {
        // The dialog or panel around the menu stays open.
        event.preventDefault();
        event.stopPropagation();
        trigger()?.focus({ preventScroll: true });
        onCloseRef.current();
        return;
      } else return;
      event.preventDefault();
      event.stopPropagation();
      list[(next + list.length) % list.length]?.focus();
    }

    document.addEventListener("pointerdown", onPress);
    document.addEventListener("mousedown", onPress);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      document.removeEventListener("mousedown", onPress);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, root]);
}
