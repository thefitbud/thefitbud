import { X } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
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
  /** Dims the page behind; a click there closes the panel. */
  scrim?: boolean;
  testId?: string;
};

/** Docked right panel for reading one item beside its list. Editing is a `Modal`. */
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
  scrim,
  testId,
}: Omit<Props, "open">) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  useDialog(true, onClose, panel);
  useLeave(shade);
  useLeave(panel);

  return createPortal(
    <>
      {scrim ? (
        <div ref={shade} className="ui-panel-scrim" role="presentation" onClick={onClose} />
      ) : null}
      <aside
        ref={panel}
        className="ui-panel"
        role="dialog"
        aria-modal="true"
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
      </aside>
    </>,
    document.body,
  );
}
