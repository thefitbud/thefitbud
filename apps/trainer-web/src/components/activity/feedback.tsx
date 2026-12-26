import { useId, useState, type FormEvent } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { Button } from "../ui";

export type FeedbackAbout = { subjectType: string; subjectId: string; label: string };

/** Typed but not sent, by what it is about: closing the panel must not lose it. */
const unsent = new Map<string, string>();

/**
 * Optional feedback on what the client logged. It is a trainer note shared with
 * the client, anchored to what it is about (`subjectType` and `subjectId`): it
 * reaches the client's updates, and the entry stays in the list.
 */
export function FeedbackForm({
  relationshipId,
  about,
}: {
  relationshipId: string;
  about: FeedbackAbout;
}) {
  const fieldId = useId();
  const key = `${about.subjectType}:${about.subjectId}`;
  const [text, setText] = useState(() => unsent.get(key) ?? "");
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
        {
          body,
          visibility: "client",
          subjectType: about.subjectType,
          subjectId: about.subjectId,
        },
        createIdempotencyKey(),
      );
      setSent(true);
      setText("");
      unsent.delete(key);
    } catch (err) {
      // The text stays so a failed send loses nothing.
      setError(userFacingMessage(err, { fallback: "Could not send feedback." }));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={(event) => void send(event)} className="act-feedback">
      <label htmlFor={fieldId}>Feedback for {about.label}</label>
      <textarea
        id={fieldId}
        value={text}
        maxLength={4000}
        rows={3}
        placeholder="Optional. The client sees it in their updates."
        onChange={(event) => {
          setText(event.target.value);
          unsent.set(key, event.target.value);
          setSent(false);
        }}
      />
      {error ? <p role="alert">{error}</p> : null}
      <div className="act-feedback-end">
        {sent ? <span role="status">Feedback sent to the client.</span> : null}
        <Button type="submit" disabled={sending || text.trim() === ""}>
          {sending ? "Sending…" : "Send feedback"}
        </Button>
      </div>
    </form>
  );
}
