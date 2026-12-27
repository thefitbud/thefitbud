import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import {
  CLIENT_DISPLAY_NAME_MAX_LENGTH,
  type ClientSettingsResponse,
  type UpdateClientBasicsRequest,
} from "@fitbud/contracts";
import {
  Button,
  Field,
  Modal,
  ModalCancel,
  OfflineBanner,
  TextInput,
  useModalLeave,
} from "../../components/ui";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { parsePhoneInput, phoneInputValue } from "./clientSettingsFormat";

type FieldErrors = { name?: string; phone?: string };

/**
 * Frame 210: edit the trainer-owned client name and contact phone on this
 * coaching relationship (Z6-8b, D-W8-10). The client's own profile name and
 * sign-in phone never change, and the goal stays in Plan › Coaching setup.
 */
export function EditBasicsModal({
  relationshipId,
  settings,
  online,
  onClose,
  onSaved,
}: {
  relationshipId: string;
  settings: ClientSettingsResponse;
  online: boolean;
  onClose: () => void;
  onSaved: (next: ClientSettingsResponse) => void;
}) {
  const { basics } = settings;
  const initialName = basics.clientDisplayName ?? basics.displayName;
  const initialPhone = basics.contactPhoneE164 ?? basics.phoneE164;

  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(phoneInputValue(initialPhone));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  // One key per logical save: a retry of the same change reuses it.
  const keyRef = useRef<{ body: string; key: string } | null>(null);

  function buildBody():
    | { kind: "errors"; errors: FieldErrors }
    | { kind: "unchanged" }
    | { kind: "ok"; body: UpdateClientBasicsRequest } {
    const nextErrors: FieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) nextErrors.name = "Enter a name.";
    else if (trimmedName.length > CLIENT_DISPLAY_NAME_MAX_LENGTH) {
      nextErrors.name = `Use ${CLIENT_DISPLAY_NAME_MAX_LENGTH} characters or fewer.`;
    }
    const parsedPhone = parsePhoneInput(phone);
    if (parsedPhone.kind === "invalid") {
      nextErrors.phone =
        "Enter a 10-digit mobile number, or start with + and the country code.";
    }
    if (nextErrors.name || nextErrors.phone) {
      return { kind: "errors", errors: nextErrors };
    }

    const body: { displayName?: string; contactPhone?: string | null } = {};
    if (trimmedName !== initialName) body.displayName = trimmedName;
    if (parsedPhone.kind === "ok" && parsedPhone.e164 !== initialPhone) {
      body.contactPhone = parsedPhone.e164;
    }
    // Clearing the field clears only a contact phone the trainer saved; the
    // sign-in phone shown when none is saved cannot be removed here.
    if (parsedPhone.kind === "empty" && basics.contactPhoneE164 !== null) {
      body.contactPhone = null;
    }
    if (body.displayName === undefined && body.contactPhone === undefined) {
      return { kind: "unchanged" };
    }
    return { kind: "ok", body };
  }

  async function submit() {
    if (saving || !online) return;
    setSaveError(null);
    const result = buildBody();
    if (result.kind === "errors") {
      setErrors(result.errors);
      // Move focus to the first invalid field so its error is announced.
      (result.errors.name ? nameRef : phoneRef).current?.focus();
      return;
    }
    setErrors({});
    if (result.kind === "unchanged") {
      onClose();
      return;
    }
    const body = result.body;
    const bodyKey = JSON.stringify(body);
    if (keyRef.current?.body !== bodyKey) {
      keyRef.current = { body: bodyKey, key: createIdempotencyKey() };
    }
    setSaving(true);
    try {
      const next = await apiClient.updateClientBasics(
        relationshipId,
        body,
        keyRef.current.key,
      );
      keyRef.current = null;
      onSaved(next);
    } catch (err) {
      // Only the API's own curated message is shown verbatim (AGENTS.md).
      setSaveError(
        userFacingMessage(err, { fallback: "Couldn't save. Try again." }),
      );
    } finally {
      setSaving(false);
    }
  }

  const setup = `/clients/${relationshipId}/configure`;

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit basic details"
      dirty={name !== initialName || phone !== phoneInputValue(initialPhone)}
      busy={saving}
      error={saveError}
      onSubmit={() => void submit()}
      testId="client-basics-drawer"
      footer={
        <>
          <ModalCancel />
          <Button type="submit" disabled={saving || !online}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </>
      }
    >
      <div className="ui-form">
        {!online ? <OfflineBanner>You&apos;re offline. Reconnect to save.</OfflineBanner> : null}
        <Field
          label="Name"
          error={errors.name}
          help="Shown on Home, Clients and in WhatsApp drafts."
        >
          <TextInput
            autoFocus
            inputRef={nameRef}
            value={name}
            maxLength={CLIENT_DISPLAY_NAME_MAX_LENGTH + 20}
            autoComplete="off"
            onChange={setName}
          />
        </Field>
        <Field
          label="Phone · WhatsApp"
          error={errors.phone}
          help="Message on WhatsApp opens this number."
        >
          <TextInput
            inputRef={phoneRef}
            type="tel"
            inputMode="tel"
            prefix={phone.trim().startsWith("+") ? null : "+91"}
            value={phone}
            autoComplete="off"
            onChange={setPhone}
          />
        </Field>
        <p className="ui-help">
          Goal, start weight and diet preference are coaching details: edit them in{" "}
          <LeaveLink to={setup}>Plan › Coaching setup</LeaveLink>.
        </p>
      </div>
    </Modal>
  );
}

/** Goes somewhere else, but asks first when something was typed. */
function LeaveLink({ to, children }: { to: string; children: ReactNode }) {
  const leave = useModalLeave();
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      onClick={(event: MouseEvent) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        leave(() => navigate(to));
      }}
    >
      {children}
    </Link>
  );
}
