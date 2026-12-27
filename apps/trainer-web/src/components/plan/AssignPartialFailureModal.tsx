import { AlertTriangle } from "lucide-react";
import { formatCivilDate } from "@fitbud/core";
import { ConfirmDialog } from "../ui";

/**
 * Frame 157: plan published successfully, workout reminders did not set.
 * The plan is live; only reminder setup needs a retry.
 */
export function AssignPartialFailureModal({
  planTitle,
  traineeFirstName,
  startLocalDate,
  acting = false,
  onLater,
  onRetry,
}: {
  planTitle: string;
  traineeFirstName: string;
  traineeGender?: string | null;
  /** Trainee-local civil start date (YYYY-MM-DD). */
  startLocalDate: string;
  acting?: boolean;
  onLater: () => void;
  onRetry: () => void;
}) {
  return (
    <ConfirmDialog
      open
      tone="neutral"
      icon={<AlertTriangle strokeWidth={1.75} />}
      title="Plan published, reminders not set"
      cancelLabel="Later"
      confirmLabel="Retry reminders"
      busyLabel="Retrying…"
      busy={acting}
      onClose={onLater}
      onConfirm={onRetry}
      testId="screen-TW-16-partial"
    >
      <p>
        {planTitle} is live for {traineeFirstName} from {formatCivilDate(startLocalDate)}. We
        couldn&apos;t set {traineeFirstName}&apos;s workout reminders.
      </p>
      <p>
        {traineeFirstName} can still see and log the sessions. Try setting reminders again, or set
        them later from Configuration.
      </p>
    </ConfirmDialog>
  );
}
