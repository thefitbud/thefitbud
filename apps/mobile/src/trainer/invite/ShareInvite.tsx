import { useEffect, useRef, useState } from "react";
import { Share, View } from "react-native";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Glyph } from "../../components/Glyph";
import { LinkButton } from "../../components/LinkButton";
import { Text } from "../../components/Text";
import { WhatsAppGlyph } from "../../components/m2/WhatsAppGlyph";
import { reportError } from "../../lib/reportError";
import { createThemedStyles, useTheme } from "../../providers/ThemeProvider";
import { openContextualWhatsApp } from "../whatsapp";
import { inviteDay, inviteMessage } from "./inviteModel";

/** A fresh invite link and the ways to send it. FitBud sends nothing itself. */
export function ShareInvite({
  first,
  phoneE164,
  inviteUrl,
  expiresAt,
}: {
  first: string;
  phoneE164: string | null;
  inviteUrl: string;
  expiresAt: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const message = inviteMessage(first, inviteUrl);

  async function copy() {
    setError(null);
    try {
      const { setStringAsync } = await import("expo-clipboard");
      if (!(await setStringAsync(inviteUrl))) throw new Error("clipboard refused");
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      reportError("invite.copy", err);
      setError("Couldn’t copy the link. Share it another way.");
    }
  }

  async function whatsApp() {
    setError(null);
    if (!(await openContextualWhatsApp({ phoneE164, draftText: message }))) {
      setError("Couldn’t open WhatsApp. Copy the link or share it another way.");
    }
  }

  async function share() {
    setError(null);
    try {
      await Share.share({ message });
    } catch (err) {
      reportError("invite.share", err);
      setError("Couldn’t open sharing. Copy the link instead.");
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.link}>
        <Text variant="body" numberOfLines={1} ellipsizeMode="middle" style={styles.url}>
          {inviteUrl.replace(/^https?:\/\//, "")}
        </Text>
        <LinkButton
          testID="invite-copy"
          label={copied ? "Copied" : "Copy"}
          accessibilityLabel={copied ? "Link copied" : "Copy invite link"}
          onPress={() => void copy()}
          style={styles.copy}
        />
      </View>
      {error ? (
        <Text variant="subhead" tone="crit" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button
        testID="invite-whatsapp"
        label="Send on WhatsApp"
        icon={<WhatsAppGlyph size={18} />}
        onPress={() => void whatsApp()}
      />
      <Button
        label="Share another way"
        variant="tint"
        icon={<Glyph name="share" size={17} color={colors.brandInk} />}
        onPress={() => void share()}
      />
      <Text variant="caption" style={styles.note}>
        {`The link works once and expires ${inviteDay(expiresAt)}. ${first} sets a password when they join.`}
      </Text>
    </Card>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: { gap: 9 },
  link: {
    alignItems: "center",
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: t.radii.input,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 46,
    paddingLeft: 12,
  },
  url: { flex: 1, minWidth: 0 },
  copy: { alignItems: "center", minHeight: 44, minWidth: 68, paddingRight: 12 },
  note: { marginHorizontal: 2, marginTop: 2 },
}));
