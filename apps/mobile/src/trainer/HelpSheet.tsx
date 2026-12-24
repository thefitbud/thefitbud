import { useState } from "react";
import { Linking, Platform, View } from "react-native";
import { setStringAsync } from "expo-clipboard";
import Constants from "expo-constants";
import { BottomSheet } from "../components/BottomSheet";
import { Glyph, type GlyphName } from "../components/Glyph";
import { ListRow } from "../components/ListRow";
import { Text } from "../components/Text";
import { buildSupportMailto } from "../lib/support";
import { reportError } from "../lib/reportError";
import { ThemeScope } from "../providers/ThemeProvider";

/** Frame 56 / TM-07e: "App version 1.4.0 • iPhone • More". */
export function buildHelpDetails(input: {
  version: string;
  device: string;
  screen: string;
}): string {
  return `App version ${input.version} • ${input.device} • ${input.screen}`;
}

export function deviceLabel(os: string, isPad = false): string {
  if (os === "ios") return isPad ? "iPad" : "iPhone";
  if (os === "android") return "Android";
  return "Web";
}

/**
 * Copies text with `expo-clipboard` (native and web). Returns false when the
 * copy failed, so the row never shows a tick for a copy that did not happen.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    return await setStringAsync(text);
  } catch (err) {
    reportError("trainer-help-copy", err);
    return false;
  }
}

/**
 * Opens the mail app with the support prefill. On iOS `canOpenURL` is reliable
 * because `mailto` is declared in LSApplicationQueriesSchemes (app.config.js);
 * a false answer means no mail app. Android has no `<queries>` entry for
 * mailto (needs a manifest plugin), so there `canOpenURL` can answer false for
 * an installed mail app: it is skipped and a rejected open is the signal.
 * Web goes straight to open.
 */
export async function openSupportMailOrFallback(
  mailto: string,
  onNoMailApp: () => void,
  open: (url: string) => Promise<unknown> = (url) => Linking.openURL(url),
  canOpen: (url: string) => Promise<boolean> = (url) => Linking.canOpenURL(url),
): Promise<"opened" | "fallback"> {
  try {
    if (Platform.OS === "ios" && !(await canOpen(mailto))) {
      onNoMailApp();
      return "fallback";
    }
    await open(mailto);
    return "opened";
  } catch (err) {
    // The expected no-mail-app answer: logged in dev only, never reported.
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      reportError("trainer-help-mailto", err);
    }
    onNoMailApp();
    return "fallback";
  }
}

type Props = {
  visible: boolean;
  onDismiss: () => void;
  supportEmail: string;
  /** Screen the person was on, shown in the copied details. */
  screen: string;
  /** Test seam; defaults to the real copy. */
  copy?: (text: string) => Promise<boolean>;
};

/**
 * TM-07e Help sheet: Email the FitBud team and Report a problem. Falls back to
 * the copy-address sheet when no mail app is available.
 */
export function HelpSheet(props: Props) {
  return (
    <ThemeScope scheme="system" drivesSystemBars={false}>
      <HelpSheetBody {...props} />
    </ThemeScope>
  );
}

function HelpSheetBody({
  visible,
  onDismiss,
  supportEmail,
  screen,
  copy = copyText,
}: Props) {
  const [copied, setCopied] = useState<"address" | "details" | null>(null);
  const [noMail, setNoMail] = useState(false);
  const version = Constants.expoConfig?.version ?? "0.0.0";
  const details = buildHelpDetails({
    version,
    device: deviceLabel(
      Platform.OS,
      Platform.OS === "ios" && (Platform as { isPad?: boolean }).isPad === true,
    ),
    screen,
  });

  async function run(kind: "address" | "details", text: string) {
    if (await copy(text)) setCopied(kind);
  }

  async function emailTeam(extra?: string) {
    const mailto = buildSupportMailto({
      supportEmail,
      screenId: "TM-07e",
      role: "trainer",
      extra,
    });
    await openSupportMailOrFallback(mailto, () => setNoMail(true));
  }

  function close() {
    setNoMail(false);
    setCopied(null);
    onDismiss();
  }

  const icon = (name: GlyphName) => (color: string) => <Glyph name={name} size={18} color={color} />;

  if (noMail) {
    return (
      <BottomSheet
        visible={visible}
        title="Email FitBud support"
        subtitle="No mail app is set up on this phone"
        onDismiss={close}
      >
        <Text variant="body">
          Write to {supportEmail} from any email app. We'll get back to you within
          a day.
        </Text>
        <View>
          <ListRow
            flush
            chevron={false}
            icon={icon(copied === "address" ? "check" : "mail")}
            title="Copy address"
            subtitle={supportEmail}
            value={copied === "address" ? "Copied" : undefined}
            accessibilityLabel={`Copy address, ${supportEmail}`}
            onPress={() => {
              void run("address", supportEmail);
            }}
          />
          <ListRow
            flush
            divider
            chevron={false}
            icon={icon(copied === "details" ? "check" : "note")}
            title="Copy details"
            subtitle={details}
            value={copied === "details" ? "Copied" : undefined}
            accessibilityLabel={`Copy details, ${details}`}
            onPress={() => {
              void run("details", details);
            }}
          />
        </View>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet visible={visible} title="Help" subtitle="We reply within a working day." onDismiss={close}>
      <View>
        <ListRow
          flush
          icon={icon("mail")}
          title="Email the FitBud team"
          subtitle={supportEmail}
          accessibilityLabel={`Email the FitBud team, ${supportEmail}`}
          onPress={() => {
            void emailTeam();
          }}
        />
        <ListRow
          flush
          divider
          icon={icon("alert")}
          title="Report a problem"
          subtitle="Adds app version and device"
          accessibilityLabel="Report a problem, Adds app version and device"
          onPress={() => {
            void emailTeam(`Details: ${details}`);
          }}
        />
      </View>
    </BottomSheet>
  );
}
