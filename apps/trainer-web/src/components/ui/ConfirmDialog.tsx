import { AlertTriangle, CircleHelp } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Button } from "./Button";
import { ErrorState } from "./ErrorState";
import { DialogShell } from "./Modal";

type Props = {
  open: boolean;
  onClose: () => void;
  /** A question: "Archive this exercise?" */
  title: string;
  /** One or two plain lines: what happens, and what stays. */
  children?: ReactNode;
  /** The verb: "Archive", never "OK". Left out when there is nothing to do but close. */
  confirmLabel?: string;
  /** While it runs: "Archiving…". */
  busyLabel?: string;
  onConfirm: () => void;
  tone?: "danger" | "neutral";
  icon?: ReactNode;
  busy?: boolean;
  /** It can't be done right now; `error` says why. */
  blocked?: boolean;
  error?: string | null;
  cancelLabel?: string;
  testId?: string;
};

/** A small question before something that is hard to take back. */
export function ConfirmDialog({ open, ...props }: Props) {
  return open ? <OpenConfirm {...props} /> : null;
}

function OpenConfirm({
  onClose,
  title,
  children,
  confirmLabel,
  busyLabel,
  onConfirm,
  tone = "danger",
  icon,
  busy = false,
  blocked = false,
  error,
  cancelLabel = "Cancel",
  testId,
}: Omit<Props, "open">) {
  const titleId = useId();
  const bodyId = useId();
  const danger = tone === "danger";

  return (
    <DialogShell
      size="sm"
      labelledBy={titleId}
      describedBy={bodyId}
      onDismiss={() => {
        if (!busy) onClose();
      }}
      testId={testId}
    >
      <div className="ui-confirm">
        <span className={`ui-tile${danger ? " is-crit" : ""}`} aria-hidden>
          {icon ?? (danger ? <AlertTriangle strokeWidth={1.75} /> : <CircleHelp strokeWidth={1.75} />)}
        </span>
        <h2 id={titleId} className="ui-t-modal">
          {title}
        </h2>
        <div id={bodyId} className="ui-confirm-text">
          {children}
        </div>
        {error ? <ErrorState>{error}</ErrorState> : null}
      </div>
      <footer className="ui-modal-f">
        <Button variant="secondary" autoFocus={danger} disabled={busy} onClick={onClose}>
          {cancelLabel}
        </Button>
        {confirmLabel ? (
          <Button
            variant={danger ? "danger" : "primary"}
            autoFocus={!danger}
            disabled={busy || blocked}
            onClick={onConfirm}
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </Button>
        ) : null}
      </footer>
    </DialogShell>
  );
}
