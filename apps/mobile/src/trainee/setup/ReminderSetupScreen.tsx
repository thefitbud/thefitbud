import { ThemeScope, createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { useMemo, useState } from "react";
import { Linking, Platform, Pressable, View } from "react-native";
import { Text } from "../../components/Text";
import { requestPushPermission } from "../../notifications/register";
import { usePushPermission } from "../../notifications/usePushPermission";
import { ChevronRight, Clock, Info } from "lucide-react-native";
import { zonedDateTimeFormat } from "@fitbud/core";
import { spacing } from "@fitbud/ui-mobile";
import { useAuth } from "../../auth/AuthProvider";
import { useConfig } from "../../providers/ConfigProvider";
import { isWhatsAppAutomationEnabled } from "../../lib/config";
import { Button } from "../../components/Button";
import {
  Dots4,
  M2Screen,
  M2TopNav,
  NoteCallout,
  RadioCard,
} from "../../components/m2";
import { OemBatterySheet } from "./OemBatterySheet";

type Props = {
  onDone: () => void;
  onOpenQuietHours: () => void;
};

const WORKOUT_SLOTS = [
  { id: "morning", title: "Morning", subtitle: "6:00 am – 9:00 am" },
  { id: "midday", title: "Midday", subtitle: "12:00 pm – 2:00 pm" },
  { id: "evening", title: "Evening", subtitle: "5:00 pm – 8:00 pm" },
  { id: "night", title: "Night", subtitle: "8:00 pm – 10:00 pm" },
  { id: "varies", title: "It varies" },
] as const;

function ReminderSetupScreenBody({ onDone, onOpenQuietHours }: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const { config } = useConfig();
  const { me } = useAuth();
  const waOn = isWhatsAppAutomationEnabled(config);
  const [step, setStep] = useState(0);
  const [workoutSlot, setWorkoutSlot] = useState<string>("evening");
  const [exactTimeLabel] = useState("6:30 pm");
  const [permissionNote, setPermissionNote] = useState<string | null>(null);
  const [showOem, setShowOem] = useState(false);

  const timeZoneLabel = useMemo(() => {
    const tz = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      const parts = zonedDateTimeFormat("en-IN", {
        timeZone: tz,
        timeZoneName: "longGeneric",
      }).formatToParts(new Date());
      const name = parts.find((p) => p.type === "timeZoneName")?.value;
      return name ? `${name} (${tz})` : tz;
    } catch {
      return tz;
    }
  }, [me?.timezone]);

  const { granted: osGranted } = usePushPermission();

  async function askForPushPermission() {
    setPermissionNote(null);
    if (osGranted) {
      setPermissionNote("Notifications are already allowed.");
      setStep(3);
      return;
    }
    // Registers the phone at once when this turns permission on (Z14-6).
    const result = await requestPushPermission();
    if (result !== "granted") {
      setPermissionNote(
        "No problem. You can turn notifications on later in Settings.",
      );
    }
    setStep(3);
  }

  if (showOem) {
    return (
      <OemBatterySheet
        onDone={() => {
          setShowOem(false);
          onDone();
        }}
      />
    );
  }

  const footer =
    step < 3 ? (
      <Button
        label="Continue"
        onPress={() => setStep((value) => Math.min(3, value + 1))}
      />
    ) : (
      <Button label="Done" onPress={onDone} />
    );

  return (
    <M2Screen footer={footer}>
      <M2TopNav
        onBack={step > 0 ? () => setStep((s) => Math.max(0, s - 1)) : onDone}
        titleNode={<Dots4 step={step} />}
        right={
          step < 3 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setStep(3)}
              style={styles.skipHit}
            >
              <Text style={styles.skip}>Skip</Text>
            </Pressable>
          ) : null
        }
      />

      {step === 0 ? (
        <>
          <View style={styles.lt2}>
            <Text style={styles.eb}>Reminders · step 1 of 4</Text>
            <Text style={styles.h1}>When do you usually work out?</Text>
          </View>
          {WORKOUT_SLOTS.map((slot) => (
            <RadioCard
              key={slot.id}
              title={slot.title}
              subtitle={"subtitle" in slot ? slot.subtitle : undefined}
              selected={workoutSlot === slot.id}
              onPress={() => setWorkoutSlot(slot.id)}
            />
          ))}
          <Pressable accessibilityRole="button" style={styles.exactRow}>
            <View style={styles.tile}>
              <Clock size={19} color={theme.colors.brand} strokeWidth={1.75} />
            </View>
            <View style={styles.exactText}>
              <Text style={styles.exactTitle}>Set exact time</Text>
              <Text style={styles.exactSub}>Optional</Text>
            </View>
            <Text style={styles.exactVal}>{exactTimeLabel}</Text>
            <ChevronRight size={18} color={theme.colors.ink3} />
          </Pressable>
          <NoteCallout icon={<Info size={18} color={theme.colors.brand} />}>
            We&apos;ll only remind you if your workout isn&apos;t logged about an
            hour after this. You can change it anytime.
          </NoteCallout>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <View style={styles.lt2}>
            <Text style={styles.eb}>Reminders · step 2 of 4</Text>
            <Text style={styles.h1}>How should we remind you?</Text>
          </View>
          <View style={styles.infoCard}>
            <Text style={styles.cardTitle}>App notifications (recommended)</Text>
            <Text style={styles.body}>Selected by default.</Text>
          </View>
          <View style={[styles.infoCard, !waOn ? styles.cardDisabled : null]}>
            <Text style={styles.cardTitle}>
              App + WhatsApp backup{" "}
              {!waOn ? (
                <Text style={styles.comingSoon}>· Coming soon</Text>
              ) : null}
            </Text>
            <Text style={styles.body}>
              {waOn
                ? "If app notifications miss you, WhatsApp can send one utility reminder a day."
                : "WhatsApp reminders are coming soon. For now we'll remind you in the app."}
            </Text>
          </View>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <View style={styles.lt2}>
            <Text style={styles.eb}>Reminders · step 3 of 4</Text>
            <Text style={styles.h1}>Allow notifications</Text>
          </View>
          <View style={styles.sample}>
            <Text style={styles.sampleTitle}>Lunch isn&apos;t logged yet</Text>
            <Text style={styles.sampleBody}>
              Eaten as planned · Something different
            </Text>
          </View>
          <Button
            label="Allow notifications"
            onPress={() => {
              void askForPushPermission();
            }}
          />
          <Button label="Not now" variant="tertiary" onPress={() => setStep(3)} />
          {permissionNote ? (
            <Text style={styles.helper}>{permissionNote}</Text>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <View style={styles.lt2}>
            <Text style={styles.eb}>Reminders · step 4 of 4</Text>
            <Text style={styles.h1}>Almost done</Text>
          </View>
          <Text style={styles.body}>
            Quiet hours default to 10:00 pm – 7:00 am.{" "}
            <Text style={styles.link} onPress={onOpenQuietHours}>
              Change
            </Text>
          </Text>
          <Text style={styles.body}>
            Times shown in {timeZoneLabel} · from your phone.
          </Text>
          {Platform.OS === "android" ? (
            <Button
              label="Battery & background tips"
              variant="secondary"
              onPress={() => setShowOem(true)}
            />
          ) : null}
          <Button
            label="Open phone settings"
            variant="tertiary"
            onPress={() => {
              void Linking.openSettings();
            }}
          />
        </>
      ) : null}
    </M2Screen>
  );
}

const useStyles = createThemedStyles((t) => ({
  skipHit: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  skip: {
    color: t.colors.brand,
    fontSize: 14,
    fontWeight: "600",
  },
  lt2: {
    marginBottom: spacing.md,
    marginTop: spacing.md,
  },
  eb: {
    color: t.colors.ink3,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  h1: {
    color: t.colors.ink,
    fontSize: 27,
    fontWeight: "700",
    letterSpacing: -0.4,
    lineHeight: 33,
    marginTop: 2,
  },
  exactRow: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.md,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  tile: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 11,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  exactText: {
    flex: 1,
  },
  exactTitle: {
    color: t.colors.ink,
    fontSize: 14,
    fontWeight: "600",
  },
  exactSub: {
    color: t.colors.ink3,
    fontSize: 13,
  },
  exactVal: {
    color: t.colors.ink3,
    fontSize: 13,
  },
  infoCard: {
    backgroundColor: t.colors.card,
    borderRadius: 16,
    gap: spacing.xs,
    marginTop: spacing.sm,
    padding: spacing.lg,
  },
  cardDisabled: {
    opacity: 0.88,
  },
  cardTitle: {
    color: t.colors.ink,
    fontSize: 14,
    fontWeight: "600",
  },
  body: {
    color: t.colors.ink3,
    fontSize: 13,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  comingSoon: {
    color: t.colors.brand,
    fontWeight: "600",
  },
  link: {
    color: t.colors.brand,
    fontWeight: "600",
  },
  helper: {
    color: t.colors.ink3,
    fontSize: 13,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  sample: {
    backgroundColor: t.colors.brandTint,
    borderRadius: 12,
    gap: spacing.xs,
    marginBottom: spacing.md,
    padding: spacing.lg,
  },
  sampleTitle: {
    color: t.colors.ink,
    fontSize: 14,
    fontWeight: "600",
  },
  sampleBody: {
    color: t.colors.ink3,
    fontSize: 12,
  },
}));

/** ReminderSetupScreen in the system theme (Z12-49): its own styles read the scope. */
export function ReminderSetupScreen(props: Parameters<typeof ReminderSetupScreenBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <ReminderSetupScreenBody {...props} />
    </ThemeScope>
  );
}
