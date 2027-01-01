import { useState } from "react";
import { View } from "react-native";
import { userFacingMessage } from "@fitbud/api-client";
import {
  MCP_CAPABILITY_IDS,
  type McpCapabilities,
  type McpToken,
} from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ErrorBanner } from "../../components/ErrorBanner";
import { HeaderBack } from "../../components/HeaderBack";
import { ListRow } from "../../components/ListRow";
import { Mast, SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { Text } from "../../components/Text";
import { reportError } from "../../lib/reportError";
import { useBackRef, type BackRef } from "../../lib/useBackRef";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { useDiscardGuard } from "../clientlog/useDiscardGuard";
import { AccessEditor } from "./AccessEditor";
import { ConfirmSheet } from "./ConfirmSheet";
import {
  AREAS,
  LEVEL_LABEL,
  accessSummary,
  connectionDay,
  isExpired,
  raisesClientReach,
  sameAccess,
} from "./aiAccess";
import { layout } from "../../components/pagePadding";

type Props = {
  token: McpToken;
  /** False until the coach has agreed to the current text: then it can only be revoked. */
  canEdit: boolean;
  backLabel?: string | undefined;
  backRef?: BackRef | undefined;
  onBack: () => void;
  /** Saved or revoked: back to the list, with a line to show there. */
  onDone: (message: string) => void;
};

/** One connected AI app: when it was used, what it may do, and Revoke. */
export function ConnectionScreen({ token, canEdit, backLabel, backRef, onBack, onDone }: Props) {
  const styles = useStyles();
  const { api, me } = useAuth();
  const timezone = me?.timezone ?? "Asia/Kolkata";
  const before = token.capabilities;
  const [access, setAccess] = useState<McpCapabilities>({ ...before });
  const [messagingAck, setMessagingAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<"raise" | "revoke" | null>(null);
  const expired = isExpired(token);
  const editable = canEdit && !expired;
  const changed = !sameAccess(access, before);
  const newlySends = access.client_messaging === "write" && before.client_messaging !== "write";

  const { requestBack, dialog } = useDiscardGuard(changed, onBack, () => busy, {
    title: "Leave without saving?",
    body: "The changes to this app’s access won’t be saved.",
    keepLabel: "Keep editing",
    discardLabel: "Leave",
  });
  useBackRef(backRef, requestBack);

  async function save() {
    const { item } = await api.patchMcpToken(token.id, { capabilities: access });
    onDone(`${item.name}’s access is updated.`);
  }

  async function submit() {
    if (raisesClientReach(before, access)) {
      setAsking("raise");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await save();
    } catch (err) {
      reportError("ai-connections.save", err);
      setError(userFacingMessage(err));
      setBusy(false);
    }
  }

  const day = (iso: string) => connectionDay(iso, timezone);
  const facts: { title: string; value: string }[] = [
    ...(editable ? [] : [{ title: "Access", value: accessSummary(before, token.scopes) }]),
    { title: "Token starts with", value: `${token.prefix}…` },
    { title: "Created", value: day(token.createdAt) },
    { title: "Last used", value: token.lastUsedAt ? day(token.lastUsedAt) : "Not used yet" },
    { title: expired ? "Stopped working" : "Works until", value: day(token.expiresAt) },
  ];

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={
        changed ? (
          <View style={styles.footer}>
            {error ? <ErrorBanner message={error} /> : null}
            <Button
              testID="ai-save"
              label="Save access"
              loading={busy}
              disabled={newlySends && !messagingAck}
              onPress={() => void submit()}
            />
            <Text variant="caption" style={styles.centred}>
              The token stays the same.
            </Text>
          </View>
        ) : undefined
      }
    >
      <Mast
        plain
        title={token.name}
        leading={<HeaderBack onPress={requestBack} label={backLabel} />}
      />
      {expired ? (
        <Notice
          icon="alert"
          tone="attention"
          text="This connection is no longer active. Create a new one instead."
          style={styles.gap}
        />
      ) : null}
      <Card flush>
        {facts.map(({ title, value }, index) => (
          <ListRow key={title} divider={index > 0} title={title} value={value} />
        ))}
      </Card>

      {editable ? (
        <View pointerEvents={busy ? "none" : "auto"}>
          <AccessEditor
            access={access}
            onChange={setAccess}
            messagingAck={newlySends ? messagingAck : null}
            onMessagingAck={setMessagingAck}
          />
        </View>
      ) : (
        <>
          <SectionTitle title="What it can do" style={styles.section} />
          <Card flush>
            {MCP_CAPABILITY_IDS.map((id, index) => (
              <ListRow
                key={id}
                divider={index > 0}
                title={AREAS[id].label}
                value={LEVEL_LABEL[before[id]]}
              />
            ))}
          </Card>
        </>
      )}

      <Button
        testID="ai-revoke"
        label="Revoke"
        accessibilityLabel={`Revoke ${token.name}`}
        variant="dangerQuiet"
        disabled={busy}
        onPress={() => setAsking("revoke")}
        style={styles.revoke}
      />

      <ConfirmSheet
        visible={asking === "raise"}
        title="Allow client-facing actions?"
        body="These grants let the AI app publish plans, invite or activate clients, or send messages that reach your clients. Check every action yourself before you confirm it in the AI app."
        action="Save access"
        variant="primary"
        onDismiss={() => setAsking(null)}
        onConfirm={save}
      />
      <ConfirmSheet
        visible={asking === "revoke"}
        title={`Revoke ${token.name}?`}
        body="This AI app stops reading from FitBud straight away. You can’t undo this, but you can create a new token. It does not delete what the app already received."
        action="Revoke"
        onDismiss={() => setAsking(null)}
        onConfirm={async () => {
          await api.revokeMcpToken(token.id);
          onDone(`${token.name} is disconnected.`);
        }}
      />
      {dialog}
    </Screen>
  );
}

const useStyles = createThemedStyles(() => ({
  footer: { gap: 9 },
  centred: { textAlign: "center" },
  gap: { marginBottom: 12 },
  section: { marginTop: layout.section },
  revoke: { marginTop: 20 },
}));
