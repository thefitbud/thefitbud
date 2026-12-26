import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import {
  MCP_MAX_LIVE_TOKENS,
  MCP_TOKEN_LIFETIME_DAYS,
  MCP_TOKEN_NAME_MAX_LENGTH,
  type McpConsentResponse,
  type McpToken,
  type McpTokenScopes,
} from "@fitbud/contracts";
import {
  MCP_CONSENT_COPY,
  MCP_CONSENT_TEXT_VERSION,
  formatCivilDate,
  formatLocalDate,
} from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { apiClient } from "../../lib/api";
import { ErrorState, LoadingBlock, errorKindFromFailure } from "../../components/StatePanels";
import { Button, Checkbox, Modal, Radio } from "../../components/ui";
import { SettingsCard, SettingsRow } from "./SettingsLayout";
import "./McpSettingsPage.css";

const ACCESS: Array<{ value: McpTokenScopes; label: string; help: string }> = [
  { value: "read", label: "Read", help: "It can look up your clients. It can't change anything." },
  {
    value: "read_write",
    label: "Read and notes",
    help: "It can also save private notes, record what you did, and mark Needs you items as noted.",
  },
];

const accessLabel = (scopes: McpTokenScopes) => ACCESS.find((a) => a.value === scopes)!.label;

type PageState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error"; error: unknown }
  | { kind: "ready"; consent: McpConsentResponse; tokens: McpToken[] };

type Confirm = { kind: "revoke"; token: McpToken } | { kind: "turn-off" };

/**
 * AI-MCP-3: a trainer agrees to connect an AI app, creates a token for it and
 * disconnects it. The token lives only in this component's state, so it is gone
 * as soon as the trainer leaves the page (D-AIMCP-3).
 */
export function McpSettingsPage() {
  const { me } = useAuth();
  const timezone = me?.timezone ?? "Asia/Kolkata";
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [secret, setSecret] = useState<{ token: string; item: McpToken } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const latest = useRef(0);

  /** A quiet refresh that fails keeps what is on screen, above all a new token. */
  const load = useCallback(async (quiet = false) => {
    const run = ++latest.current;
    try {
      const [consent, tokens] = await Promise.all([
        apiClient.getMcpConsent(),
        apiClient.listMcpTokens(),
      ]);
      if (run !== latest.current) return;
      setState({ kind: "ready", consent, tokens: tokens.items.filter((t) => !t.revokedAt) });
    } catch (error) {
      if (run !== latest.current) return;
      if (error instanceof ApiClientError && error.code === "MCP_UNAVAILABLE") {
        setState({ kind: "unavailable" });
      } else if (!quiet) {
        setState({ kind: "error", error });
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  if (state.kind === "loading") return <LoadingBlock label="Loading AI connections" />;
  if (state.kind === "unavailable") {
    return (
      <SettingsCard title="AI connections" testId="screen-settings-ai">
        <p className="mcp-text mcp-pad" data-testid="mcp-unavailable">
          AI connections are not available yet.
        </p>
      </SettingsCard>
    );
  }
  if (state.kind === "error") {
    const { error } = state;
    return (
      <ErrorState
        title="Couldn't load AI connections"
        message={userFacingMessage(error)}
        kind={error instanceof ApiClientError ? errorKindFromFailure(error) : "server"}
        onRetry={() => {
          setState({ kind: "loading" });
          void load();
        }}
      />
    );
  }

  const { consent, tokens } = state;
  const day = (iso: string) => formatCivilDate(formatLocalDate(new Date(iso), timezone));

  return (
    <div className="mcp-stack" data-testid="screen-settings-ai">
      {secret ? (
        <SecretCard
          secret={secret}
          mcpUrl={consent.mcpUrl}
          onDone={() => {
            setSecret(null);
            setStatus(`${secret.item.name} is ready. Its token is no longer shown.`);
          }}
        />
      ) : consent.consented ? (
        <CreateCard
          liveCount={tokens.filter((t) => new Date(t.expiresAt).getTime() > Date.now()).length}
          onCreated={(token, item) => {
            setStatus(null);
            setSecret({ token, item });
            setState({ kind: "ready", consent, tokens: [item, ...tokens] });
          }}
          onFailed={() => void load(true)}
        />
      ) : (
        <OptInCard
          changed={Boolean(consent.consentedAt)}
          onAgreed={(next) => {
            setStatus(null);
            setState({ kind: "ready", consent: next, tokens });
          }}
        />
      )}

      <p className="mcp-status" role="status">
        {status}
      </p>

      {tokens.length > 0 ? (
        <ConnectionsCard
          tokens={tokens}
          day={day}
          onRevoke={(token) => {
            setStatus(null);
            setConfirm({ kind: "revoke", token });
          }}
        />
      ) : null}

      {consent.consented || tokens.length > 0 ? (
        <SettingsCard title="Turn off AI connections" testId="mcp-turn-off">
          <SettingsRow
            label="Withdraw your agreement"
            help="Disconnects every AI app at once. You can agree again later."
            inline
          >
            <Button variant="danger-quiet" onClick={() => setConfirm({ kind: "turn-off" })}>
              Turn off
            </Button>
          </SettingsRow>
        </SettingsCard>
      ) : null}

      {confirm ? (
        <ConfirmModal
          confirm={confirm}
          onClose={() => setConfirm(null)}
          onDone={(message, next) => {
            setConfirm(null);
            // Revoking an older connection must not take away a token not copied yet.
            if (confirm.kind === "turn-off" || confirm.token.id === secret?.item.id) setSecret(null);
            setStatus(message);
            setState({
              kind: "ready",
              consent: next ?? consent,
              tokens: confirm.kind === "revoke" ? tokens.filter((t) => t.id !== confirm.token.id) : [],
            });
          }}
        />
      ) : null}
    </div>
  );
}

function OptInCard({
  changed,
  onAgreed,
}: {
  changed: boolean;
  onAgreed: (consent: McpConsentResponse) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      onAgreed(await apiClient.recordMcpConsent({ consentTextVersion: MCP_CONSENT_TEXT_VERSION }));
    } catch (err) {
      setError(userFacingMessage(err));
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title={MCP_CONSENT_COPY.title}
      testId="mcp-opt-in"
      footer={
        <Button disabled={!checked || busy} onClick={() => void agree()}>
          {busy ? "Saving…" : "Agree and continue"}
        </Button>
      }
    >
      <div className="mcp-pad mcp-text">
        {changed ? (
          <p className="mcp-changed">
            This text has changed since you agreed. Read it again before you add another AI app.
          </p>
        ) : null}
        <p>{MCP_CONSENT_COPY.intro}</p>
        <ul className="mcp-points">
          {MCP_CONSENT_COPY.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p>
          Read more in the <Link to="/privacy">Privacy Policy</Link> and the{" "}
          <Link to="/terms/trainer">Trainer Terms</Link>.
        </p>
        <div className="mcp-agree">
          <Checkbox checked={checked} onChange={setChecked}>
            <span>{MCP_CONSENT_COPY.checkbox}</span>
          </Checkbox>
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </SettingsCard>
  );
}

function CreateCard({
  liveCount,
  onCreated,
  onFailed,
}: {
  liveCount: number;
  onCreated: (token: string, item: McpToken) => void;
  onFailed: () => void;
}) {
  const nameId = useId();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<McpTokenScopes>("read");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = liveCount >= MCP_MAX_LIVE_TOKENS;

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy || full) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiClient.createMcpToken({ name: name.trim(), scopes });
      onCreated(created.token, created.item);
    } catch (err) {
      setError(userFacingMessage(err));
      setBusy(false);
      // The answer may have been lost after the token was made: show what exists.
      onFailed();
    }
  }

  return (
    <SettingsCard title="Connect an AI app" testId="mcp-create">
      <form onSubmit={(event) => void create(event)}>
        <div className="srow">
          <div className="srow-label">
            <label htmlFor={nameId}>
              <b>Name</b>
            </label>
            <span>So you can tell your connections apart.</span>
          </div>
          <div className="srow-value">
            <div className="ui-input">
              <input
                id={nameId}
                value={name}
                maxLength={MCP_TOKEN_NAME_MAX_LENGTH}
                autoComplete="off"
                placeholder="Claude on my laptop"
                disabled={full}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
        </div>
        <SettingsRow label="What it can do" labelId="mcp-access">
          <div className="mcp-access" role="radiogroup" aria-labelledby="mcp-access">
            {ACCESS.map((option) => (
              <Radio
                key={option.value}
                checked={scopes === option.value}
                onChange={() => setScopes(option.value)}
              >
                <span>
                  <b>{option.label}</b>
                  <small>{option.help}</small>
                </span>
              </Radio>
            ))}
          </div>
        </SettingsRow>
        {error ? (
          <p className="form-error mcp-pad" role="alert">
            {error}
          </p>
        ) : null}
        <footer className="settings-card-f">
          <Button type="submit" disabled={!name.trim() || busy || full}>
            {busy ? "Creating…" : "Create token"}
          </Button>
          <span className="settings-note">
            {full
              ? `You have ${MCP_MAX_LIVE_TOKENS} connections. Revoke one to add another.`
              : `A token works for ${MCP_TOKEN_LIFETIME_DAYS} days, then you create a new one.`}
          </span>
        </footer>
      </form>
    </SettingsCard>
  );
}

function SecretCard({
  secret,
  mcpUrl,
  onDone,
}: {
  secret: { token: string; item: McpToken };
  mcpUrl: string;
  onDone: () => void;
}) {
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <SettingsCard
      title={`Connect ${secret.item.name}`}
      testId="mcp-secret"
      footer={<Button onClick={onDone}>I have copied it</Button>}
    >
      <div className="mcp-pad mcp-text">
        <p ref={heading} tabIndex={-1} className="mcp-once">
          Copy the token now. FitBud shows it only this once. Anyone who has it can read your
          clients&apos; information, so treat it like a password.
        </p>
        <CopyLine label="Token" value={secret.token} testId="mcp-token" />
        <CopyLine label="Server address" value={mcpUrl} testId="mcp-url" />
        <h3>In Claude</h3>
        <ol className="mcp-points">
          <li>Open Settings, then Connectors, and choose Add custom connector.</li>
          <li>Paste the server address and continue.</li>
          <li>Choose API key as the sign-in method and paste the token. Send it as Authorization: Bearer.</li>
          <li>In a chat, turn the connector on from the + menu.</li>
        </ol>
        <h3>In another AI app</h3>
        <p>
          It needs to support remote MCP servers with a token. Give it the server address and this
          header:
        </p>
        <code className="mcp-code">Authorization: Bearer &lt;token&gt;</code>
      </div>
    </SettingsCard>
  );
}

function CopyLine({ label, value, testId }: { label: string; value: string; testId: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("copied");
    } catch {
      // Blocked or missing clipboard: the value is on screen to select by hand.
      setResult("failed");
    }
  }

  return (
    <div className="mcp-copy">
      <span className="mcp-copy-label">{label}</span>
      <code className="mcp-code" data-testid={testId}>
        {value}
      </code>
      <Button variant="secondary" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy()}>
        {result === "copied" ? "Copied" : "Copy"}
      </Button>
      <span className="mcp-copy-note" role="status">
        {result === "failed" ? "Couldn't copy. Select the text and copy it yourself." : null}
      </span>
    </div>
  );
}

function ConnectionsCard({
  tokens,
  day,
  onRevoke,
}: {
  tokens: McpToken[];
  day: (iso: string) => string;
  onRevoke: (token: McpToken) => void;
}) {
  return (
    <SettingsCard title="Your connections" testId="mcp-connections">
      <ul className="mcp-list">
        {tokens.map((token) => {
          const expired = new Date(token.expiresAt).getTime() <= Date.now();
          return (
            <li key={token.id} data-testid="mcp-connection">
              <div>
                <b>{token.name}</b>
                <span>
                  {accessLabel(token.scopes)} · <code>{token.prefix}…</code>
                </span>
                <span>
                  Created {day(token.createdAt)} ·{" "}
                  {token.lastUsedAt ? `Last used ${day(token.lastUsedAt)}` : "Not used yet"} ·{" "}
                  {expired ? `Stopped working ${day(token.expiresAt)}` : `Works until ${day(token.expiresAt)}`}
                </span>
              </div>
              <Button
                variant="danger-quiet"
                aria-label={`Revoke ${token.name}`}
                onClick={() => onRevoke(token)}
              >
                Revoke
              </Button>
            </li>
          );
        })}
      </ul>
    </SettingsCard>
  );
}

function ConfirmModal({
  confirm,
  onClose,
  onDone,
}: {
  confirm: Confirm;
  onClose: () => void;
  /** `consent` is the new state after turning everything off. */
  onDone: (message: string, consent?: McpConsentResponse) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const one = confirm.kind === "revoke" ? confirm.token : null;

  async function go() {
    setBusy(true);
    setError(null);
    try {
      if (one) {
        await apiClient.revokeMcpToken(one.id);
        onDone(`${one.name} is disconnected.`);
      } else {
        onDone(
          "AI connections are off. Every AI app is disconnected.",
          await apiClient.revokeMcpConsent(),
        );
      }
    } catch (err) {
      setError(userFacingMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={one ? `Revoke ${one.name}?` : "Turn off AI connections?"}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void go()}>
            {busy ? "Working…" : one ? "Revoke" : "Turn off"}
          </Button>
        </>
      }
    >
      <p className="mcp-text">
        {one
          ? "This AI app stops reading from FitBud straight away. You can't undo this, but you can create a new token."
          : "Every AI app stops reading from FitBud straight away and its token stops working for good."}{" "}
        It does not delete what the app already received.
      </p>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
