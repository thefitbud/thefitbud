import { ScrollView, StyleSheet, View } from "react-native";
import { SafeArea } from "../components/SafeArea";
import {
  accountDeletionCopy,
  accountReactivationCopy as copy,
  formatPurgeDate,
} from "@fitbud/core";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { Text } from "../components/Text";
import { ThemeScope, createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { Glyph } from "../components/Glyph";

/**
 * The phone's time zone, for when the account's own (`me.timezone`) was not
 * known before it was archived: an archived account cannot read its `/me`.
 */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

type Props = {
  purgeAfter: string;
  /** Which note: the trainee one unless this phone was last used as a coach. */
  role: "trainee" | "trainer";
  busy: boolean;
  error: string | null;
  onReactivate: () => void;
  onSignOut: () => void;
  /** The account's time zone when known (`me.timezone`); else the phone's. */
  timeZone?: string;
};

/**
 * Z12-29: an archived account after sign-in (BP1-reactivate-account-ios.png on
 * v3 tokens, D-W12-6 copy). The frame's name and phone card is not shown: the
 * archived account reaches only `GET /account/status`, which has neither.
 * Coaching that ended with the deletion stays ended (D-W6-8).
 */
export function ReactivateAccountScreen(props: Props) {
  return (
    <ThemeScope scheme="system">
      <ReactivateBody {...props} />
    </ThemeScope>
  );
}

function ReactivateBody({
  purgeAfter,
  role,
  busy,
  error,
  onReactivate,
  onSignOut,
  timeZone = deviceTimeZone(),
}: Props) {
  const theme = useTheme();
  const styles = useStyles();
  const date = formatPurgeDate(purgeAfter, timeZone);
  return (
    <SafeArea style={styles.page} testID="reactivate-account">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.avatar}>
          <Glyph name="user" color={theme.colors.brandInk} size={30} />
        </View>
        <Text variant="largeTitle" style={styles.title} accessibilityRole="header">
          {copy.title}
        </Text>
        <Text style={styles.body}>{copy.body(date)}</Text>
        {error ? <ErrorBanner message={error} /> : null}
        <View style={styles.note}>
          <Glyph name="alert" color={theme.colors.ink2} size={20} />
          <Text style={styles.noteText}>
            {role === "trainer" ? copy.trainerNote : copy.traineeNote}
          </Text>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label={copy.reactivate}
          loading={busy}
          disabled={busy}
          onPress={onReactivate}
          testID="reactivate-account-confirm"
        />
        <Button
          label={copy.signOut}
          variant="tint"
          disabled={busy}
          onPress={onSignOut}
          testID="reactivate-account-sign-out"
        />
        <Text tone="ink3" style={styles.footnote}>
          {copy.signOutNote}
        </Text>
      </View>
    </SafeArea>
  );
}

/**
 * After a deletion (Z12-29): the session has ended; this says the account is
 * archived and until when it can come back. OK goes to sign-in.
 */
export function AccountArchivedNotice({
  purgeAfter,
  onDone,
  timeZone,
}: {
  purgeAfter: string;
  onDone: () => void;
  timeZone?: string;
}) {
  return (
    <ThemeScope scheme="system">
      <ArchivedNoticeBody purgeAfter={purgeAfter} onDone={onDone} timeZone={timeZone} />
    </ThemeScope>
  );
}

function ArchivedNoticeBody({
  purgeAfter,
  onDone,
  timeZone = deviceTimeZone(),
}: {
  purgeAfter: string;
  onDone: () => void;
  timeZone?: string;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const date = formatPurgeDate(purgeAfter, timeZone);
  return (
    <SafeArea style={styles.page} testID="account-archived">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.avatar, styles.avatarCrit]}>
          <Glyph name="alert" color={theme.colors.crit} size={30} />
        </View>
        <Text style={styles.body} accessibilityRole="alert">
          {accountDeletionCopy.archived(date)}
        </Text>
      </ScrollView>
      <View style={styles.footer}>
        <Button label={accountDeletionCopy.archivedOk} onPress={onDone} testID="account-archived-ok" />
      </View>
    </SafeArea>
  );
}

export type ArchivedView =
  | ({ kind: "reactivate" } & Props)
  | { kind: "notice"; purgeAfter: string; timeZone?: string; onDone: () => void };

/**
 * What AuthProvider shows over the app (Z12-29): the reactivate screen for a
 * signed-in archived account, or the notice after this phone deleted it.
 */
export function ArchivedAccountOverlay({ view }: { view: ArchivedView }) {
  // Modal for screen readers: AuthProvider hides the app underneath too.
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal aria-modal testID="archived-overlay">
      {view.kind === "reactivate" ? (
        <ReactivateAccountScreen
          purgeAfter={view.purgeAfter}
          role={view.role}
          busy={view.busy}
          error={view.error}
          onReactivate={view.onReactivate}
          onSignOut={view.onSignOut}
          timeZone={view.timeZone}
        />
      ) : (
        <AccountArchivedNotice
          purgeAfter={view.purgeAfter}
          onDone={view.onDone}
          timeZone={view.timeZone}
        />
      )}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  page: { backgroundColor: t.colors.bg, flex: 1 },
  content: {
    alignItems: "stretch",
    flexGrow: 1,
    paddingHorizontal: t.layout.gutter,
    paddingTop: 72,
  },
  avatar: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 22,
    height: 72,
    justifyContent: "center",
    marginBottom: 20,
    width: 72,
  },
  avatarCrit: { backgroundColor: t.colors.critTint },
  title: { marginBottom: 12, textAlign: "center" },
  body: {
    color: t.colors.ink2,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
    textAlign: "center",
  },
  note: {
    ...t.lift,
    alignItems: "flex-start",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: t.layout.tileInset,
  },
  noteText: { color: t.colors.ink2, flex: 1, fontSize: 14, lineHeight: 20 },
  footer: {
    backgroundColor: t.colors.mast,
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    gap: 10,
    paddingBottom: 16,
    paddingHorizontal: t.layout.gutter,
    paddingTop: 10,
  },
  footnote: { fontSize: 12, textAlign: "center" },
}));
