import { useState } from "react";
import { View } from "react-native";
import { KeyRound } from "lucide-react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { spacing } from "@fitbud/ui-mobile";
import { Text } from "../components/Text";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { reportError } from "../lib/reportError";
import { CURRENT_WRONG_COPY } from "../trainee/settings/PasswordScreen";
import type {
  TrainerProfile,
  UpdateTrainerProfileRequest,
} from "@fitbud/contracts";
import { Screen } from "../components/Screen";
import { Field } from "../components/Field";
import { PrimaryButton } from "../components/PrimaryButton";
import { M2Group, M2Page, M2Row } from "../trainee/settings/m2";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { stage1Api } from "../lib/stage1Api";

/** `PUT /me/trainer-profile` is installed on the client at runtime (api-client stage1-augment) but is not in the typed wrappers. */
type ProfileWriter = {
  updateTrainerProfile(
    body: UpdateTrainerProfileRequest,
  ): Promise<TrainerProfile>;
};

type Props = {
  onBack: () => void;
  /** Overrides the built-in password flow (tests, future shells). */
  onChangePassword?: () => void;
};

/** Frame 55 shows "India (IST)". Other zones show their zone name as stored (no picker exists yet). */
export function timezoneLabel(zone: string | null | undefined): string {
  if (!zone) return "—";
  if (zone === "Asia/Kolkata" || zone === "Asia/Calcutta") return "India (IST)";
  return zone;
}

/** Frame 55: "Current password, then a new one". Calls the signed-in password change. */
export function ChangePasswordForm({ onBack }: { onBack: () => void }) {

  const styles = useStyles();
  const { api } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit() {
    if (current.length < 8 || next.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await stage1Api(api).setPassword({
        currentPassword: current,
        newPassword: next,
      });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "INVALID_CREDENTIALS") {
        // Password-change context: not the sign-in INVALID_CREDENTIALS line.
        setError(CURRENT_WRONG_COPY);
      } else {
        if (!(err instanceof ApiClientError)) {
          reportError("trainer-password-change", err);
        }
        setError(
          userFacingMessage(err, {
            fallback: "Couldn't update the password. Try again.",
          }),
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      v3
      title="Change password"
      chrome="app"
      subtitle="Current password, then a new one"
    >
      {error ? <ErrorBanner message={error} /> : null}
      {done ? (
        <View style={styles.formStack}>
          <Text variant="subhead">Password updated.</Text>
          <PrimaryButton label="Done" onPress={onBack} />
        </View>
      ) : (
        <View style={styles.formStack}>
          <Field
            label="Current password"
            value={current}
            onChangeText={setCurrent}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />
          <Field
            label="New password"
            value={next}
            onChangeText={setNext}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            hint="At least 8 characters"
          />
          <PrimaryButton
            label="Update password"
            loading={saving}
            onPress={() => {
              void onSubmit();
            }}
          />
          <PrimaryButton label="Cancel" variant="ghost" onPress={onBack} />
        </View>
      )}
    </Screen>
  );
}

export function TrainerProfileScreen({ onBack, onChangePassword }: Props) {

  const theme = useTheme();
  const { me, api, reloadMe } = useAuth();
  const profile = me?.trainerProfile;
  const [name, setName] = useState(profile?.displayName ?? "");
  const [mobile, setMobile] = useState(profile?.whatsappE164 ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);

  if (passwordOpen) {
    return <ChangePasswordForm onBack={() => setPasswordOpen(false)} />;
  }

  const timezone = me?.timezone ?? null;
  const dirty =
    name.trim() !== (profile?.displayName ?? "") ||
    (mobile.trim() || null) !== (profile?.whatsappE164 ?? null);
  const canSave =
    dirty && name.trim().length > 0 && !saving && timezone !== null;

  async function onSave() {
    if (!canSave || timezone === null) return;
    const mobileTrim = mobile.trim();
    if (mobileTrim && (mobileTrim.length < 8 || mobileTrim.length > 20)) {
      setError("Enter a mobile number with 8 to 20 characters.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await (api as unknown as ProfileWriter).updateTrainerProfile({
        displayName: name.trim(),
        whatsappE164: mobile.trim() || null,
        timezone,
      });
      // Reload `me` quietly so More shows the new name without leaving the tab.
      await reloadMe();
      onBack();
    } catch (err) {
      if (!(err instanceof ApiClientError)) {
        reportError("trainer-profile-save", err);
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
    <M2Page
      title="Profile"
      onCancel={onBack}
      onSave={() => {
        void onSave();
      }}
      saveDisabled={!canSave}
      saving={saving}
      plain
      testID="trainer-profile"
    >
      {error ? <ErrorBanner message={error} /> : null}
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
      />
      <Field
        label="Mobile / WhatsApp"
        value={mobile}
        onChangeText={setMobile}
        keyboardType="phone-pad"
        hint='Clients use this number for "Ask coach" on WhatsApp.'
      />
      <Field
        label="Email"
        value={me?.email ?? "—"}
        editable={false}
        hint="Sign-in codes go to your email."
      />
      {/* No timezone picker exists yet, so this shows the zone read-only. */}
      <Field label="Timezone" value={timezoneLabel(timezone)} editable={false} />
      <M2Group>
        <M2Row
          icon={<KeyRound color={theme.colors.brand} size={20} strokeWidth={1.75} />}
          label="Change password"
          hint="Current password, then a new one"
          accessibilityLabel="Change password"
          onPress={onChangePassword ?? (() => setPasswordOpen(true))}
        />
      </M2Group>
    </M2Page>
  );
}

const useStyles = createThemedStyles(() => ({
  formStack: { gap: spacing.md },
}));
