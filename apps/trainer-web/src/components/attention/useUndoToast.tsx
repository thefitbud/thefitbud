import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Toast } from "../ui/Toast";

/** One message at a time at the foot of the page, for five seconds, with Undo if it has one. */
export function useUndoToast(): {
  toast: ReactNode;
  say: (message: string, undo?: () => void) => void;
  clear: () => void;
} {
  const [shown, setShown] = useState<{ message: string; undo?: () => void } | null>(null);
  const timer = useRef(0);
  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    setShown(null);
  }, []);
  const say = useCallback((message: string, undo?: () => void) => {
    window.clearTimeout(timer.current);
    setShown({ message, undo });
    timer.current = window.setTimeout(() => setShown(null), 5000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    toast: shown ? (
      <Toast
        message={shown.message}
        actionLabel={shown.undo ? "Undo" : undefined}
        onAction={shown.undo}
      />
    ) : null,
    say,
    clear,
  };
}
