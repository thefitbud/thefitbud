import { useCallback, useEffect, useState } from "react";
import { Linking, Switch, View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { NotificationPreferences } from "@fitbud/contracts";
import { useAuth } from "../auth/AuthProvider";
import { Card } from "../components/Card";
import { ErrorBanner } from "../components/ErrorBanner";
import { Glyph, type GlyphName } from "../components/Glyph";
import { HeaderBack } from "../components/HeaderBack";
import { IconTile } from "../components/IconTile";
import { ListRow } from "../components/ListRow";
import { ListSkeleton } from "../components/ListSkeleton";
import { Mast, SectionTitle } from "../components/Mast";
import { Notice } from "../components/Notice";
import { Screen } from "../components/Screen";
import { Snackbar } from "../components/Snackbar";
import { Text } from "../components/Text";
import { reportError } from "../lib/reportError";
import { requestPushPermission } from "../notifications/register";
import { usePushPermission } from "../notifications/usePushPermission";
import { QuietHoursScreen } from "../trainee/settings/QuietHoursScreen";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";

type CategoryKey = keyof NotificationPreferences["trainerCategories"];

const TRAINER_CATEGORY_ROWS: Array<{
  key: CategoryKey;
  icon: GlyphName;
  label: string;
  description: string;
}> = [
  {
    key: "askCoach",
    icon: "message",
    label: "Clients asked you on WhatsApp",
    description: "Merged when several ask within 15 min",
  },
  {
    key: "checkinSubmitted",
    icon: "calendar",
    label: "Check-ins submitted",
    description: "One push per check-in, merged within 15 min",
  },
  {
    // Z14-16 (D-W14-23 c, TM-07b2): on by default; off means no push and no
    // inbox row, and the Edited/Removed tags still show.
    key: "clientLogEdits",
    icon: "edit",
    label: "Client log edits",
    description: "When a client edits or removes a meal log",
  },
  {
    key: "criticalDigest",
    icon: "alert",
    label: "Critical items",
    description: "At most one summary an hour",
  },
  {
    key: "intakeSubmitted",
    icon: "note",
    label: "Intake submitted",
    description: "When a new client finishes their intake",
  },
  {
    key: "renewalsDue",
    icon: "clock",
    label: "Renewals due",
    description: "When coaching renews today or has lapsed",
  },
  {
    key: "mealTimesChanged",
    icon: "meal",
    label: "Client changed meal times",
    description: "Added to the 15-minute batch",
  },
  {
    key: "morningSummary",
    icon: "bell",
    label: "Morning summary at 8:00 am",
    description: "Who needs you and check-ins to review",
  },
];

/** "22:00" -> "10:00 pm" (frame 52). Anything unparseable shows as stored. */
function clock12(value: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? "pm" : "am";
  return `${hour % 12 === 0 ? 12 : hour % 12}:${match[2]} ${suffix}`;
}

/**
 * A proven network failure: the request never got an HTTP answer. Same rule as
 * `isNetworkFailure` in lib/authErrors.ts. A ZodError or any other error is a
 * client/server disagreement or a bug, never "you're offline".
 */
export function isNetworkFailure(err: unknown): boolean {
  if (err instanceof ApiClientError) return false;
  if (!(err instanceof Error)) return false;
  return (
    err.name === "AbortError" ||
    err.name === "TimeoutError" ||
    (err instanceof TypeError &&
      /network request failed|failed to fetch|network error|load failed/i.test(
        err.message,
      ))
  );
}

type Props = {
  onBack: () => void;
};

export function TrainerNotificationSettingsScreen({ onBack }: Props) {
  return (
    <ThemeScope scheme="system">
      <NotificationSettings onBack={onBack} />
    </ThemeScope>
  );
}

export function NotificationSettings({ onBack }: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const { api } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [offline, setOffline] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { state: osPermission, refresh: refreshPermission } = usePushPermission();
  const [quietOpen, setQuietOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPrefs(await api.getNotificationPreferences());
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Could not load notification settings." }),
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  // Optimistic: the switch flips at once and goes back if the save fails
  // (frame 58). Nothing is claimed as saved until the API answers.
  useEffect(() => {
    if (!snack) return undefined;
    const timer = setTimeout(() => setSnack(null), 4000);
    return () => clearTimeout(timer);
  }, [snack]);

  async function toggleTrainerCategory(key: CategoryKey, enabled: boolean) {
    if (!prefs || saving) return;
    // Busy from here, so a second tap during the permission prompt is ignored.
    setSaving(true);
    if (enabled && osPermission !== "granted") {
      // Android 13+ asks here (frame 54); a refusal leaves the switch off.
      const result = await requestPushPermission();
      if (result === "granted") void refreshPermission();
      else {
        if (result === "blocked") void Linking.openSettings();
        setSaving(false);
        return;
      }
    }
    const before = prefs;
    setSnack(null);
    setPrefs({
      ...before,
      trainerCategories: { ...before.trainerCategories, [key]: enabled },
    });
    try {
      const updated = await api.updateNotificationPreferences({
        trainerCategories: { [key]: enabled },
      });
      setPrefs(updated);
      setOffline(false);
    } catch (err) {
      setPrefs(before);
      reportError("trainer-notification-settings", err);
      setOffline(isNetworkFailure(err));
      setSnack("Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (quietOpen) {
    return <QuietHoursScreen onBack={() => setQuietOpen(false)} />;
  }

  const quietLabel =
    prefs?.quietHoursStart && prefs?.quietHoursEnd
      ? `${clock12(prefs.quietHoursStart)} — ${clock12(prefs.quietHoursEnd)}`
      : "10:00 pm — 7:00 am";

  return (
    <Screen
      v3
      title="Notifications"
      chrome="app"
      showHeader={false}
      footerVariant="toast"
      footer={
        snack ? (
          <Snackbar message={snack} leading={<Glyph name="alert" color={theme.colors.white} size={18} />} />
        ) : undefined
      }
    >
      <Mast
        plain
        title="Notifications"
        leading={<HeaderBack label="More" accessibilityLabel="Back to More" onPress={onBack} />}
      />
      {offline ? (
        <Notice
          icon="cloudAlert"
          tone="attention"
          text="You're offline. Changes can't be saved right now."
          style={styles.gap}
        />
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={() => void load()} retryLabel="Try again" /> : null}
      {loading ? (
        <ListSkeleton label="Loading notification settings" rows={5} />
      ) : !prefs ? null : (
        <View>
          {osPermission === "denied" || osPermission === "undetermined" ? (
            <Notice
              icon="bell"
              tone="attention"
              text="Notifications: Off in phone settings"
              actionLabel="Open phone settings"
              onAction={() => {
                void Linking.openSettings();
              }}
              style={styles.gap}
            />
          ) : null}
          <SectionTitle title="Send me a push when" right={saving ? "Saving…" : undefined} />
          <Card flush>
            {TRAINER_CATEGORY_ROWS.map((row, index) => (
              <View key={String(row.key)} style={[styles.row, index > 0 ? styles.rule : null]}>
                <IconTile icon={row.icon} />
                <View style={styles.rowText}>
                  <Text variant="bodyStrong">{row.label}</Text>
                  <Text variant="caption">{row.description}</Text>
                </View>
                <Switch
                  accessibilityLabel={row.label}
                  trackColor={{ true: theme.colors.done, false: theme.colors.fill2 }}
                  thumbColor={theme.colors.white}
                  ios_backgroundColor={theme.colors.fill2}
                  value={prefs.trainerCategories[row.key] ?? true}
                  disabled={saving}
                  onValueChange={(value) => {
                    void toggleTrainerCategory(row.key, value);
                  }}
                />
              </View>
            ))}
          </Card>
          <SectionTitle title="Quiet hours" style={styles.section} />
          <Card flush>
            <ListRow
              icon={(color) => <Glyph name="moon" size={18} color={color} />}
              title="No pushes"
              subtitle={quietLabel}
              accessibilityLabel={`Quiet hours, no pushes ${quietLabel}`}
              onPress={() => setQuietOpen(true)}
            />
          </Card>
          <Text variant="caption" style={styles.foot}>
            The web bell always shows everything. At most one push every 15 min.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const useStyles = createThemedStyles((t) => ({
  gap: { marginBottom: 12 },
  section: { marginTop: t.layout.section },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 64,
    marginHorizontal: t.layout.tileInset,
    paddingVertical: 12,
  },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  rowText: { flex: 1, gap: 2, minWidth: 0 },
  foot: { marginTop: 10 },
}));
