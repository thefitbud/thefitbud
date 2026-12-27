import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./save-bar.css";

/** The row under the scrolling page where the bar lives (`AppShell`). */
export const SAVE_BAR_HOST_ID = "shell-foot";

export const OFFLINE_HINT = "You’re offline. Saving is unavailable until you reconnect.";

/**
 * The one bar that saves a long form (D-WEB-29). It has its own row under the page, so it
 * never covers what is being edited, and a form that has nothing to save has no bar.
 */
export function SaveBar({
  status,
  hint,
  children,
  testId,
}: {
  /** "Unsaved changes", or a pill. */
  status?: ReactNode;
  /** What saving does, or what is still missing. */
  hint?: ReactNode;
  /** The buttons: the way out first, the primary action last. */
  children: ReactNode;
  testId?: string;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setHost(document.getElementById(SAVE_BAR_HOST_ID)), []);
  // The page just became shorter from below: keep the field being typed in on screen.
  useLayoutEffect(() => {
    if (host) document.activeElement?.scrollIntoView?.({ block: "nearest" });
  }, [host]);

  const bar = (
    <footer className="save-bar" data-testid={testId}>
      <div className="save-bar-tx" role="status">
        {status ? <b>{status}</b> : null}
        {hint ? <p data-testid={testId ? `${testId}-hint` : undefined}>{hint}</p> : null}
      </div>
      <div className="save-bar-actions">{children}</div>
    </footer>
  );
  return host ? createPortal(bar, host) : bar;
}
