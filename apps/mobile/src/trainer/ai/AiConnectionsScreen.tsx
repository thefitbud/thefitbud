import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { McpConsentResponse, McpToken } from "@fitbud/contracts";
import { MCP_CONSENT_COPY, MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Glyph } from "../../components/Glyph";
import { HeaderBack } from "../../components/HeaderBack";
import { LinkButton } from "../../components/LinkButton";
import { ListRow } from "../../components/ListRow";
import { ListSkeleton } from "../../components/ListSkeleton";
import { Mast, SectionTitle } from "../../components/Mast";
import { Notice } from "../../components/Notice";
import { Screen } from "../../components/Screen";
import { StateHero } from "../../components/StateHero";
import { Text } from "../../components/Text";
import { Tick } from "../../components/Tick";
import { reportError } from "../../lib/reportError";
import { createThemedStyles } from "../../providers/ThemeProvider";
import { useLegalDocument } from "../../screens/LegalDocumentScreen";
import { accessSummary, connectionDay, isExpired } from "./aiAccess";
import { ConfirmSheet } from "./ConfirmSheet";

type PageState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error"; text: string }
  | { kind: "ready"; consent: McpConsentResponse; tokens: McpToken[] };

type Props = {
  /** Short name of the screen below, for the iOS back label. */
  backLabel?: string | undefined;
  /** False while another screen lies on top; on return the list is read again. */
  active?: boolean;
  /** What just happened on a screen that was on top: "Laptop is disconnected." */
  message: string | null;
  onMessage: (message: string | null) => void;
  onBack: () => void;
  onConnect: (consent: McpConsentResponse, liveCount: number) => void;
  /** `canEdit` is false until the coach has agreed to the current text. */
  onOpenConnection: (token: McpToken, canEdit: boolean) => void;
};

/**
 * More → AI connections: agree first, then connect AI apps, see them and turn
 * them off. The phone's version of trainer web's Settings → AI connections.
 */
export function AiConnectionsScreen({
  backLabel,
  active = true,
  message,
  onMessage,
  onBack,
  onConnect,
  onOpenConnection,
}: Props) {
  const styles = useStyles();
  const { api } = useAuth();
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [turningOff, setTurningOff] = useState(false);
  const latest = useRef(0);

  const load = useCallback(
    async (quiet: boolean) => {
      const run = ++latest.current;
      if (!quiet) setState({ kind: "loading" });
      try {
        const [consent, tokens] = await Promise.all([api.getMcpConsent(), api.listMcpTokens()]);
        if (run !== latest.current) return;
        setState({ kind: "ready", consent, tokens: tokens.items.filter((t) => !t.revokedAt) });
      } catch (err) {
        if (run !== latest.current) return;
        if (err instanceof ApiClientError && err.code === "MCP_UNAVAILABLE") {
          setState({ kind: "unavailable" });
          return;
        }
        reportError("ai-connections.load", err);
        // A failed quiet read keeps the list already on screen.
        setState((current) =>
          quiet && current.kind === "ready"
            ? current
            : { kind: "error", text: userFacingMessage(err) },
        );
      }
    },
    [api],
  );

  const read = useRef(false);
  useEffect(() => {
    if (!active) return;
    void load(read.current);
    read.current = true;
  }, [active, load]);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  const back = <HeaderBack onPress={onBack} label={backLabel} />;
  const ready = state.kind === "ready" ? state : null;
  const consented = ready?.consent.consented ?? false;
  const tokens = ready?.tokens ?? [];

  return (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      footer={
        ready && consented ? (
          <Button
            testID="ai-connect"
            label="Connect an AI app"
            onPress={() => {
              onMessage(null);
              onConnect(ready.consent, tokens.filter((t) => !isExpired(t)).length);
            }}
          />
        ) : undefined
      }
    >
      <Mast
        plain
        title="AI connections"
        subtitle="Use FitBud from an AI app you already have"
        leading={back}
      />
      {message ? (
        <Notice icon="check" tone="good" text={message} style={styles.gap} testID="ai-message" />
      ) : null}

      {state.kind === "loading" ? <ListSkeleton label="Loading AI connections" rows={3} /> : null}
      {state.kind === "unavailable" ? (
        <StateHero
          icon="link"
          title="Not available yet"
          body="AI connections are not available yet."
          style={styles.state}
        />
      ) : null}
      {state.kind === "error" ? (
        <StateHero
          icon="cloudAlert"
          title="Couldn’t load AI connections"
          body={state.text}
          style={styles.state}
        >
          <Button label="Try again" onPress={() => void load(false)} style={styles.stateButton} />
        </StateHero>
      ) : null}

      {ready && !consented ? (
        <OptIn
          changed={Boolean(ready.consent.consentedAt)}
          onAgreed={(consent) => {
            latest.current += 1;
            onMessage(null);
            setState({ ...ready, consent });
          }}
        />
      ) : null}
      {ready && consented && tokens.length === 0 ? (
        <StateHero
          icon="link"
          title="No AI app connected"
          body="Connect one and ask it about your clients, in your own words."
          style={styles.state}
        />
      ) : null}
      {ready && tokens.length > 0 ? (
        <Connections
          tokens={tokens}
          first={consented}
          onOpen={(token) => {
            onMessage(null);
            onOpenConnection(token, consented);
          }}
        />
      ) : null}
      {ready && (consented || tokens.length > 0) ? (
        <Button
          testID="ai-turn-off"
          label="Turn off AI connections"
          variant="dangerText"
          onPress={() => setTurningOff(true)}
          style={styles.turnOff}
        />
      ) : null}

      <TurnOffSheet
        visible={turningOff}
        onDismiss={() => setTurningOff(false)}
        onDone={(consent) => {
          latest.current += 1;
          setTurningOff(false);
          setState({ kind: "ready", consent, tokens: [] });
          onMessage("AI connections are off. Every AI app is disconnected.");
        }}
      />
    </Screen>
  );
}

/** The text a coach agrees to before the first connection, and again when it changes. */
function OptIn({
  changed,
  onAgreed,
}: {
  changed: boolean;
  onAgreed: (consent: McpConsentResponse) => void;
}) {
  const styles = useStyles();
  const { api } = useAuth();
  const legal = useLegalDocument();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      onAgreed(await api.recordMcpConsent({ consentTextVersion: MCP_CONSENT_TEXT_VERSION }));
    } catch (err) {
      reportError("ai-connections.agree", err);
      // The text ships with the app, so there is no page to reload here.
      const outdated = err instanceof ApiClientError && err.code === "MCP_CONSENT_OUTDATED";
      setError(
        outdated
          ? "This text has been updated since this version of the app. Update FitBud, or agree on trainer web."
          : userFacingMessage(err),
      );
      setBusy(false);
    }
  }

  return (
    <View testID="ai-opt-in">
      {changed ? (
        <Notice
          icon="alert"
          tone="attention"
          text="This text has changed since you agreed. Read it again before you add another AI app."
          style={styles.gap}
        />
      ) : null}
      <Card style={styles.card}>
        <Text variant="headline" accessibilityRole="header">
          {MCP_CONSENT_COPY.title}
        </Text>
        <Text variant="body">{MCP_CONSENT_COPY.intro}</Text>
        {MCP_CONSENT_COPY.points.map((point) => (
          <View key={point} style={styles.point}>
            <View style={styles.dot} />
            <Text variant="body" tone="ink2" style={styles.flex}>
              {point}
            </Text>
          </View>
        ))}
        <View style={styles.links}>
          <LinkButton
            label="Privacy Policy"
            arrow
            accessibilityLabel="Privacy Policy, opens in the app"
            onPress={() => legal.open("/privacy")}
            style={styles.link}
          />
          <LinkButton
            label="Trainer Terms"
            arrow
            accessibilityLabel="Trainer Terms, opens in the app"
            onPress={() => legal.open("/terms/trainer")}
            style={styles.link}
          />
        </View>
      </Card>
      <View style={styles.agree}>
        <Tick
          testID="ai-agree"
          label={MCP_CONSENT_COPY.checkbox}
          checked={checked}
          onChange={setChecked}
        />
        {error ? <ErrorBanner message={error} /> : null}
        <Button
          label="Agree and continue"
          loading={busy}
          disabled={!checked}
          onPress={() => void agree()}
        />
      </View>
      {legal.modal}
    </View>
  );
}

function Connections({
  tokens,
  first,
  onOpen,
}: {
  tokens: McpToken[];
  /** Nothing above it on the page. */
  first: boolean;
  onOpen: (token: McpToken) => void;
}) {
  const styles = useStyles();
  const { me } = useAuth();
  const timezone = me?.timezone ?? "Asia/Kolkata";
  return (
    <View testID="ai-connections">
      <SectionTitle title="Your connections" first={first} style={first ? null : styles.section} />
      <Card flush>
        {tokens.map((token, index) => {
          const use = isExpired(token)
            ? `Stopped working ${connectionDay(token.expiresAt, timezone)}`
            : token.lastUsedAt
              ? `Last used ${connectionDay(token.lastUsedAt, timezone)}`
              : "Not used yet";
          return (
            <ListRow
              key={token.id}
              testID="ai-connection"
              divider={index > 0}
              icon={(color) => <Glyph name="link" size={18} color={color} />}
              title={token.name}
              subtitle={`${accessSummary(token.capabilities, token.scopes)} · ${use}`}
              onPress={() => onOpen(token)}
            />
          );
        })}
      </Card>
    </View>
  );
}

function TurnOffSheet({
  visible,
  onDismiss,
  onDone,
}: {
  visible: boolean;
  onDismiss: () => void;
  onDone: (consent: McpConsentResponse) => void;
}) {
  const { api } = useAuth();
  return (
    <ConfirmSheet
      visible={visible}
      title="Turn off AI connections?"
      body="Every AI app stops reading from FitBud straight away and its token stops working for good. It does not delete what the app already received. You can agree again later."
      action="Turn off"
      onDismiss={onDismiss}
      onConfirm={async () => onDone(await api.revokeMcpConsent())}
    />
  );
}

const useStyles = createThemedStyles((t) => ({
  gap: { marginBottom: 12 },
  state: { marginTop: 40 },
  stateButton: { alignSelf: "stretch", marginTop: 18 },
  section: { marginTop: t.layout.section },
  card: { gap: 12 },
  point: { flexDirection: "row", gap: 10 },
  dot: {
    backgroundColor: t.colors.brand,
    borderRadius: 3,
    height: 6,
    marginTop: 8,
    width: 6,
  },
  flex: { flex: 1 },
  links: { columnGap: 18, flexDirection: "row", flexWrap: "wrap" },
  link: { minHeight: t.touchTarget },
  agree: { gap: 14, marginTop: 14 },
  turnOff: { marginTop: 18 },
}));
