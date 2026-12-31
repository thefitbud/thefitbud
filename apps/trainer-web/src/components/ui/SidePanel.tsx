import { X } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { Button } from "./Button";
import { useDialog, useLeave } from "./useDialog";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Left of the title: whose item this is. */
  lead?: ReactNode;
  /** Under the title: the day, whose it is. */
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
};

/** From this width up the panel floats beside its page; below it the panel is the page. */
export const PANEL_BESIDE = "(min-width: 640px)";

/** Whether an open panel leaves the page behind it readable and usable (D-WEB-41). */
export function usePanelBeside(): boolean {
  return useMediaQuery(PANEL_BESIDE);
}

/**
 * The panel for reading one item beside its list (D-WEB-41). It floats over the right
 * edge and the page behind stays as it was: another row can be clicked while it is
 * open. Escape and ✕ close it. Editing is a `Modal`.
 */
export function SidePanel({ open, ...props }: Props) {
  return open ? <OpenPanel {...props} /> : null;
}

function OpenPanel({
  onClose,
  title,
  lead,
  sub,
  children,
  footer,
  testId,
}: Omit<Props, "open">) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const beside = usePanelBeside();
  useDialog(true, onClose, panel, { trap: !beside });
  useLeave(panel);

  return createPortal(
    <aside
      ref={panel}
      className="ui-panel"
      role="dialog"
      aria-modal={!beside}
      aria-labelledby={titleId}
      tabIndex={-1}
      data-testid={testId}
    >
      <header className="ui-modal-h">
        {lead}
        <div className="ui-ttl">
          <h2 id={titleId} className="ui-t-modal">
            {title}
          </h2>
          {sub ? <div className="ui-sub">{sub}</div> : null}
        </div>
        <Button variant="ghost" icon aria-label="Close panel" onClick={onClose}>
          <X className="ui-i" strokeWidth={1.75} aria-hidden />
        </Button>
      </header>
      <div className="ui-modal-b">{children}</div>
      {footer ? <footer className="ui-modal-f">{footer}</footer> : null}
    </aside>,
    document.body,
  );
}
