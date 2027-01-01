import { useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import {
  MCP_CAPABILITIES_LOOK_ONLY,
  MCP_MAX_LIVE_TOKENS,
  MCP_TOKEN_LIFETIME_DAYS,
  MCP_TOKEN_NAME_MAX_LENGTH,
  type McpCapabilities,
} from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { HeaderBack } from "../../components/HeaderBack";
import { Mast, SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { useBackRef, type BackRef } from "../../lib/useBackRef";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { useDiscardGuard } from "../clientlog/useDiscardGuard";
import { AccessEditor } from "./AccessEditor";
import { sameAccess } from "./aiAccess";
import { CopyLine } from "./CopyLine";

/** The setup in Claude. It is done in a browser or the desktop app, then works on the phone too. */
const CLAUDE_STEPS = [
  "Open claude.ai in a browser, or the Claude desktop app.",
  "Open Settings, then Connectors, and choose Add custom connector.",
  "Paste the server address and continue.",
  "Choose API key as the sign-in method and paste the token. Send it as Authorization: Bearer.",
  "In a chat, turn the connector on from the + menu.",
];

type Created = { token: string; name: string };

type Props = {
  mcpUrl: string;
  /** Connections that still work; a coach can have five. */
  liveCount: number;
  backLabel?: string | undefined;
  backRef?: BackRef | undefined;
  onBack: () => void;
  /** The token has been dealt with: back to the list, with a line to show there. */
  onDone: (message: string) => void;
};

/** Name an AI app, choose what it may do, then copy its token, which is shown once. */
export function ConnectAppScreen(props: Props) {
  const [created, setCreated] = useState<Created | null>(null);
  return created ? (
    <TokenPage {...props} created={created} />
  ) : (
    <SetupPage {...props} onCreated={setCreated} />
  );
}

function SetupPage({
  liveCount,
  backLabel,
  backRef,
  onBack,
  onCreated,
}: Props & { onCreated: (created: Created) => void }) {
  const styles = useStyles();
  const { api } = useAuth();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<McpCapabilities>({ ...MCP_CAPABILITIES_LOOK_ONLY });
  const [messagingAck, setMessagingAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = liveCount >= MCP_MAX_LIVE_TOKENS;
  const ready =
    name.trim().length > 0 && !full && (access.client_messaging !== "write" || messagingAck);

  const { requestBack, dialog } = useDiscardGuard(
    name.trim().length > 0 || !sameAccess(access, MCP_CAPABILITIES_LOOK_ONLY),
    onBack,
    // A token on its way is shown once: wait for it.
    () => busy,
    {
      title: "Leave without connecting?",
      body: "What you chose won’t be saved.",
      keepLabel: "Keep editing",
      discardLabel: "Leave",
    },
  );
  useBackRef(backRef, requestBack);

  async function create() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const made = await api.createMcpToken({ name: name.trim(), capabilities: access });
      onCreated({ token: made.token, name: made.item.name });
    } catch (err) {
      reportError("ai-connections.create", err);
      setError(userFacingMessage(err));
      setBusy(false);
    }
  }

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={
        <View style={styles.footer}>
          {error ? <ErrorBanner message={error} /> : null}
          <Button
            testID="ai-create"
            label="Create token"
            loading={busy}
            disabled={!ready}
            onPress={() => void create()}
          />
          <Text variant="caption" style={styles.centred}>
            {full
              ? `You have ${MCP_MAX_LIVE_TOKENS} connections. Revoke one to add another.`
              : `A token works for ${MCP_TOKEN_LIFETIME_DAYS} days, then you create a new one.`}
          </Text>
        </View>
      }
    >
      <Mast
        plain
        title="Connect an AI app"
        leading={<HeaderBack onPress={requestBack} label={backLabel} />}
      />
      <View pointerEvents={busy ? "none" : "auto"}>
        <Card style={styles.nameCard}>
          <Field
            testID="ai-name"
            label="Name"
            hint="So you can tell your connections apart."
            placeholder="Claude on my laptop"
            value={name}
            maxLength={MCP_TOKEN_NAME_MAX_LENGTH}
            autoComplete="off"
            editable={!full}
            onChangeText={setName}
          />
        </Card>
        <AccessEditor
          access={access}
          onChange={setAccess}
          messagingAck={messagingAck}
          onMessagingAck={setMessagingAck}
        />
      </View>
      {dialog}
    </Screen>
  );
}

function TokenPage({
  created,
  mcpUrl,
  backLabel,
  backRef,
  onDone,
}: Props & { created: Created }) {
  const styles = useStyles();
  const [copied, setCopied] = useState(false);
  const finish = () => onDone(`${created.name} is ready. Its token is no longer shown.`);
  const { requestBack, dialog } = useDiscardGuard(!copied, finish, undefined, {
    title: "Leave without copying the token?",
    body: "FitBud shows it only this once. Without it you would have to create a new one.",
    keepLabel: "Stay here",
    discardLabel: "Leave",
  });
  useBackRef(backRef, requestBack);

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={<Button testID="ai-copied" label="I have copied it" onPress={finish} />}
    >
      <Mast
        plain
        title={`Connect ${created.name}`}
        leading={<HeaderBack onPress={requestBack} label={backLabel} />}
      />
      <Notice
        icon="lock"
        tone="attention"
        text="Copy the token now. FitBud shows it only this once. Anyone who has it can read your clients’ information, so treat it like a password."
        style={styles.gap}
      />
      <View style={styles.lines}>
        <CopyLine
          label="Token"
          value={created.token}
          onCopied={() => setCopied(true)}
          testID="ai-token"
        />
        <CopyLine label="Server address" value={mcpUrl} testID="ai-url" />
      </View>

      <SectionTitle title="In Claude" style={styles.section} />
      <Card style={styles.steps}>
        {CLAUDE_STEPS.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={styles.number}>
              <Text variant="caption" tone="brandInk" style={styles.numberText}>
                {index + 1}
              </Text>
            </View>
            <Text variant="body" style={styles.flex}>
              {step}
            </Text>
          </View>
        ))}
        <Text variant="caption">
          Once it is on there, you can use it in the Claude app on your phone too.
        </Text>
      </Card>

      <SectionTitle title="In another AI app" style={styles.section} />
      <Card style={styles.steps}>
        <Text variant="body">
          It needs to support remote MCP servers with a token. Give it the server address and this
          header:
        </Text>
        <Text variant="body" selectable style={styles.header}>
          {"Authorization: Bearer <token>"}
        </Text>
      </Card>
      {dialog}
    </Screen>
  );
}

const useStyles = createThemedStyles((t) => ({
  footer: { gap: 9 },
  centred: { textAlign: "center" },
  nameCard: { paddingBottom: 0 },
  gap: { marginBottom: 12 },
  lines: { gap: 10 },
  section: { marginTop: t.layout.section },
  steps: { gap: 12 },
  step: { flexDirection: "row", gap: 11 },
  number: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 12,
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  numberText: { fontWeight: "700" },
  flex: { flex: 1 },
  header: { fontWeight: "600" },
}));
