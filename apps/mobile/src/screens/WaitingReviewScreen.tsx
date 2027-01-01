import { useCallback, useEffect, useState } from "react";
import { Linking, Platform, RefreshControl, ScrollView, View } from "react-native";
import { Card } from "../components/Card";
import { Glyph } from "../components/Glyph";
import { IconButton } from "../components/IconTile";
import { ListRow } from "../components/ListRow";
import { Mast, SectionTitle } from "../components/Mast";
import { PAGE_PADDING } from "../components/pagePadding";
import { StatusChip } from "../components/StatusChip";
import { SafeArea } from "../components/SafeArea";
import { ApiClientError, type FitBudApiClient } from "@fitbud/api-client";
import type { CoachingRelationship } from "@fitbud/contracts";
import {
  accountDeletionCopy,
  formatCivilDate,
  formatLocalDate,
  whatsappHref,
  zonedDateTimeFormat,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { BottomSheet } from "../components/BottomSheet";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { Text } from "../components/Text";
import { isStepsEnabled } from "../lib/config";
import { localDateInTimezone } from "../lib/dates";
import { reportError } from "../lib/reportError";
import { useHardwareBack } from "../lib/useHardwareBack";
import { useConfig } from "../providers/ConfigProvider";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { DeleteAccountScreen } from "../trainee/settings/DeleteAccountScreen";
import { ReminderSettingsScreen } from "../trainee/settings/ReminderSettingsScreen";
import { QuietHoursScreen } from "../trainee/settings/QuietHoursScreen";
import { StepsSetupScreen } from "../trainee/steps/StepsSetupScreen";

function coachFirstName(relationship: CoachingRelationship): string {
  const raw = relationship.trainerDisplayName?.trim();
  if (!raw) return "Your coach";
  return raw.split(/\s+/)[0] ?? raw;
}

/** "Fri 13 Nov, 8:12 pm" in the trainee's zone; null for a bad timestamp. */
export function sentAtLabel(iso: string | null, zone: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const day = formatCivilDate(formatLocalDate(date, zone));
  try {
    const time = zonedDateTimeFormat("en-IN", {
      timeZone: zone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
      .format(date)
      .replace(/\s?(AM|PM)$/i, (m) => ` ${m.trim().toLowerCase()}`);
    return `${day}, ${time}`;
  } catch (err) {
    reportError("WaitingReview.sentAt", err);
    return day;
  }
}

type Detail = "reminders" | "quiet_hours" | "steps" | "delete_account" | null;

export const WAITING_POLL_MS = 20_000;

/**
 * One background check while TR-04 is open. True when the session should be
 * reloaded: the relationship is no longer `onboarding_submitted` (or gone),
 * or the server refused the session (401), which `refreshSession` turns into
 * a sign-out. Any other failure throws for the caller to report quietly.
 */
export async function waitingPollStep(
  api: Pick<FitBudApiClient, "listRelationships">,
  relationshipId: string,
): Promise<boolean> {
  try {
    const page = await api.listRelationships({ limit: 50 });
    const current = page.items.find((item) => item.id === relationshipId);
    return current?.onboardingStatus !== "onboarding_submitted";
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) return true;
    throw err;
  }
}

/**
 * TR-04: intake sent, the coach builds the plan. Reminders and Steps can be
 * set up while waiting; sign-out and Delete account sit behind the account button (the old
 * visible Sign out, pull-to-refresh hint and WhatsApp-green button are gone,
 * Z12-19). The app checks for the plan every 20 seconds and on pull.
 */
function WaitingReviewScreenBody({ relationship }: { relationship: CoachingRelationship }) {
  const theme = useTheme();
  const styles = useStyles();
  const { refreshSession, signOut, api, me } = useAuth();
  const { config } = useConfig();
  const zone = me?.timezone || "Asia/Kolkata";
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [detail, setDetail] = useState<Detail>(null);
  const coach = coachFirstName(relationship);
  const phoneE164 = relationship.trainerWhatsappE164 ?? null;
  const hasNumber = Boolean(phoneE164 && phoneE164.replace(/\D/g, "").length >= 10);
  const [intakeSubmittedAt, setIntakeSubmittedAt] = useState<string | null>(null);
  const [greetingName, setGreetingName] = useState("there");

  useEffect(() => {
    void api
      .getTraineeProfile()
      .then((profile) => {
        const first = profile.displayName?.trim().split(/\s+/)[0];
        if (first) setGreetingName(first);
      })
      .catch((err: unknown) => reportError("WaitingReview.profile", err));
  }, [api]);

  useEffect(() => {
    void api
      .getOnboardingResponse(relationship.id)
      .then((res) => {
        if (res.submittedAt) setIntakeSubmittedAt(res.submittedAt);
      })
      .catch((err: unknown) => reportError("WaitingReview.intake", err));
  }, [api, relationship.id]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      await refreshSession();
    } catch (err) {
      reportError("WaitingReview.refresh", err);
      setError("Couldn't check for your plan. Pull to try again.");
    } finally {
      setRefreshing(false);
    }
  }, [refreshSession]);

  // The 20 s check reads the relationships quietly and reloads the session
  // only when this one has moved on from "submitted" (plan ready, ended).
  // `refreshSession` puts the router through "loading", which remounts this
  // screen: polling with it closed the account sheet and dropped an open
  // Reminders page every 20 s (Z12-49 device runs 44191354664, 44200084620
  // and 44218640571, F01: the sheet shut before Sign out was tapped).
  useEffect(() => {
    const timer = setInterval(() => {
      void waitingPollStep(api, relationship.id)
        .then((moved) => (moved ? refreshSession() : undefined))
        .catch((err: unknown) => reportError("WaitingReview.poll", err));
    }, WAITING_POLL_MS);
    return () => clearInterval(timer);
  }, [api, refreshSession, relationship.id]);

  useHardwareBack(
    () => setDetail(detail === "quiet_hours" ? "reminders" : null),
    detail !== null,
  );

  if (detail === "delete_account") {
    return <DeleteAccountScreen onBack={() => setDetail(null)} />;
  }
  if (detail === "reminders") {
    return (
      <ReminderSettingsScreen
        onBack={() => setDetail(null)}
        onOpenQuietHours={() => setDetail("quiet_hours")}
        coachName={relationship.trainerDisplayName ?? coach}
      />
    );
  }
  if (detail === "quiet_hours") {
    return <QuietHoursScreen onBack={() => setDetail("reminders")} />;
  }
  if (detail === "steps") {
    return <StepsSetupScreen coachName={coach} onBack={() => setDetail(null)} />;
  }

  const sent = sentAtLabel(intakeSubmittedAt, zone);
  const stepsOn = isStepsEnabled(config);

  return (
    <SafeArea style={styles.safe}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={theme.colors.ink3}
            onRefresh={() => {
              void refresh();
            }}
          />
        }
        testID="waiting-review"
      >
        <Mast
          title={`Hi, ${greetingName}`}
          subtitle={formatCivilDate(localDateInTimezone(zone))}
          actions={
            <IconButton
              icon="user"
              accessibilityLabel="Account"
              onPress={() => setAccountOpen(true)}
            />
          }
          style={styles.mast}
        />

        {error ? <ErrorBanner message={error} /> : null}

        <View style={[styles.card, styles.hero]}>
          <View style={styles.tileLg}>
            <Glyph name="clock" color={theme.colors.brandInk} size={28} />
          </View>
          <Text variant="title" style={styles.heroTitle} accessibilityRole="header">
            {coach} is building your plan
          </Text>
          <Text tone="ink2" style={styles.heroBody}>
            You&apos;ll get a notification when your first workout and meals are ready.
          </Text>
        </View>

        <View>
          <SectionTitle title="While you wait" />
          <Card style={styles.list}>
            <ListRow
              flush
              icon={(color) => <Glyph name="note" color={color} size={18} />}
              title="Intake form"
              subtitle={sent ? `Sent ${sent}` : "Sent to " + coach}
              trailing={<StatusChip label="Sent" tone="positive" />}
            />
            <ListRow
              divider
              flush
              icon={(color) => <Glyph name="bell" color={color} size={18} />}
              title="Reminders"
              subtitle="Meals, workouts and check-ins"
              accessibilityLabel="Reminders"
              onPress={() => setDetail("reminders")}
            />
            {stepsOn ? (
              <ListRow
                divider
                flush
                icon={(color) => <Glyph name="run" color={color} size={18} />}
                title="Steps"
                subtitle={Platform.OS === "android" ? "Connect Health Connect" : "Connect Apple Health"}
                accessibilityLabel="Steps"
                onPress={() => setDetail("steps")}
              />
            ) : null}
          </Card>
        </View>

        {hasNumber ? (
          <Button
            label={`Message ${coach} on WhatsApp`}
            variant="outline"
            icon={<Glyph name="message" color={theme.colors.ink} size={22} />}
            accessibilityHint="Opens WhatsApp with a message ready. You press Send."
            onPress={() => {
              const text = `Hi ${coach}, I've filled my FitBud intake and I'm ready when you are.`;
              void Linking.openURL(whatsappHref({ phoneE164, draftText: text })).catch(
                (err: unknown) => reportError("WaitingReview.whatsapp", err),
              );
            }}
          />
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={accountOpen}
        title={me?.email ?? "Account"}
        subtitle="Your plan will be here as soon as it's ready."
        onDismiss={() => setAccountOpen(false)}
      >
        <Button
          label="Sign out"
          variant="dangerQuiet"
          onPress={() => {
            setAccountOpen(false);
            signOut();
          }}
        />
        <Button
          label={accountDeletionCopy.title}
          variant="dangerText"
          onPress={() => {
            setAccountOpen(false);
            setDetail("delete_account");
          }}
        />
      </BottomSheet>
    </SafeArea>
  );
}

const useStyles = createThemedStyles((t) => ({
  safe: { backgroundColor: t.colors.mast, flex: 1 },
  scroll: { backgroundColor: t.colors.bg },
  content: { gap: t.layout.block, paddingBottom: 40, paddingHorizontal: PAGE_PADDING },
  mast: { marginBottom: -12, marginHorizontal: -PAGE_PADDING },
  list: { paddingVertical: 3 },
  card: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    overflow: "hidden",
  },
  hero: { alignItems: "center", paddingHorizontal: 18, paddingVertical: 22 },
  tileLg: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 20,
    height: 64,
    justifyContent: "center",
    marginBottom: 14,
    width: 64,
  },
  heroTitle: { fontSize: 20, marginBottom: 6, textAlign: "center" },
  heroBody: { fontSize: 14, lineHeight: 20, textAlign: "center" },
}));

/** WaitingReviewScreen in the system theme (Z12-49). */
export function WaitingReviewScreen(props: Parameters<typeof WaitingReviewScreenBody>[0]) {
  return (
    <ThemeScope scheme="system">
      <WaitingReviewScreenBody {...props} />
    </ThemeScope>
  );
}
