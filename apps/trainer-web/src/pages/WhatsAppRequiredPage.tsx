import { useState, type FormEvent } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import { normalizeWhatsappE164 } from "@fitbud/core";
import { AuthLayout } from "../auth/AuthLayout";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { Field, TextInput } from "../components/ui";
import { stage1Api } from "../lib/stage1-api";
import {
  parsePhoneInput,
  phoneInputValue,
} from "./client-settings/clientSettingsFormat";

const HINT = "Clients use this to reach you on WhatsApp.";

/**
 * Existing trainers who already have a name but no WhatsApp number see this
 * after sign-in. One field, one button; the workspace stays closed until they save.
 */
export function WhatsAppRequiredPage() {
  const { me, refreshMe, signOut } = useAuth();
  const [whatsapp, setWhatsapp] = useState(() =>
    phoneInputValue(me?.trainerProfile?.whatsappE164 ?? null),
  );
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setFieldError(null);

    const parsed = parsePhoneInput(whatsapp);
    if (parsed.kind === "empty") {
      setFieldError("Add a WhatsApp number so clients can reach you.");
      setSaving(false);
      return;
    }
    if (parsed.kind === "invalid") {
      setFieldError("Enter a valid 10-digit Indian mobile number.");
      setSaving(false);
      return;
    }
    const normalized = normalizeWhatsappE164(parsed.e164);
    if (!normalized) {
      setFieldError("Enter a valid 10-digit Indian mobile number.");
      setSaving(false);
      return;
    }

    const displayName = me?.trainerProfile?.displayName?.trim() ?? "";
    const timezone = me?.timezone ?? "Asia/Kolkata";
    if (!displayName) {
      setError("Could not save profile.");
      setSaving(false);
      return;
    }

    try {
      await stage1Api.updateTrainerProfile({
        displayName,
        whatsappE164: `+${normalized}`,
        timezone,
      });
      await refreshMe();
    } catch (err) {
      setError(userFacingMessage(err, { fallback: "Could not save profile." }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthLayout
      title="Add your WhatsApp number"
      lead=""
      screenTestId="whatsapp-required"
      showGlimpse={false}
      help={
        <button type="button" className="link" onClick={() => void signOut()}>
          Sign out
        </button>
      }
    >
      <form className="auth-form" onSubmit={save}>
        <Field
          label="WhatsApp number"
          help={HINT}
          error={fieldError ?? undefined}
        >
          <TextInput
            prefix="+91"
            type="tel"
            inputMode="numeric"
            placeholder="98765 43210"
            value={whatsapp}
            onChange={setWhatsapp}
            autoComplete="tel-national"
          />
        </Field>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Continue"}
        </Button>
      </form>
    </AuthLayout>
  );
}
