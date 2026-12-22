import { useId, useState, type FormEvent } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { Button } from "../ui";

/**
 * Optional feedback on a change in the client's Activity. It is a trainer note
 * shared with the client, anchored to what it is about (`subjectType` and
 * `subjectId`): it reaches the client's updates and the entry stays in the list.
 */
export function useChangeFeedback(input: {
  relationshipId: string;
  subjectType: string;
  subjectId: string;
}) {
  const { relationshipId, subjectType, subjectId } = input;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await apiClient.createTrainerNote(
        relationshipId,
        { body, visibility: "client", subjectType, subjectId },
        createIdempotencyKey(),
      );
      setSent(true);
      setOpen(false);
      setText("");
    } catch (err) {
      // The text stays so a failed send loses nothing.
      setError(userFacingMessage(err, { fallback: "Could not send feedback." }));
    } finally {
      setSending(false);
    }
  }

  function close() {
    setOpen(false);
    setError(null);
  }

  return { open, setOpen, text, setText, sending, sent, error, send, close };
}

export type ChangeFeedback = ReturnType<typeof useChangeFeedback>;

/** The inline form under a row; `label` names what the feedback is about. */
export function ChangeFeedbackForm({
  feedback,
  label,
}: {
  feedback: ChangeFeedback;
  label: string;
}) {
  const fieldId = useId();
  if (!feedback.open) return null;
  return (
    <form onSubmit={(event) => void feedback.send(event)} className="activity-set-feedback">
      <label htmlFor={fieldId}>Feedback for {label}</label>
      <textarea
        id={fieldId}
        value={feedback.text}
        maxLength={4000}
        rows={3}
        onChange={(event) => feedback.setText(event.target.value)}
      />
      {feedback.error ? <p role="alert">{feedback.error}</p> : null}
      <div className="activity-set-feedback-actions">
        <Button type="submit" disabled={feedback.sending || feedback.text.trim() === ""}>
          {feedback.sending ? "Sending…" : "Send feedback"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={feedback.sending}
          onClick={feedback.close}
        >
          Close
        </Button>
      </div>
    </form>
  );
}

/** "Feedback" opener, and the "sent" line shown in the row text. */
export function FeedbackButton({ feedback }: { feedback: ChangeFeedback }) {
  if (feedback.open) return null;
  return (
    <Button type="button" variant="secondary" onClick={() => feedback.setOpen(true)}>
      {feedback.sent ? "Send more feedback" : "Feedback"}
    </Button>
  );
}

export function FeedbackSent({ feedback }: { feedback: ChangeFeedback }) {
  return feedback.sent ? (
    <p className="activity-feed-detail" role="status">
      Feedback sent to the client.
    </p>
  ) : null;
}
