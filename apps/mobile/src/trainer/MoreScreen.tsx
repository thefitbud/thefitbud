import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import Constants from "expo-constants";
import { ApiClientError } from "@fitbud/api-client";
import { accountDeletionCopy } from "@fitbud/core";
import { BottomSheet } from "../components/BottomSheet";
import { Button } from "../components/Button";
import { DarkCard } from "../components/DarkCard";
import { Glyph } from "../components/Glyph";
import { ListRow } from "../components/ListRow";
import { Card } from "../components/Card";
import { Mast, SectionTitle } from "../components/Mast";
import { OfflineNote } from "../components/OfflineNote";
import { Text } from "../components/Text";
import { ClientAvatar } from "./ClientAvatar";
import { useConfig } from "../providers/ConfigProvider";
import { useAuth } from "../auth/AuthProvider";
import { Screen } from "../components/Screen";
import { reportError } from "../lib/reportError";
import { DEFAULT_SUPPORT_EMAIL } from "../lib/support";
import { HelpSheet } from "./HelpSheet";
import {
  DEFAULT_TRAINER_WEB_URL,
  trainerWebUrl,
} from "../lib/legalLinks";
import { useLegalDocument } from "../screens/LegalDocumentScreen";
import { mobilePermittedRoles } from "../navigation/resolveRoute";
import { countsFromFacets } from "./clientCounts";
import { useRefreshWhenActive } from "./keptTab";
import { createThemedStyles } from "../providers/ThemeProvider";

/**
 * The trainer-web base URL now lives in `lib/legalLinks.ts`, which the legal rows
 * and both More screens share. Re-exported here so existing importers of
 * `./MoreScreen` keep working with identical behaviour.
 */
export { DEFAULT_TRAINER_WEB_URL, trainerWebUrl };

type Props = {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onOpenAiConnections: () => void;
  onDeleteAccount: () => void;
  /** The coach's exercises or foods, in Templates. */
  onOpenLibrary: (segment: "exercises" | "foods") => void;
  /**
   * Z14-39: the shell keeps More mounted once visited. `active` is false while
   * it is hidden; on return after the stale window it refreshes quietly.
   */
  active?: boolean;
};

/** "FitBud 1.0 (214)": app version and native build, when the build has one. */
export function versionLabel(): string {
  const version = Constants.expoConfig?.version ?? "0.0.0";
  const build =
    Constants.expoConfig?.ios?.buildNumber ??
    (Constants.expoConfig?.android?.versionCode != null
      ? String(Constants.expoConfig.android.versionCode)
      : null);
  return build ? `FitBud ${version} (${build})` : `FitBud ${version}`;
}

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof ApiClientError) return err.status === 0;
  return err instanceof Error && /fetch|network|offline/i.test(err.message);
}

/**
 * Trainer More (TM-07a): profile card, Settings (Notifications, AI connections, Open on web,
 * Switch, Help), Sign out, Delete account, version · Terms · Privacy. Opted into system theme.
 */
export function TrainerMoreScreen({
  onOpenNotifications,
  onOpenProfile,
  onOpenAiConnections,
  onDeleteAccount,
  onOpenLibrary,
  active = true,
}: Props) {

  const styles = useStyles();
  const { api, me, signOut, requestRoleSelect } = useAuth();
  const { config } = useConfig();
  const supportEmail = config?.supportEmail ?? DEFAULT_SUPPORT_EMAIL;
  const legal = useLegalDocument();
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [activeCount, setActiveCount] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);
  const lastLoadedAt = useRef(0);

  const load = useCallback(async () => {
    try {
      // One row is enough: the active count is in the list's facets (Z14-21).
      const page = await api.listClients({ limit: 1 });
      if (page.facets) setActiveCount(countsFromFacets(page.facets).all);
      lastLoadedAt.current = Date.now();
      setOffline(false);
    } catch (err) {
      if (isNetworkFailure(err)) {
        setOffline(true);
      } else {
        reportError("trainer-more-clients", err);
      }
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);
  // A failed reload never clears a count already shown (only sets `offline`).
  useRefreshWhenActive(active, lastLoadedAt, () => void load());

  const email = me?.email ?? null;
  // Only an account with both mobile roles can switch (TM-07a / TM-08c).
  const dualRole = me
    ? mobilePermittedRoles(me.permittedRoles).length > 1
    : false;
  const displayName =
    me?.trainerProfile?.displayName?.trim() || email || "Your profile";
  const coachLine =
    activeCount == null
      ? "Coach"
      : activeCount === 1
        ? "Coach · 1 client"
        : `Coach · ${activeCount} clients`;

  return (
    <Screen
      v3
      title="More"
      chrome="app"
      showHeader={false}
      refreshing={false}
      onRefresh={() => {
        void load();
      }}
    >
      <Mast plain title="More" subtitle="Your trainer account" />
      {offline ? (
        <OfflineNote text="You’re offline. Settings changes need a connection." />
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Profile. ${displayName}. ${coachLine}`}
        onPress={onOpenProfile}
        style={({ pressed }) => (pressed ? styles.pressed : null)}
      >
        <DarkCard style={styles.profile}>
          <ClientAvatar name={displayName} size={42} />
          <View style={styles.flex}>
            <Text variant="headline" tone="heroFg">
              {displayName}
            </Text>
            <Text variant="caption" tone="heroSub">
              {coachLine}
            </Text>
          </View>
          <View style={styles.edit}>
            <Text variant="body" tone="heroFg" style={styles.editText}>
              Edit
            </Text>
          </View>
        </DarkCard>
      </Pressable>

      <SectionTitle title="Library" style={styles.section} />
      <Card flush>
        <ListRow
          icon={(color) => <Glyph name="lift" size={18} color={color} />}
          title="Exercises"
          subtitle="FitBud's and your own"
          onPress={() => onOpenLibrary("exercises")}
        />
        <ListRow
          divider
          icon={(color) => <Glyph name="meal" size={18} color={color} />}
          title="Foods"
          subtitle="FitBud's and your own"
          onPress={() => onOpenLibrary("foods")}
        />
      </Card>

      <SectionTitle title="Settings" style={styles.section} />
      <Card flush>
        <ListRow
          icon={(color) => <Glyph name="bell" size={18} color={color} />}
          title="Notifications"
          subtitle="Needs you, check-ins, asks"
          onPress={onOpenNotifications}
        />
        <ListRow
          divider
          icon={(color) => <Glyph name="link" size={18} color={color} />}
          title="AI connections"
          subtitle="Use FitBud from Claude or another AI app"
          onPress={onOpenAiConnections}
          testID="more-ai-connections"
        />
        <ListRow
          divider
          icon={(color) => <Glyph name="globe" size={18} color={color} />}
          title="Open FitBud on web"
          subtitle="Packages, payments, your own forms"
          accessibilityLabel="Open FitBud on web, opens in your browser"
          onPress={() => {
            void Linking.openURL(trainerWebUrl());
          }}
        />
        {dualRole ? (
          <ListRow
            divider
            icon={(color) => <Glyph name="swap" size={18} color={color} />}
            title="Switch to client view"
            subtitle="Follow your own plan"
            onPress={requestRoleSelect}
          />
        ) : null}
        <ListRow
          divider
          icon={(color) => <Glyph name="help" size={18} color={color} />}
          title="Help"
          subtitle="Email the FitBud team"
          onPress={() => setHelpOpen(true)}
        />
      </Card>

      <Button
        label="Sign out"
        variant="dangerQuiet"
        onPress={() => setConfirmSignOut(true)}
        style={styles.signOut}
      />
      <Button
        label={accountDeletionCopy.title}
        variant="dangerText"
        onPress={onDeleteAccount}
        style={styles.deleteAccount}
        testID="more-delete-account"
      />

      <View style={styles.footer}>
        <Text variant="caption">{versionLabel()} · </Text>
        <FooterLink
          label="Terms"
          a11y="Terms of Service, opens in the app"
          onPress={() => legal.open("/terms")}
        />
        <Text variant="caption"> · </Text>
        <FooterLink
          label="Privacy"
          a11y="Privacy Policy, opens in the app"
          onPress={() => legal.open("/privacy")}
        />
        <Text variant="caption"> · </Text>
        <FooterLink
          label="Legal"
          a11y="All legal documents, opens in the app"
          onPress={legal.openIndex}
        />
      </View>
      {legal.modal}
      <HelpSheet
        visible={helpOpen}
        onDismiss={() => setHelpOpen(false)}
        supportEmail={supportEmail}
        screen="More"
      />
      <SignOutConfirm
        visible={confirmSignOut}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          signOut();
        }}
      />
    </Screen>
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
      <Text variant="caption" tone="brand">
        {label}
      </Text>
    </Pressable>
  );
}

/** TM-07f: the question, the one destructive action and Cancel. */
export function SignOutConfirm({
  visible,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const styles = useStyles();
  return (
    <BottomSheet
      visible={visible}
      onDismiss={onCancel}
      title="Sign out of FitBud?"
      subtitle="You'll need your password or an email code to sign back in."
    >
      <View style={styles.confirm}>
        <Button label="Sign out" variant="danger" onPress={onConfirm} />
        <Button label="Cancel" variant="text" onPress={onCancel} />
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((t) => ({
  pressed: { opacity: 0.8 },
  profile: { alignItems: "center", flexDirection: "row", gap: 12 },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  edit: {
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    borderColor: "rgba(255, 255, 255, 0.22)",
    borderRadius: t.radii.button,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 38,
    paddingHorizontal: 14,
  },
  editText: { fontWeight: "600" },
  section: { marginTop: t.layout.section },
  signOut: { marginTop: t.layout.section },
  deleteAccount: { marginTop: 4 },
  footer: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: 8,
  },
  footerLink: { justifyContent: "center", minHeight: 44 },
  confirm: { gap: 9 },
}));
