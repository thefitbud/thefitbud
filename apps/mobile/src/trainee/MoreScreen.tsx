import { useCallback, useEffect, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  View,
} from "react-native";
import Constants from "expo-constants";
import type { CoachingRelationship } from "@fitbud/contracts";
import {
  formatCivilDate,
  formatLocalDate,
  formatPersonName,
  whatsappHref,
} from "@fitbud/core";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ErrorBanner } from "../components/ErrorBanner";
import { Glyph } from "../components/Glyph";
import { IconTile } from "../components/IconTile";
import { Mast } from "../components/Mast";
import { Text } from "../components/Text";
import { useAuth } from "../auth/AuthProvider";
import { isStepsEnabled } from "../lib/config";
import { reportError } from "../lib/reportError";
import type { TraineeOverlayOpener } from "../navigation/TraineeOverlay";
import { mobilePermittedRoles } from "../navigation/resolveRoute";
import { useConfig } from "../providers/ConfigProvider";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { useLegalDocument } from "../screens/LegalDocumentScreen";
import { SwitchRoleSheet } from "../screens/RoleSelectScreen";
import { androidTopInset } from "../screens/auth/authParts";
import { useSyncEngine } from "../sync/SyncProvider";
import type { OutboxEntry } from "../sync/engine";
import { M2Group, M2Row, M2Section, m2Gutter } from "./settings/m2";

type Props = {
  relationship: CoachingRelationship;
  onOpenOverlay: TraineeOverlayOpener;
};

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase() || "•";
}

function civilFromIso(
  iso: string | null | undefined,
  timeZone: string,
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return formatCivilDate(formatLocalDate(date, timeZone));
}

/** Rows the sign-out sheet counts as unsent (TR-20f). */
export function unsentRows(
  rows: readonly Pick<OutboxEntry, "status">[],
): number {
  return rows.filter(
    (row) =>
      row.status === "pending" ||
      row.status === "in_flight" ||
      row.status === "rejected" ||
      row.status === "conflicted",
  ).length;
}

/** "FitBud 1.0 (214)": app version and native build, when the build has one. */
function versionLabel(): string {
  const version = Constants.expoConfig?.version ?? "0.0.0";
  const build =
    Constants.expoConfig?.ios?.buildNumber ??
    (Constants.expoConfig?.android?.versionCode != null
      ? String(Constants.expoConfig.android.versionCode)
      : null);
  return build ? `FitBud ${version} (${build})` : `FitBud ${version}`;
}

/**
 * TR-20a trainee More, and TM-08d for an account that is also a coach.
 * Settings beyond the mock's four rows live one level down: meal times and
 * quiet hours in Reminders, time zone, language, privacy and past coaching
 * in Account, the credits in the footer (Z12-49, recorded in the PR).
 */
export function MoreScreen(props: Props) {
  return (
    <ThemeScope scheme="system">
      <MoreBody {...props} />
    </ThemeScope>
  );
}

function MoreBody({ relationship, onOpenOverlay }: Props) {
  const { api, me, signOut, selectRole } = useAuth();
  const { config } = useConfig();
  const sync = useSyncEngine();
  const theme = useTheme();
  const styles = useStyles();
  const stepsOn = isStepsEnabled(config);
  const timeZone = me?.timezone || "Asia/Kolkata";
  const coachName = formatPersonName(
    relationship.trainerDisplayName?.trim() || "Your coach",
  );
  const coachFirst = coachName.split(/\s+/)[0] || "your coach";
  // The profile's name; the email's local part only if the profile can't load,
  // so the card never flashes a made-up name first.
  const legal = useLegalDocument();
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signOutCount, setSignOutCount] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const profile = await api.getTraineeProfile();
      setDisplayName(formatPersonName(profile.displayName));
    } catch (err) {
      // The name falls back to the email; nothing else on this screen needs the call.
      reportError("TraineeMore.load", err);
      setDisplayName(
        (current) =>
          current ?? formatPersonName(me?.email?.split("@")[0] ?? "You"),
      );
    } finally {
      setRefreshing(false);
    }
  }, [api, me?.email]);

  useEffect(() => {
    void load();
  }, [load]);

  async function askCoach() {
    const phone = relationship.trainerWhatsappE164;
    if (!phone) return;
    const href = whatsappHref({
      phoneE164: phone,
      draftText: `Hi ${coachFirst}, I have a question.`,
    });
    await Linking.openURL(href).catch((err: unknown) => {
      reportError("TraineeMore.askCoach", err);
      setError("Couldn't open WhatsApp. Try again.");
    });
  }

  async function beginSignOut() {
    const rows = await sync.store.listOutbox().catch((err: unknown) => {
      reportError("TraineeMore.listOutbox", err);
      return [];
    });
    const count = unsentRows(rows);
    if (count > 0) {
      setSignOutCount(count);
      return;
    }
    signOut();
  }

  async function sendFirst() {
    setSending(true);
    try {
      await sync.sendNow();
      const rows = await sync.store.listOutbox();
      const count = unsentRows(rows);
      if (count === 0) {
        setSignOutCount(null);
        signOut();
        return;
      }
      setSignOutCount(count);
    } catch (err) {
      reportError("TraineeMore.sendFirst", err);
    } finally {
      setSending(false);
    }
  }

  const dual = me
    ? mobilePermittedRoles(me.permittedRoles).includes("trainer")
    : false;
  const endedCoaching = relationship.status === "ended";
  const coachSince = civilFromIso(relationship.startedAt, timeZone);
  const coachHint = endedCoaching
    ? `Coaching ended ${civilFromIso(relationship.endedAt, timeZone) || "recently"}`
    : coachSince
      ? `Since ${coachSince}`
      : "Your coach";
  const profileLine = dual
    ? `Client of ${coachFirst} · also a coach`
    : (me?.email ?? "Profile");
  const hasWhatsApp =
    Boolean(relationship.trainerWhatsappE164) && !endedCoaching;

  return (
    <SafeAreaView style={styles.safe}>
      <Mast title="More" subtitle="Your profile and preferences" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={theme.colors.ink3}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
        testID="trainee-more"
      >
        {error ? <ErrorBanner message={error} /> : null}

        <Card flush>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Profile. ${displayName ?? ""}. ${profileLine}`}
            onPress={() => onOpenOverlay({ screen: "profile" })}
            style={({ pressed }) => [styles.person, pressed ? styles.pressed : null]}
          >
            <Avatar name={displayName} />
            <View style={styles.flex}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {displayName ?? " "}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {profileLine}
              </Text>
            </View>
            <Glyph name="edit" color={theme.colors.ink} />
          </Pressable>
        </Card>

        {dual ? (
          <M2Group>
            <M2Row
              icon={<Glyph name="swap" size={18} color={theme.colors.brandInk} />}
              label="Switch to coach view"
              hint="Manage your clients"
              onPress={() => setSwitchOpen(true)}
              testID="more-switch-to-coach"
            />
          </M2Group>
        ) : null}

        <M2Section label="Your coaching" />
        <M2Group>
          {dual ? null : (
            <View style={styles.person}>
              <Avatar name={coachName} />
              <View style={styles.flex}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {endedCoaching ? coachName : `Coached by ${coachName}`}
                </Text>
                <Text variant="caption" numberOfLines={1}>
                  {coachHint}
                </Text>
              </View>
              {hasWhatsApp ? (
                <Button
                  size="sm"
                  variant="tint"
                  label="Message"
                  accessibilityLabel={`Message ${coachFirst} on WhatsApp`}
                  accessibilityHint="Opens WhatsApp with a draft. You press Send."
                  onPress={() => {
                    void askCoach();
                  }}
                />
              ) : null}
            </View>
          )}
          <M2Row
            icon={<Glyph name="bell" size={18} color={theme.colors.brandInk} />}
            label="Coach updates"
            hint="Plan changes, notes and reminders"
            onPress={() => onOpenOverlay({ screen: "notifications" })}
          />
          <M2Row
            icon={<Glyph name="book" size={18} color={theme.colors.brandInk} />}
            label="My meal plan"
            hint={`What ${coachFirst} assigned`}
            onPress={() => onOpenOverlay({ screen: "meal_plan" })}
          />
        </M2Group>

        <M2Section label="Preferences" />
        <M2Group>
          <M2Row
            icon={<Glyph name="clock" size={18} color={theme.colors.brandInk} />}
            label="Reminders"
            hint="Workout, meals, check-in, quiet hours"
            onPress={() => onOpenOverlay({ screen: "reminder_settings" })}
          />
          {stepsOn ? (
            <M2Row
              icon={<Glyph name="run" size={18} color={theme.colors.brandInk} />}
              label="Steps"
              hint={Platform.OS === "android" ? "Health Connect" : "Apple Health"}
              onPress={() => onOpenOverlay({ screen: "steps_settings" })}
            />
          ) : null}
          <M2Row
            icon={<Glyph name="cloud" size={18} color={theme.colors.brandInk} />}
            label="Sync"
            hint="What's saved on this phone"
            onPress={() => onOpenOverlay({ screen: "sync" })}
          />
          <M2Row
            icon={<Glyph name="user" size={18} color={theme.colors.brandInk} />}
            label="Account"
            hint="Sign-in, password, time zone"
            onPress={() => onOpenOverlay({ screen: "account" })}
          />
          <M2Row
            icon={<Glyph name="help" size={18} color={theme.colors.brandInk} />}
            label="Help"
            hint="Email the FitBud team"
            onPress={() => onOpenOverlay({ screen: "help" })}
          />
        </M2Group>
        <Button
          variant="dangerQuiet"
          label="Sign out"
          onPress={() => {
            void beginSignOut();
          }}
          style={styles.signOut}
        />

        <View style={styles.footer}>
          <Text tone="ink3" style={styles.footerText}>
            {versionLabel()} ·{" "}
          </Text>
          <FooterLink
            label="Terms"
            a11y="Terms of Service, opens in the app"
            onPress={() => legal.open("/terms")}
          />
          <Text tone="ink3" style={styles.footerText}>
            {" · "}
          </Text>
          <FooterLink
            label="Privacy"
            a11y="Privacy Policy, opens in the app"
            onPress={() => legal.open("/privacy")}
          />
          <Text tone="ink3" style={styles.footerText}>
            {" · "}
          </Text>
          <FooterLink
            label="Legal"
            a11y="All legal documents, opens in the app"
            onPress={legal.openIndex}
          />
        </View>

        {legal.modal}

        <SignOutSheet
          count={signOutCount}
          sending={sending}
          onSendFirst={() => {
            void sendFirst();
          }}
          onSignOut={() => {
            setSignOutCount(null);
            signOut();
          }}
          onCancel={() => setSignOutCount(null)}
        />

        {dual ? (
          <SwitchRoleSheet
            visible={switchOpen}
            targetRole="trainer"
            busy={switching}
            onCancel={() => setSwitchOpen(false)}
            onSwitch={() => {
              setSwitching(true);
              void selectRole("trainer").finally(() => {
                setSwitching(false);
                setSwitchOpen(false);
              });
            }}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Initials on a violet circle. */
function Avatar({ name }: { name: string | null }) {
  const styles = useStyles();
  return (
    <View style={styles.avatar}>
      <Text variant="bodyStrong" tone="brandInk">
        {name ? initials(name) : ""}
      </Text>
    </View>
  );
}

function FooterLink({
  label,
  a11y,
  onPress,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={styles.footerLink}
    >
      <Text tone="ink2" style={styles.footerText}>
        {label}
      </Text>
    </Pressable>
  );
}

/** TR-20f: unsent logs before sign-out. The behaviour behind it is Z12-41's. */
function SignOutSheet({
  count,
  sending,
  onSendFirst,
  onSignOut,
  onCancel,
}: {
  count: number | null;
  sending: boolean;
  onSendFirst: () => void;
  onSignOut: () => void;
  onCancel: () => void;
}) {
  const styles = useStyles();
  if (count == null) return null;
  const title =
    count === 1 ? "1 item isn't sent yet" : `${count} items aren't sent yet`;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onCancel}>
      <ThemeScope scheme="system" drivesSystemBars={false}>
        <View style={styles.scrim}>
          <View
            style={styles.dialog}
            accessibilityViewIsModal
            testID="sign-out-unsent"
          >
            <IconTile icon="cloudAlert" />
            <Text variant="title" style={styles.center} accessibilityRole="header">
              {title}
            </Text>
            <Text variant="body" tone="ink3" style={styles.center}>
              {count === 1
                ? "It's still on this phone. If you sign out now, it'll be lost."
                : "They're still on this phone. If you sign out now, they'll be lost."}
            </Text>
            <View style={styles.dialogActions}>
              <Button
                label="Send first"
                loading={sending}
                onPress={onSendFirst}
              />
              <Button
                label="Sign out anyway"
                variant="dangerQuiet"
                onPress={onSignOut}
              />
              <Button label="Cancel" variant="text" onPress={onCancel} />
            </View>
          </View>
        </View>
      </ThemeScope>
    </Modal>
  );
}

const useStyles = createThemedStyles((t) => ({
  safe: { backgroundColor: t.colors.mast, flex: 1, paddingTop: androidTopInset },
  scroll: { backgroundColor: t.colors.bg, flex: 1 },
  content: {
    gap: 12,
    paddingBottom: 32,
    paddingHorizontal: m2Gutter,
    paddingTop: 12,
  },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  pressed: { opacity: 0.6 },
  person: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 66,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 20,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  signOut: { marginTop: 8 },
  footer: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  footerLink: { justifyContent: "center", minHeight: 44 },
  footerText: { fontSize: 12, lineHeight: 17 },
  scrim: {
    alignItems: "center",
    backgroundColor: t.colors.scrim,
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  dialog: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderRadius: t.radii.dialog,
    gap: 10,
    maxWidth: 360,
    padding: 21,
    width: "100%",
  },
  center: { textAlign: "center" },
  dialogActions: { alignSelf: "stretch", gap: 9, marginTop: 8 },
}));
