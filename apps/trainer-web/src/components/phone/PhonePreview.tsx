import { useEffect, useState } from "react";
import { useOptionalAuth } from "../../auth/AuthProvider";
import { todayInTimezone } from "../activity/activityUtils";
import { Button, Modal } from "../ui";
import type { PhoneContent, PhoneStage } from "./PhoneStage";
import "./phone-preview.css";

let stage: typeof PhoneStage | null = null;

/**
 * What the client sees, on a phone the trainer can use (D-WEB-30). The phone, its styles and the
 * app's typeface arrive with the first preview. A failed download leaves the page around it alone.
 */
export function PhonePreview(props: PhoneContent & { switcher?: boolean }) {
  const me = useOptionalAuth()?.me;
  const [Stage, setStage] = useState(() => stage);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Stage || failed) return;
    let live = true;
    import("./PhoneStage").then(
      (loaded) => {
        stage = loaded.PhoneStage;
        if (live) setStage(() => loaded.PhoneStage);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [Stage, failed]);

  return (
    <section className="phone-try" aria-label="Trainee phone preview">
      {Stage ? (
        <Stage
          {...props}
          coachFirst={me?.trainerProfile?.displayName?.trim().split(/\s+/)[0] || "Your coach"}
          today={todayInTimezone(me?.timezone ?? "UTC")}
        />
      ) : (
        <PhoneWaiting onRetry={failed ? () => setFailed(false) : undefined} />
      )}
    </section>
  );
}

/** The shape of the phone until there is something to show on it, or when it did not load. */
export function PhoneWaiting({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="phone-try-in" aria-busy={!onRetry}>
      <div className="phone-try-box">
        <div className="phone-try-wait" />
      </div>
      <div className="phone-try-f">
        <p>{onRetry ? "The phone didn’t load." : "Loading the phone…"}</p>
        {onRetry ? (
          <Button variant="quiet" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The same phone in a dialog, for a page with no room beside it. */
export function PhonePreviewDialog({
  title,
  onClose,
  ...content
}: PhoneContent & { title: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={title}>
      <PhonePreview {...content} switcher />
    </Modal>
  );
}
