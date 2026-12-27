import { userFacingMessage } from "@fitbud/api-client";
import { useState } from "react";
import { stage1Api } from "../../lib/stage1-api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { Button, Checkbox, Field, Modal, ModalCancel, SelectInput, TextInput } from "../ui";
import "./CoachingLifecycleModals.css";

const REASONS = [
  { value: "", label: "No reason" },
  { value: "completed", label: "Goals reached" },
  { value: "paused", label: "Taking a break" },
  { value: "other", label: "Other" },
];

function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? full;
}

export function CoachingLifecycleModals({
  mode,
  relationshipId,
  traineeName,
  lastPlanTitle,
  onClose,
  onChanged,
}: {
  mode: "end" | "reactivate";
  relationshipId: string;
  traineeName: string;
  traineeGender?: string | null;
  /** Last effective plan title for reactivation copy. */
  lastPlanTitle?: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [endReason, setEndReason] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [intakeUpdate, setIntakeUpdate] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const given = firstName(traineeName);
  const named = confirmName.trim() === traineeName.trim();
  const planRef = lastPlanTitle?.trim()
    ? `${given}'s last plan (${lastPlanTitle.trim()}) is ready to re-assign.`
    : `${given}'s last plan is ready to re-assign when you publish one.`;

  async function confirmEnd() {
    if (!named) return;
    setActing(true);
    setError(null);
    try {
      await stage1Api.endRelationship(
        relationshipId,
        { reason: endReason.trim() || undefined },
        createIdempotencyKey(),
      );
      onChanged();
      onClose();
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Couldn't end coaching. Nothing has changed." }),
      );
    } finally {
      setActing(false);
    }
  }

  async function confirmReactivate() {
    setActing(true);
    setError(null);
    try {
      await stage1Api.requestReactivation(
        relationshipId,
        { intakeUpdateRequested: intakeUpdate },
        createIdempotencyKey(),
      );
      onChanged();
      onClose();
    } catch (err) {
      setError(userFacingMessage(err, { fallback: "Could not start reactivation." }));
    } finally {
      setActing(false);
    }
  }

  if (mode === "end") {
    return (
      <Modal
        open
        onClose={onClose}
        title={`End coaching with ${traineeName}?`}
        busy={acting}
        error={error}
        onSubmit={() => void confirmEnd()}
        footer={
          <>
            <ModalCancel />
            <Button variant="danger" type="submit" disabled={acting || !named}>
              {acting ? "Ending…" : "End coaching"}
            </Button>
          </>
        }
      >
        <div className="ui-form">
          <p className="life-lead">
            {given} keeps the account and history. You&apos;ll both have read-only access. Plans and
            reminders stop today. You can reactivate later.
          </p>
          <Field label="Reason" optional help="Only you see this.">
            <SelectInput value={endReason} onChange={setEndReason} options={REASONS} />
          </Field>
          <Field label={`Type ${traineeName} to confirm`}>
            <TextInput
              autoComplete="off"
              placeholder={traineeName}
              value={confirmName}
              onChange={setConfirmName}
            />
          </Field>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Reactivate coaching with ${traineeName}?`}
      busy={acting}
      error={error}
      onSubmit={() => void confirmReactivate()}
      footer={
        <>
          <ModalCancel />
          <Button type="submit" disabled={acting}>
            {acting ? "Sending…" : "Send reactivation request"}
          </Button>
        </>
      }
    >
      <dl className="life-facts">
        <div>
          <dt>What comes back</dt>
          <dd>
            {given}&apos;s history, your notes, {given}&apos;s intake answers, coaching configuration
            and check-in schedule. {planRef}
          </dd>
        </div>
        <div>
          <dt>What doesn&apos;t</dt>
          <dd>
            Reminders and check-ins start again only after you assign a plan and pick a start date.
            Exceptions that were open when coaching ended stay closed.
          </dd>
        </div>
      </dl>
      <Checkbox checked={intakeUpdate} onChange={setIntakeUpdate}>
        Ask {given} to update the intake
      </Checkbox>
    </Modal>
  );
}
