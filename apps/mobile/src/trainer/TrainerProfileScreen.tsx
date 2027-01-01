import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeArea } from "../components/SafeArea";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { Text } from "../components/Text";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { reportError } from "../lib/reportError";
import { CURRENT_WRONG_COPY } from "../trainee/settings/PasswordScreen";
import type {
  TrainerProfile,
  UpdateTrainerProfileRequest,
} from "@fitbud/contracts";
import { normalizeWhatsappE164 } from "@fitbud/core";
import { Screen } from "../components/Screen";
import { Field } from "../components/Field";
import { PrimaryButton } from "../components/PrimaryButton";
import { Card } from "../components/Card";
import { DarkCard } from "../components/DarkCard";
import { Glyph } from "../components/Glyph";
import { ListRow } from "../components/ListRow";
import { Mast } from "../components/Mast";
import { StateHero } from "../components/StateHero";
import { ClientAvatar } from "./ClientAvatar";
import {
  ThemeScope,
  createThemedStyles,
} from "../providers/ThemeProvider";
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
    <Screen v3 title="Change password" chrome="app" showHeader={false}>
      <Mast plain title="Change password" subtitle={done ? undefined : "Current password, then a new one"} />
      {error ? <ErrorBanner message={error} /> : null}
      {done ? (
        <StateHero icon="check" tone="good" title="Password updated." style={styles.done}>
          <PrimaryButton label="Done" onPress={onBack} style={styles.doneAction} />
        </StateHero>
      ) : (
        <View>
          <Card style={styles.fields}>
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
          </Card>
          <View style={styles.formStack}>
            <PrimaryButton
              label="Update password"
              loading={saving}
              onPress={() => {
                void onSubmit();
              }}
            />
            <PrimaryButton label="Cancel" variant="ghost" onPress={onBack} />
          </View>
        </View>
      )}
    </Screen>
  );
}

/** Follows the system light or dark setting (D-W12-12), like the other settings pages. */
export function TrainerProfileScreen(props: Props) {
  return (
    <ThemeScope scheme="system">
      <ProfileEditor {...props} />
    </ThemeScope>
  );
}

function ProfileEditor({ onBack, onChangePassword }: Props) {
  const styles = useStyles();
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
    dirty &&
    name.trim().length > 0 &&
    mobile.trim().length > 0 &&
    !saving &&
    timezone !== null;

  async function onSave() {
    if (!canSave || timezone === null) return;
    const digits = normalizeWhatsappE164(mobile);
    if (!mobile.trim()) {
      setError("Add a WhatsApp number so clients can reach you.");
      return;
    }
    if (!digits) {
      setError("Enter a valid WhatsApp number.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await (api as unknown as ProfileWriter).updateTrainerProfile({
        displayName: name.trim(),
        whatsappE164: `+${digits}`,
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

  const saveOff = !canSave || saving;
  return (
    <SafeArea style={styles.page} testID="trainer-profile">
      {/* Header actions stay in the brand colour (D-MFX1-17), so this is local, not M2Page. */}
      <View style={styles.nav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          onPress={onBack}
          style={styles.navAction}
        >
          <Text variant="body" style={styles.navActionText}>
            Cancel
          </Text>
        </Pressable>
        <Text
          variant="headline"
          style={styles.navTitle}
          accessibilityRole="header"
          numberOfLines={1}
        >
          Profile
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ disabled: saveOff, busy: saving }}
          disabled={saveOff}
          onPress={() => {
            void onSave();
          }}
          style={[styles.navAction, styles.navActionRight]}
        >
          <Text
            variant="bodyStrong"
            style={[styles.navActionText, saveOff ? styles.dim : null]}
          >
            {saving ? "Saving…" : "Save"}
          </Text>
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={styles.pageContent}
        keyboardShouldPersistTaps="handled"
      >
      {error ? <ErrorBanner message={error} /> : null}
      <DarkCard style={styles.identity}>
        <ClientAvatar name={profile?.displayName || me?.email || "Coach"} size={42} />
        <View style={styles.flex}>
          <Text variant="headline" tone="heroFg">
            {profile?.displayName || me?.email || "Your profile"}
          </Text>
          <Text variant="caption" tone="heroSub">
            Coach
          </Text>
        </View>
      </DarkCard>
      <Card style={styles.fields}>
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
          hint="Clients use this to reach you on WhatsApp."
        />
        <Field
          label="Email"
          value={me?.email ?? "—"}
          editable={false}
          hint="Sign-in codes go to your email."
        />
        {/* No timezone picker exists yet, so this shows the zone read-only. */}
        <Field label="Timezone" value={timezoneLabel(timezone)} editable={false} />
      </Card>
      <Card flush>
        <ListRow
          icon={(color) => <Glyph name="lock" size={18} color={color} />}
          title="Change password"
          subtitle="Current password, then a new one"
          accessibilityLabel="Change password"
          onPress={onChangePassword ?? (() => setPasswordOpen(true))}
        />
      </Card>
      </ScrollView>
    </SafeArea>
  );
}

const useStyles = createThemedStyles((t) => ({
  formStack: { gap: 9, marginTop: 14 },
  fields: { paddingBottom: 0 },
  identity: { alignItems: "center", flexDirection: "row", gap: 12 },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  done: { paddingTop: 32 },
  doneAction: { alignSelf: "stretch", marginTop: 18 },
  page: {
    backgroundColor: t.colors.bg,
    flex: 1,
  },
  nav: {
    alignItems: "center",
    flexDirection: "row",
    minHeight: 52,
    paddingHorizontal: 8,
  },
  navAction: {
    justifyContent: "center",
    minHeight: 44,
    minWidth: 72,
    paddingHorizontal: 8,
  },
  navActionRight: { alignItems: "flex-end" },
  navActionText: { color: t.colors.brand },
  navTitle: { flex: 1, textAlign: "center" },
  dim: { opacity: 0.4 },
  pageContent: {
    gap: t.layout.block,
    paddingBottom: 32,
    paddingHorizontal: t.layout.gutter,
    paddingTop: 12,
  },
}));
