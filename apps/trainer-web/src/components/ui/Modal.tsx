import { CircleAlert, X } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";
import { useDialog, useLeave } from "./useDialog";

export type ModalSize = "sm" | "md" | "lg" | "wide";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  /** 420 to confirm, 560 standard, 720 large, 920 for two columns. */
  size?: ModalSize;
  children: ReactNode;
  /** The actions: `ModalCancel`, then the one primary button. */
  footer?: ReactNode;
  /** Left of the actions: a short helper line, or a destructive action. */
  footerNote?: ReactNode;
  /** The save failed: says so where the helper line was, next to the button. */
  error?: string | null;
  /** Something was typed: leaving asks "Discard what you typed?" first. */
  dirty?: boolean;
  /** A save is running: nothing closes the dialog until it is done. */
  busy?: boolean;
  /** Makes the dialog a form, so Enter saves. The primary button is `type="submit"`. */
  onSubmit?: () => void;
  testId?: string;
};

type Leave = (then?: () => void) => void;

const ModalContext = createContext<{ leave: Leave; busy: boolean }>({
  leave: (then) => then?.(),
  busy: false,
});

/**
 * Leaves the dialog the way Cancel does: asks first when something was typed, then
 * runs `then` (or closes). For links inside a dialog that go somewhere else.
 */
export function useModalLeave(): Leave {
  return useContext(ModalContext).leave;
}

/** The Cancel button of a dialog. Asks before it throws typed text away. */
export function ModalCancel({ children = "Cancel" }: { children?: ReactNode }) {
  const { leave, busy } = useContext(ModalContext);
  return (
    <Button variant="secondary" disabled={busy} onClick={() => leave()}>
      {children}
    </Button>
  );
}

/** Centred dialog; a bottom sheet on a phone. Esc, X and a click outside close it. */
export function Modal({ open, ...props }: ModalProps) {
  return open ? <OpenModal {...props} /> : null;
}

function OpenModal({
  onClose,
  title,
  subtitle,
  size = "md",
  children,
  footer,
  footerNote,
  error,
  dirty = false,
  busy = false,
  onSubmit,
  testId,
}: Omit<ModalProps, "open">) {
  const titleId = useId();
  const askId = useId();
  /** What Discard does. Set while the footer asks. */
  const [asking, setAsking] = useState<{ then: () => void } | null>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  const lastField = useRef<HTMLElement | null>(null);

  const leave: Leave = (then) => {
    if (busy) return;
    const go = then ?? onClose;
    if (!dirty) {
      go();
      return;
    }
    if (!asking) cameFrom.current = document.activeElement as HTMLElement | null;
    setAsking({ then: go });
  };

  function keepEditing() {
    setAsking(null);
    // Cancel makes way for the question, so from there the way back is the last field.
    (cameFrom.current?.isConnected ? cameFrom : lastField).current?.focus();
  }

  const body = (
    <>
      <div
        className="ui-modal-b"
        onFocusCapture={(event) => {
          lastField.current = event.target;
          setAsking(null);
        }}
      >
        {children}
      </div>
      {asking ? (
        <footer className="ui-modal-f is-asking">
          <p id={askId} className="ui-modal-note">
            Discard what you typed?
          </p>
          <Button variant="secondary" autoFocus aria-describedby={askId} onClick={keepEditing}>
            Keep editing
          </Button>
          <Button variant="danger" onClick={asking.then}>
            Discard
          </Button>
        </footer>
      ) : footer || footerNote || error ? (
        <footer className="ui-modal-f">
          {error ? (
            <p className="ui-modal-note ui-err" role="alert">
              <CircleAlert className="ui-i" strokeWidth={1.75} aria-hidden />
              {error}
            </p>
          ) : footerNote ? (
            <div className="ui-modal-note">{footerNote}</div>
          ) : null}
          {footer}
        </footer>
      ) : null}
    </>
  );

  return (
    <ModalContext.Provider value={{ leave, busy }}>
      <DialogShell
        size={size}
        labelledBy={titleId}
        onDismiss={() => (asking ? keepEditing() : leave())}
        testId={testId}
      >
        <header className="ui-modal-h">
          <div className="ui-ttl">
            <h2 id={titleId} className="ui-t-modal">
              {title}
            </h2>
            {subtitle ? <p className="ui-sub">{subtitle}</p> : null}
          </div>
          <Button variant="ghost" icon aria-label="Close" disabled={busy} onClick={() => leave()}>
            <X className="ui-i" strokeWidth={1.75} aria-hidden />
          </Button>
        </header>
        {onSubmit ? (
          <form
            className="ui-modal-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              // A dialog opened from inside this one is a child of the form in React.
              event.stopPropagation();
              onSubmit();
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </DialogShell>
    </ModalContext.Provider>
  );
}

/** The scrim, the box and the dialog behaviour, shared with `ConfirmDialog`. */
export function DialogShell({
  size,
  labelledBy,
  describedBy,
  onDismiss,
  testId,
  children,
}: {
  size: ModalSize;
  labelledBy: string;
  describedBy?: string;
  onDismiss: () => void;
  testId?: string;
  children: ReactNode;
}) {
  const scrim = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useDialog(true, onDismiss, box);
  useLeave(scrim, ".ui-modal");

  return createPortal(
    <div
      ref={scrim}
      className="ui-scrim"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault(); // or the browser moves focus off whatever gets it back
        onDismiss();
      }}
    >
      <div
        ref={box}
        className={`ui-modal is-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        data-testid={testId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
