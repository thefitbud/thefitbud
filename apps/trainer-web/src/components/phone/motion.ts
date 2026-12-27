import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}

/** Keeps a screen or sheet on show while it slides away. */
export function usePresence(open: boolean, exitMs: number): "in" | "out" | null {
  const reduced = usePrefersReducedMotion();
  const [state, setState] = useState<"in" | "out" | null>(open ? "in" : null);
  if (open && state !== "in") setState("in");
  if (!open && state === "in") setState(reduced ? null : "out");
  useEffect(() => {
    if (state !== "out") return;
    const timer = setTimeout(() => setState(null), exitMs);
    return () => clearTimeout(timer);
  }, [state, exitMs]);
  return open ? "in" : state;
}

/** Re-renders while something runs: the workout clock and the rest. */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

/** The last thing a closing sheet showed, so it does not empty while it leaves. */
export function useLast<T>(value: T | null): T | null {
  const last = useRef(value);
  if (value != null) last.current = value;
  return value ?? last.current;
}
