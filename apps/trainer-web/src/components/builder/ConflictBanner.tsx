import { CloudOff } from "lucide-react";
import { formatClockTime } from "@fitbud/core";
import { Button, Modal } from "../ui";

export function ConflictBanner({
  at,
  comparing,
  onCompare,
  onKeepMine,
  keepMineBusy,
}: {
  at: Date | null;
  comparing: boolean;
  onCompare: () => void;
  onKeepMine: () => void;
  keepMineBusy?: boolean;
}) {
  const when = at ? formatClockTime(at) : null;
  return (
    <div className="pb-banner is-warn" role="alert" data-testid="builder-conflict">
      <CloudOff size={18} strokeWidth={1.75} aria-hidden />
      <p>
        Couldn&apos;t save. This plan was changed on another device
        {when ? ` at ${when}` : ""}. Your edits are kept here.
      </p>
      <div className="pb-banner-actions">
        <Button variant="secondary" aria-pressed={comparing} onClick={onCompare}>
          Compare versions
        </Button>
        <Button variant="primary" disabled={keepMineBusy} onClick={onKeepMine}>
          {keepMineBusy ? "Saving…" : "Keep mine"}
        </Button>
      </div>
    </div>
  );
}

export function CompareVersionsModal({
  localSummary,
  remoteSummary,
  onKeepMine,
  onTakeTheirs,
  onClose,
}: {
  localSummary: string[];
  remoteSummary: string[];
  onKeepMine: () => void;
  onTakeTheirs: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title="Compare versions"
      size="lg"
      footer={
        <>
          <span className="ui-sp" />
          <Button variant="secondary" onClick={onTakeTheirs}>
            Take theirs
          </Button>
          <Button variant="primary" onClick={onKeepMine}>
            Keep mine
          </Button>
        </>
      }
    >
      <div className="pb-compare">
        <section>
          <h3>Your edits</h3>
          <ul>
            {localSummary.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </section>
        <section>
          <h3>Saved on the other device</h3>
          <ul>
            {remoteSummary.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </section>
      </div>
    </Modal>
  );
}
