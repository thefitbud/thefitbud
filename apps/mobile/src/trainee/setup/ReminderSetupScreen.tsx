import { ThemeScope, createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { useMemo, useState } from "react";
import { Linking, Platform, Pressable, View } from "react-native";
import { HeaderBack } from "../../components/HeaderBack";
import { LinkButton } from "../../components/LinkButton";
import { Mast } from "../../components/Mast";
import { Ticks } from "../../components/Ticks";
import { Text } from "../../components/Text";
import { requestPushPermission } from "../../notifications/register";
import { usePushPermission } from "../../notifications/usePushPermission";
import { zonedDateTimeFormat } from "@fitbud/core";
import { spacing } from "@fitbud/ui-mobile";
import { useAuth } from "../../auth/AuthProvider";
import { useConfig } from "../../providers/ConfigProvider";
import { isWhatsAppAutomationEnabled } from "../../lib/config";
import { Button } from "../../components/Button";
import { M2Screen, NoteCallout, RadioCard } from "../../components/m2";
import { OemBatterySheet } from "./OemBatterySheet";
import { Glyph, RowArrow } from "../../components/Glyph";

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

const STEP_TITLES = [
  "When do you usually work out?",
  "How should we remind you?",
  "Allow notifications",
  "Almost done",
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
      <Mast
        title={STEP_TITLES[step] ?? ""}
        subtitle={`Reminders · step ${step + 1} of 4`}
        leading={
          <HeaderBack
            onPress={step > 0 ? () => setStep((s) => Math.max(0, s - 1)) : onDone}
          />
        }
        actions={
          step < 3 ? (
            <LinkButton label="Skip" onPress={() => setStep(3)} style={styles.skipHit} />
          ) : undefined
        }
        style={styles.mast}
      >
        <Ticks done={step + 1} total={4} style={styles.ticks} />
      </Mast>

      {step === 0 ? (
        <>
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
              <Glyph name="clock" color={theme.colors.brandInk} size={19} />
            </View>
            <View style={styles.exactText}>
              <Text style={styles.exactTitle}>Set exact time</Text>
              <Text style={styles.exactSub}>Optional</Text>
            </View>
            <Text style={styles.exactVal}>{exactTimeLabel}</Text>
            <RowArrow />
          </Pressable>
          <NoteCallout icon={<Glyph name="alert" color={theme.colors.brand} size={18} />}>
            We&apos;ll only remind you if your workout isn&apos;t logged about an
            hour after this. You can change it anytime.
          </NoteCallout>
        </>
      ) : null}

      {step === 1 ? (
        <>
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
          <Button label="Not now" variant="text" onPress={() => setStep(3)} />
          {permissionNote ? (
            <Text style={styles.helper}>{permissionNote}</Text>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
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
              variant="tint"
              onPress={() => setShowOem(true)}
            />
          ) : null}
          <Button
            label="Open phone settings"
            variant="text"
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
  mast: { marginBottom: spacing.sm, marginHorizontal: -t.layout.gutter },
  ticks: { marginTop: 11 },
  skipHit: { minHeight: 44, paddingHorizontal: 6 },
  exactRow: {
    ...t.lift,
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.md,
    paddingHorizontal: t.layout.tileInset,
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
    ...t.lift,
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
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
    color: t.colors.brandInk,
    fontWeight: "600",
  },
  link: {
    color: t.colors.brandInk,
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
    borderRadius: t.radii.tile,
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
