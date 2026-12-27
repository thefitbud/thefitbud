import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { usePrefersReducedMotion } from "./motion";

/** The whole device: a 393 × 852 screen inside a 13 px body. */
const DEVICE = { width: 419, height: 878 };

/** Fits the device to its box. The layout inside stays 393 × 852 at every size. */
function useScale(ref: RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => {
      const { clientWidth, clientHeight } = box;
      if (!clientWidth || !clientHeight) return;
      setScale(Math.min(1, clientWidth / DEVICE.width, clientHeight / DEVICE.height));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [ref]);
  return scale;
}

/** Lets a mouse push the screen the way a thumb does, with a short glide. Touch already does. */
function useDragScroll(scale: number, reduced: boolean) {
  const drag = useRef<{ pane: HTMLElement; y: number; top: number; at: number; speed: number; moved: boolean } | null>(
    null,
  );
  const glide = useRef(0);
  const swallowClick = useRef(false);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    cancelAnimationFrame(glide.current);
    swallowClick.current = false;
    const target = event.target as HTMLElement;
    if (event.pointerType !== "mouse" || event.button !== 0 || target.closest("input, textarea")) return;
    const pane = target.closest<HTMLElement>("[data-phone-scroll]");
    if (!pane) return;
    drag.current = { pane, y: event.clientY, top: pane.scrollTop, at: event.timeStamp, speed: 0, moved: false };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const held = drag.current;
    if (!held) return;
    const top = held.top - (event.clientY - held.y) / scale;
    if (!held.moved && Math.abs(top - held.top) < 6) return;
    if (!held.moved) {
      held.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const elapsed = Math.max(1, event.timeStamp - held.at);
    held.speed = 0.7 * ((top - held.pane.scrollTop) / elapsed) + 0.3 * held.speed;
    held.at = event.timeStamp;
    held.pane.scrollTop = top;
  }

  function onPointerEnd(event: PointerEvent<HTMLElement>) {
    const held = drag.current;
    drag.current = null;
    if (!held?.moved) return;
    swallowClick.current = true;
    if (reduced || event.timeStamp - held.at > 60) return;
    let { speed } = held;
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = now - last;
      last = now;
      held.pane.scrollTop += speed * elapsed;
      speed *= 0.994 ** elapsed;
      if (Math.abs(speed) > 0.02) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!swallowClick.current || event.detail === 0) return;
    swallowClick.current = false;
    event.stopPropagation();
    event.preventDefault();
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onClickCapture,
  };
}

function StatusBar() {
  return (
    <div className="phn-status" aria-hidden="true">
      <span className="phn-time">9:41</span>
      <span className="phn-island">
        <i />
      </span>
      <span className="phn-signals">
        <svg width="19" height="12" viewBox="0 0 19 12" fill="currentColor">
          <rect x="0" y="7.5" width="3.2" height="4.5" rx="1" />
          <rect x="5" y="5" width="3.2" height="7" rx="1" />
          <rect x="10" y="2.5" width="3.2" height="9.5" rx="1" />
          <rect x="15" y="0" width="3.2" height="12" rx="1" />
        </svg>
        <svg width="17" height="12" viewBox="0 0 17 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M1.4 4.3a10 10 0 0 1 14.2 0M4 7a6.3 6.3 0 0 1 9 0" />
          <circle cx="8.5" cy="10.2" r="1.7" fill="currentColor" stroke="none" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x=".5" y=".5" width="23" height="12" rx="3.8" stroke="currentColor" opacity=".38" />
          <path d="M25 4.4v4.2c.8-.3 1.4-1.2 1.4-2.1S25.8 4.7 25 4.4Z" fill="currentColor" opacity=".45" />
          <rect x="2" y="2" width="20" height="9" rx="2.4" fill="currentColor" />
        </svg>
      </span>
    </div>
  );
}

export function PhoneFrame({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const scale = useScale(box);
  const reduced = usePrefersReducedMotion();
  const drag = useDragScroll(scale, reduced);
  return (
    <div className="phn-box" ref={box}>
      <div className="phn-place" style={{ width: DEVICE.width * scale, height: DEVICE.height * scale }}>
        <div className="phn-device" style={{ transform: `scale(${scale})` }}>
          <i className="phn-key is-action" />
          <i className="phn-key is-up" />
          <i className="phn-key is-down" />
          <i className="phn-key is-power" />
          <div className="phn-screen" {...drag}>
            {children}
            <StatusBar />
            <i className="phn-home" />
          </div>
        </div>
      </div>
    </div>
  );
}
