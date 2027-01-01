import { useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { normalizeWhatsappE164 } from "@fitbud/core";
import type {
  TrainerProfile,
  UpdateTrainerProfileRequest,
} from "@fitbud/contracts";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { AuthPage, InlineError } from "../screens/auth/authParts";
import { reportError } from "../lib/reportError";

type ProfileWriter = {
  updateTrainerProfile(
    body: UpdateTrainerProfileRequest,
  ): Promise<TrainerProfile>;
};

const HINT = "Clients use this to reach you on WhatsApp.";

/**
 * Trainers without a WhatsApp number cannot open the trainer app until they
 * save one. One field and one button when they already have a name.
 */
export function WhatsAppRequiredScreen() {
  const { me, api, reloadMe, signOut } = useAuth();
  const needsName = !(me?.trainerProfile?.displayName ?? "").trim();
  const [name, setName] = useState(me?.trainerProfile?.displayName ?? "");
  const [mobile, setMobile] = useState(me?.trainerProfile?.whatsappE164 ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();

  async function onSave() {
    const displayName = (needsName ? name : me?.trainerProfile?.displayName ?? "").trim();
    if (needsName && !displayName) {
      setError("Enter the name your clients see.");
      return;
    }
    const digits = normalizeWhatsappE164(mobile);
    if (!mobile.trim()) {
      setFieldError("Add a WhatsApp number so clients can reach you.");
      return;
    }
    if (!digits) {
      setFieldError("Enter a valid WhatsApp number.");
      return;
    }
    const timezone = me?.timezone;
    if (!timezone) {
      setError("Couldn't save your profile. Try again.");
      return;
    }
    setSaving(true);
    setError(null);
    setFieldError(undefined);
    try {
      await (api as unknown as ProfileWriter).updateTrainerProfile({
        displayName,
        whatsappE164: `+${digits}`,
        timezone,
      });
      await reloadMe();
    } catch (err) {
      if (!(err instanceof ApiClientError)) {
        reportError("trainer-whatsapp-required", err);
      }
      setError(
        userFacingMessage(err, {
          fallback: "Couldn't save your profile. Try again.",
        }),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthPage
      brand
      title="Add your WhatsApp number"
      subtitle={HINT}
      testID="whatsapp-required"
      footer={
        <>
          {error ? <InlineError message={error} testID="whatsapp-required-error" /> : null}
          <Button
            label="Continue"
            loading={saving}
            onPress={() => {
              void onSave();
            }}
          />
          <Button label="Sign out" variant="tertiary" disabled={saving} onPress={signOut} />
        </>
      }
    >
      {needsName ? (
        <Field
          label="Name"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
      ) : null}
      <Field
        label="WhatsApp number"
        value={mobile}
        onChangeText={setMobile}
        keyboardType="phone-pad"
        hint={HINT}
        error={fieldError}
      />
    </AuthPage>
  );
}
