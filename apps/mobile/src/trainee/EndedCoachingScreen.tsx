import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Card } from "../components/Card";
import { IconTile } from "../components/IconTile";
import { LinkButton } from "../components/LinkButton";
import { Mast } from "../components/Mast";
import { PAGE_PADDING } from "../components/pagePadding";
import { StateHero } from "../components/StateHero";
import { SafeArea } from "../components/SafeArea";
import type {
  CoachingRelationship,
  PendingReactivation,
} from "@fitbud/contracts";
import {
  formatCivilDate,
  formatLocalDate,
  formatPersonName,
} from "@fitbud/core";
import { messageFromError, useAuth } from "../auth/AuthProvider";
import { BottomSheet } from "../components/BottomSheet";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { Field } from "../components/Field";
import { Text } from "../components/Text";
import { localDateInTimezone } from "../lib/dates";
import { OFFLINE_MESSAGE } from "../auth/sessionRestore";
import { inviteFromPaste } from "../lib/inviteLink";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { TodayHeader } from "./today/TodayHeader";
import { dayEyebrow } from "./useDayState";
import { Glyph } from "../components/Glyph";

type Props = {
  relationship: CoachingRelationship;
  coachName: string;
  onOpenHistory: () => void;
  onSignOut: () => void;
  onCoachingResumed: (relationship: CoachingRelationship) => void;
  /**
   * Rendered inside the Today tab under the shell tab bar (TR-22a). With the
   * chrome callbacks it draws TodayHeader; without them (unit tests) it
   * leaves the header to the caller. Standalone (no tab bar) it draws the
   * Today title itself and keeps a Sign out link, since More is out of reach.
   */
  embedded?: boolean;
  unreadNotifications?: number;
  onOpenSync?: () => void;
  onOpenNotifications?: () => void;
};

function endedOn(iso: string | null | undefined, zone: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return formatCivilDate(formatLocalDate(date, zone));
}

/** Whether a restart request can still be confirmed (TR-22b). */
export function reactivationOpen(
  pending: PendingReactivation | null | undefined,
  now = Date.now(),
): pending is PendingReactivation {
  return pending != null && new Date(pending.expiresAt).getTime() >= now;
}

/**
 * TR-22a: an ended trainee's Today. The history stays (View past coaching),
 * a new coach starts from an invite link or code, and ended clients are
 * read-only (nothing here logs). TR-22b: the coach asked to restart — a sheet
 * to confirm. Account reactivation after deletion is Z12-29's (D-W12-25).
 */
export function EndedCoachingScreen(props: Props) {
  return (
    <ThemeScope scheme="system">
      <EndedBody {...props} />
    </ThemeScope>
  );
}

function EndedBody({
  relationship,
  coachName,
  onOpenHistory,
  onSignOut,
  onCoachingResumed,
  embedded = false,
  unreadNotifications = 0,
  onOpenSync,
  onOpenNotifications,
}: Props) {
  const { api, me, keepInvite, offlineSnapshot } = useAuth();
  const theme = useTheme();
  const styles = useStyles();
  const zone = me?.timezone || "Asia/Kolkata";
  const coach = formatPersonName(coachName.trim() || "your coach");
  const coachFirst = coach.split(/\s+/)[0] || coach;
  const showEmbeddedChrome = embedded && onOpenNotifications != null;
  const [pending, setPending] = useState<
    PendingReactivation | null | undefined
  >(relationship.pendingReactivation);
  const [sheetDismissed, setSheetDismissed] = useState(false);
  const [loading, setLoading] = useState(
    relationship.pendingReactivation === undefined,
  );
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Why the restart wasn't taken, said in the sheet that asked. */
  const [restartError, setRestartError] = useState<string | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const refreshPending = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await api.getRelationship(relationship.id);
      setPending(detail.pendingReactivation ?? null);
    } catch (err) {
      setError(messageFromError(err));
      setPending(null);
    } finally {
      setLoading(false);
    }
  }, [api, relationship.id]);

  useEffect(() => {
    if (relationship.pendingReactivation !== undefined) {
      setPending(relationship.pendingReactivation);
      setLoading(false);
      return;
    }
    void refreshPending();
  }, [relationship.id, relationship.pendingReactivation, refreshPending]);

  const open = reactivationOpen(pending);
  const expired = pending != null && !open;
  const when = endedOn(relationship.endedAt, zone);

  async function confirmRestart() {
    setConfirming(true);
    setRestartError(null);
    try {
      const updated = await api.confirmReactivation(relationship.id);
      onCoachingResumed(updated);
    } catch (err) {
      setRestartError(messageFromError(err));
    } finally {
      setConfirming(false);
    }
  }

  /** The same page the invite's link opens: whose it is, what to agree to, Join. */
  function useCode() {
    const invite = inviteFromPaste(inviteCode);
    if (!invite.token) {
      setCodeError("Enter the code from your new coach.");
      return;
    }
    // Nobody can join offline, and the page would only open once back online.
    if (offlineSnapshot) {
      setCodeError(OFFLINE_MESSAGE);
      return;
    }
    setCodeOpen(false);
    keepInvite(invite);
  }

  const body = (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          tintColor={theme.colors.ink3}
          onRefresh={() => {
            void refreshPending();
          }}
        />
      }
      testID="ended-coaching"
    >
      {embedded ? null : (
        <Mast
          title="Today"
          subtitle={formatCivilDate(localDateInTimezone(zone))}
          style={styles.mast}
        />
      )}

      <View style={styles.banner} accessibilityRole="text">
        <Glyph name="alert" color={theme.colors.ink2} size={19} />
        <Text tone="ink2" style={styles.bannerText}>
          {when
            ? `Coaching with ${coachFirst} ended on ${when}.`
            : `Coaching with ${coachFirst} has ended.`}
        </Text>
      </View>

      {error ? <ErrorBanner message={error} /> : null}
      {expired ? (
        <Text tone="ink2" style={styles.note}>
          {coachFirst}&apos;s request to restart has expired. Ask {coachFirst}{" "}
          to send a new one.
        </Text>
      ) : null}

      <Card style={styles.history}>
        <StateHero
          icon="clock"
          title="Your history is safe"
          body={`Workouts, meals and check-ins from your time with ${coachFirst} stay here.`}
        />
        <Button label="View past coaching" variant="tint" onPress={onOpenHistory} />
      </Card>

      <Card style={styles.row}>
        <IconTile icon="mail" />
        <View style={styles.flex}>
          <Text variant="bodyStrong">New coach?</Text>
          <Text variant="caption">Open their invite link, or enter a code.</Text>
        </View>
        <LinkButton
          label="Enter code"
          onPress={() => {
            setCodeError(null);
            setCodeOpen(true);
          }}
          style={styles.link}
        />
      </Card>

      {embedded ? null : (
        <Button label="Sign out" variant="text" onPress={onSignOut} />
      )}

      <BottomSheet
        visible={codeOpen}
        title="Enter your code"
        subtitle="It's in the invite your new coach sent."
        onDismiss={() => setCodeOpen(false)}
      >
        {codeError ? <ErrorBanner message={codeError} /> : null}
        <Field
          label="Invite link or code"
          value={inviteCode}
          onChangeText={setInviteCode}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Code from your coach"
        />
        <Button label="Use this code" onPress={useCode} />
      </BottomSheet>

      {open && !sheetDismissed && !loading ? (
        <RestartSheet
          visible
          coach={coach}
          intakeUpdateRequested={Boolean(pending?.intakeUpdateRequested)}
          confirming={confirming}
          error={restartError}
          onRestart={() => {
            void confirmRestart();
          }}
          onNotNow={() => setSheetDismissed(true)}
        />
      ) : null}
    </ScrollView>
  );

  if (embedded) {
    if (!showEmbeddedChrome) return body;
    return (
      <SafeArea style={styles.safe} testID="ended-coaching-embedded">
        <View style={styles.embeddedHead}>
          <TodayHeader
            title="Today"
            eyebrow={dayEyebrow(localDateInTimezone(zone), "today")}
            unreadNotifications={unreadNotifications}
            onOpenSync={onOpenSync ?? (() => {})}
            onOpenNotifications={onOpenNotifications}
          />
        </View>
        {body}
      </SafeArea>
    );
  }
  return <SafeArea style={styles.safe}>{body}</SafeArea>;
}

/** TR-22b: the coach wants to restart. */
function RestartSheet({
  visible,
  coach,
  intakeUpdateRequested,
  confirming,
  error,
  onRestart,
  onNotNow,
}: {
  visible: boolean;
  coach: string;
  intakeUpdateRequested: boolean;
  confirming: boolean;
  error: string | null;
  onRestart: () => void;
  onNotNow: () => void;
}) {
  const first = coach.split(/\s+/)[0] || coach;
  return (
    <BottomSheet
      visible={visible}
      title={`${first} wants to coach you again`}
      subtitle={`Your history with ${first} stays. ${first} will send your plan when coaching picks up again.${
        intakeUpdateRequested
          ? " You may be asked to refresh your intake answers first."
          : ""
      }`}
      onDismiss={onNotNow}
    >
      {error ? <ErrorBanner message={error} /> : null}
      <View testID="restart-coaching-sheet">
        <Button
          label={`Restart with ${first}`}
          loading={confirming}
          onPress={onRestart}
        />
      </View>
      <LinkButton
        label="Not now"
        onPress={onNotNow}
        style={{ alignSelf: "center", minHeight: 44 }}
      />
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  safe: { flex: 1, backgroundColor: t.colors.mast },
  embeddedHead: { backgroundColor: t.colors.mast },
  scroll: { flex: 1, backgroundColor: t.colors.bg },
  content: { gap: 12, paddingBottom: 32, paddingHorizontal: PAGE_PADDING, paddingTop: 12 },
  mast: { marginHorizontal: -PAGE_PADDING, marginTop: -12 },
  history: { gap: 18, paddingVertical: 20 },
  flex: { flex: 1, gap: 2 },
  banner: {
    alignItems: "center",
    backgroundColor: t.colors.fill2,
    borderRadius: t.radii.tile,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18 },
  note: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  row: { alignItems: "center", flexDirection: "row", gap: 11 },
  link: { justifyContent: "center", minHeight: 44 },
}));
