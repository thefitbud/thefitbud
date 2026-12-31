import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Open dialogs, oldest first. Only the last one answers Escape and Tab. */
const stack: symbol[] = [];

/**
 * Focus and Escape for anything that opens over the page. `trap: false` is for a
 * panel beside a page that stays usable (D-WEB-41): Tab may leave it.
 */
export function useDialog(
  open: boolean,
  onClose: () => void,
  ref: RefObject<HTMLElement | null>,
  { trap = true }: { trap?: boolean } = {},
) {
  const trapRef = useRef(trap);
  trapRef.current = trap;

  // Latest onClose lives in a ref so an inline callback (new identity each parent
  // render) never re-runs the effect, which would re-focus the dialog and steal
  // focus from the field being typed in.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Read while rendering: by the time effects run, an autoFocus field inside the
  // dialog already has the focus and the opener is lost.
  const opener = useRef<HTMLElement | null>(null);
  /** What was used last on the page beside an open panel. It can be gone by the time the panel closes. */
  const lastUsed = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) {
    opener.current = document.activeElement as HTMLElement | null;
    lastUsed.current = null;
  }
  wasOpen.current = open;

  useEffect(() => {
    if (!open) return;
    const node = ref.current;
    if (node && !node.contains(document.activeElement)) node.focus();
    const token = Symbol("dialog");
    stack.push(token);

    function onKey(event: KeyboardEvent) {
      if (stack[stack.length - 1] !== token || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !node || !trapRef.current) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => !el.hasAttribute("disabled") && el.tabIndex >= 0 && !el.closest("[hidden], [inert]"),
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === node)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || active === node || !node.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    // Beside a page that stays usable, the way back is the row used last.
    function onFocusIn(event: FocusEvent) {
      if (trapRef.current || stack[stack.length - 1] !== token) return;
      const target = event.target as HTMLElement;
      if (!node?.contains(target) && target.closest("main")) lastUsed.current = target;
    }

    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
      stack.splice(stack.indexOf(token), 1);
      // Focus is only lost when the dialog went away and nothing else took it over,
      // such as a second dialog opening in its place.
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected;
      if (!node?.isConnected && lost) {
        (lastUsed.current?.isConnected ? lastUsed.current : opener.current)?.focus?.();
      }
    };
  }, [open, ref]);
}

/** Side panels that opened in the commit about to be painted. */
const opening = new Set<HTMLElement>();

/**
 * Lets an overlay leave the way it came. React takes the real one out at once, so
 * nothing waits for the animation; a lifeless copy fades in its place. A side panel
 * that gives way to another one doesn't leave: the new content fades in where it stands.
 */
export function useLeave(ref: RefObject<HTMLElement | null>, part?: string) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const isPanel = node.classList.contains("ui-panel");
    if (isPanel) {
      opening.add(node);
      queueMicrotask(() => opening.delete(node));
    }
    return () => {
      const visible = node.offsetWidth > 0;
      const scrolled = [...node.querySelectorAll<HTMLElement>("*")].map((el) => el.scrollTop);
      queueMicrotask(() => {
        if (!visible || node.isConnected) return;
        const [next] = isPanel ? opening : [];
        if (next) next.dataset.swap = "";
        else playLeave(node, scrolled, part);
      });
    };
  }, [ref, part]);
}

function playLeave(node: HTMLElement, scrolled: number[], part: string | undefined) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const copy = node.cloneNode(true) as HTMLElement;
  const was = node.querySelectorAll<HTMLElement>("*");
  const all = copy.querySelectorAll<HTMLElement>("*");
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("ui-leaving");
  for (const el of [copy, ...all]) {
    for (const name of ["id", "role", "data-testid", "aria-label", "for"]) el.removeAttribute(name);
  }
  document.body.append(copy);
  all.forEach((el, index) => {
    if (scrolled[index]) el.scrollTop = scrolled[index];
    if (el instanceof HTMLTextAreaElement) el.value = (was[index] as HTMLTextAreaElement).value;
    if (el instanceof HTMLSelectElement) el.value = (was[index] as HTMLSelectElement).value;
  });
  const moving = part ? copy.querySelector<HTMLElement>(part) : copy;
  // A panel goes back out through the edge it came from, solid all the way.
  if (copy.classList.contains("ui-panel")) {
    const slide = copy.animate(
      { transform: "translateX(calc(100% + 24px))" },
      { duration: 220, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
    );
    slide.onfinish = () => copy.remove();
    slide.oncancel = () => copy.remove();
    return;
  }
  const timing: KeyframeAnimationOptions = { duration: 160, easing: "ease-in", fill: "forwards" };
  moving?.animate({ transform: "translateY(8px)" }, timing);
  const fade = copy.animate({ opacity: 0 }, timing);
  fade.onfinish = () => copy.remove();
  fade.oncancel = () => copy.remove();
}
