import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import {
  MCP_CAPABILITY_IDS,
  MCP_CAPABILITIES_LOOK_ONLY,
  MCP_MAX_LIVE_TOKENS,
  MCP_PRESET_CAPABILITIES,
  MCP_TOKEN_LIFETIME_DAYS,
  MCP_TOKEN_NAME_MAX_LENGTH,
  mcpCapabilitiesFromV1Scopes,
  type McpCapabilities,
  type McpCapabilityId,
  type McpCapabilityLevel,
  type McpConsentResponse,
  type McpPresetId,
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
import { Button, Checkbox, Chip, ConfirmDialog, Modal, ModalCancel } from "../../components/ui";
import type { SegOption } from "../../components/ui/Seg";
import { Seg } from "../../components/ui/Seg";
import { SettingsCard, SettingsRow } from "./SettingsLayout";
import "./McpSettingsPage.css";

const PRESET_ORDER: McpPresetId[] = [
  "look_only",
  "look_and_notes",
  "coaching_drafts",
  "full_coaching",
  "custom",
];

const PRESET_LABEL: Record<McpPresetId, string> = {
  look_only: "Look only",
  look_and_notes: "Look and notes",
  coaching_drafts: "Coaching drafts",
  full_coaching: "Full coaching",
  custom: "Custom",
};

const LEGACY_SCOPE_LABEL: Record<McpTokenScopes, string> = {
  read: "Read",
  read_write: "Read and notes",
};

const AREA_LABEL: Record<McpCapabilityId, string> = {
  clients_activity: "Clients and activity",
  exceptions_reviews: "Exceptions and reviews",
  libraries: "Exercises and libraries",
  templates: "Templates",
  plans: "Client plans",
  onboarding: "Client onboarding",
  client_messaging: "Client messages",
};

const LEVEL_LABEL: Record<McpCapabilityLevel, string> = {
  off: "Off",
  read: "Read",
  draft: "Draft",
  write: "Write",
};

const LEVEL_RANK: Record<McpCapabilityLevel, number> = { off: 0, read: 1, draft: 2, write: 3 };

const RISK_WRITE_NOTE: Partial<Record<McpCapabilityId, string>> = {
  exceptions_reviews: "It can resolve items and record check-in reviews. The client is told about a review.",
  plans: "It can publish, schedule, or assign live plans to clients.",
  onboarding: "It can send invite emails, review onboarding, and activate coaching for a client.",
  client_messaging: "It can answer clients' questions and send reminders that reach the client.",
};

function capabilitiesEqual(a: McpCapabilities, b: McpCapabilities): boolean {
  return MCP_CAPABILITY_IDS.every((id) => a[id] === b[id]);
}

function presetFromCapabilities(caps: McpCapabilities): McpPresetId {
  for (const id of PRESET_ORDER) {
    if (id === "custom") continue;
    if (capabilitiesEqual(caps, MCP_PRESET_CAPABILITIES[id])) return id;
  }
  return "custom";
}

/** Short list label; legacy v1 rows keep the old scope names when the map matches. */
export function grantSummaryLabel(caps: McpCapabilities, scopes: McpTokenScopes): string {
  const preset = presetFromCapabilities(caps);
  if (preset !== "custom") return PRESET_LABEL[preset];
  if (capabilitiesEqual(caps, mcpCapabilitiesFromV1Scopes(scopes))) return LEGACY_SCOPE_LABEL[scopes];
  return PRESET_LABEL.custom;
}

function levelsForArea(id: McpCapabilityId): McpCapabilityLevel[] {
  switch (id) {
    case "clients_activity":
      return ["off", "read"];
    case "exceptions_reviews":
    case "plans":
      return ["off", "read", "draft", "write"];
    case "libraries":
      return ["off", "read", "write"];
    case "templates":
      return ["off", "read", "draft"];
    case "onboarding":
    case "client_messaging":
      return ["off", "read", "write"];
    default:
      return ["off", "read"];
  }
}

function areaSegOptions(id: McpCapabilityId): SegOption<McpCapabilityLevel>[] {
  return levelsForArea(id).map((value) => ({ value, label: LEVEL_LABEL[value] }));
}

function isClientFacingWriteLevel(id: McpCapabilityId, level: McpCapabilityLevel): boolean {
  return (
    level === "write" &&
    (id === "plans" || id === "onboarding" || id === "client_messaging")
  );
}

function raisedClientFacingWrite(before: McpCapabilities, after: McpCapabilities): boolean {
  for (const id of MCP_CAPABILITY_IDS) {
    if (!isClientFacingWriteLevel(id, after[id])) continue;
    if (LEVEL_RANK[after[id]] > LEVEL_RANK[before[id]]) return true;
  }
  return false;
}

type PageState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error"; error: unknown }
  | { kind: "ready"; consent: McpConsentResponse; tokens: McpToken[] };

type Confirm =
  | { kind: "revoke"; token: McpToken }
  | { kind: "turn-off" };

type EditAccess = { token: McpToken };

/**
 * AI-MCP-3 / AI-MCP-V2-3: opt in, mint with per-area grants, edit live connections, revoke.
 */
export function McpSettingsPage() {
  const { me } = useAuth();
  const timezone = me?.timezone ?? "Asia/Kolkata";
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [secret, setSecret] = useState<{ token: string; item: McpToken } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [editAccess, setEditAccess] = useState<EditAccess | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const latest = useRef(0);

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
          onEdit={
            consent.consented
              ? (token) => {
                  setStatus(null);
                  setEditAccess({ token });
                }
              : undefined
          }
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

      {editAccess ? (
        <EditAccessModal
          token={editAccess.token}
          onClose={() => setEditAccess(null)}
          onSaved={(item) => {
            setEditAccess(null);
            setStatus(`${item.name}'s access is updated.`);
            setState({
              kind: "ready",
              consent,
              tokens: tokens.map((t) => (t.id === item.id ? item : t)),
            });
          }}
        />
      ) : null}

      {confirm ? (
        <ConfirmModal
          confirm={confirm}
          onClose={() => setConfirm(null)}
          onDone={(message, next) => {
            setConfirm(null);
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

function CapabilityAccessEditor({
  capabilities,
  preset,
  messagingAck,
  onCapabilitiesChange,
  onPresetChange,
  onMessagingAckChange,
}: {
  capabilities: McpCapabilities;
  preset: McpPresetId;
  messagingAck: boolean;
  onCapabilitiesChange: (next: McpCapabilities) => void;
  onPresetChange: (id: McpPresetId) => void;
  onMessagingAckChange: (on: boolean) => void;
}) {
  function applyPreset(id: Exclude<McpPresetId, "custom">) {
    onPresetChange(id);
    onCapabilitiesChange({ ...MCP_PRESET_CAPABILITIES[id] });
    onMessagingAckChange(false);
  }

  function setArea(id: McpCapabilityId, level: McpCapabilityLevel) {
    const next = { ...capabilities, [id]: level };
    onCapabilitiesChange(next);
    onPresetChange(presetFromCapabilities(next));
    if (id === "client_messaging" && level !== "write") onMessagingAckChange(false);
  }

  const messagingWrite = capabilities.client_messaging === "write";

  return (
    <>
      <SettingsRow label="Preset" labelId="mcp-presets">
        <div className="mcp-presets" role="group" aria-labelledby="mcp-presets">
          {PRESET_ORDER.map((id) => (
            <Chip
              key={id}
              selected={preset === id}
              data-testid={`mcp-preset-${id}`}
              onClick={() => {
                if (id === "custom") {
                  onPresetChange("custom");
                  return;
                }
                applyPreset(id);
              }}
            >
              {PRESET_LABEL[id]}
            </Chip>
          ))}
        </div>
      </SettingsRow>
      <div className="mcp-areas" data-testid="mcp-areas">
        {MCP_CAPABILITY_IDS.map((id) => {
          const level = capabilities[id];
          const risk = level === "write" ? RISK_WRITE_NOTE[id] : null;
          return (
            <div key={id} className="mcp-area" data-testid={`mcp-area-${id}`}>
              <div className="mcp-area-head">
                <span className="mcp-area-label">{AREA_LABEL[id]}</span>
                <Seg
                  aria-label={`${AREA_LABEL[id]} access`}
                  options={areaSegOptions(id)}
                  value={level}
                  onChange={(value) => setArea(id, value)}
                />
              </div>
              {risk && id !== "client_messaging" ? (
                <p className="mcp-risk" role="note">
                  {risk}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      {messagingWrite ? (
        <div className="mcp-callout" data-testid="mcp-messaging-callout">
          <p>
            Client questions and meal names can try to steer the AI. If you allow send, a steered model
            can reach your client through FitBud.
          </p>
          <Checkbox checked={messagingAck} onChange={onMessagingAckChange}>
            <span>I understand client text can steer the AI, and sending still reaches the client.</span>
          </Checkbox>
        </div>
      ) : null}
    </>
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
  const [preset, setPreset] = useState<McpPresetId>("look_only");
  const [capabilities, setCapabilities] = useState<McpCapabilities>({ ...MCP_CAPABILITIES_LOOK_ONLY });
  const [messagingAck, setMessagingAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = liveCount >= MCP_MAX_LIVE_TOKENS;
  const messagingWrite = capabilities.client_messaging === "write";
  const canSave =
    name.trim().length > 0 && !busy && !full && (!messagingWrite || messagingAck);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiClient.createMcpToken({ name: name.trim(), capabilities });
      onCreated(created.token, created.item);
    } catch (err) {
      setError(userFacingMessage(err));
      setBusy(false);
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
          <CapabilityAccessEditor
            capabilities={capabilities}
            preset={preset}
            messagingAck={messagingAck}
            onCapabilitiesChange={setCapabilities}
            onPresetChange={setPreset}
            onMessagingAckChange={setMessagingAck}
          />
        </SettingsRow>
        {error ? (
          <p className="form-error mcp-pad" role="alert">
            {error}
          </p>
        ) : null}
        <footer className="settings-card-f">
          <Button type="submit" disabled={!canSave}>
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

function EditAccessModal({
  token,
  onClose,
  onSaved,
}: {
  token: McpToken;
  onClose: () => void;
  onSaved: (item: McpToken) => void;
}) {
  const initial = useMemo(() => ({ ...token.capabilities }), [token.capabilities]);
  const [capabilities, setCapabilities] = useState<McpCapabilities>(initial);
  const [preset, setPreset] = useState<McpPresetId>(() => presetFromCapabilities(initial));
  const [messagingAck, setMessagingAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRaise, setConfirmRaise] = useState(false);

  const dirty = !capabilitiesEqual(capabilities, initial);
  const needsMessagingAck =
    capabilities.client_messaging === "write" && initial.client_messaging !== "write";
  const canSave = dirty && !busy && (!needsMessagingAck || messagingAck);

  async function save(forceClientConfirm = false) {
    if (!dirty || busy) return;
    if (needsMessagingAck && !messagingAck) return;
    if (!forceClientConfirm && raisedClientFacingWrite(initial, capabilities)) {
      setConfirmRaise(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await apiClient.patchMcpToken(token.id, { capabilities });
      onSaved(updated.item);
    } catch (err) {
      setError(userFacingMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        open
        testId="mcp-edit-access"
        title={`Edit access for ${token.name}`}
        size="lg"
        dirty={dirty}
        busy={busy}
        error={error}
        onClose={onClose}
        onSubmit={() => void save()}
        footer={
          <>
            <ModalCancel />
            <Button type="submit" disabled={!canSave}>
              {busy ? "Saving…" : "Save access"}
            </Button>
          </>
        }
        footerNote="The token secret stays the same."
      >
        <div className="mcp-edit-body">
          <CapabilityAccessEditor
            capabilities={capabilities}
            preset={preset}
            messagingAck={messagingAck}
            onCapabilitiesChange={setCapabilities}
            onPresetChange={setPreset}
            onMessagingAckChange={setMessagingAck}
          />
        </div>
      </Modal>
      {confirmRaise ? (
        <ConfirmDialog
          open
          title="Allow client-facing actions?"
          confirmLabel="Save access"
          busy={busy}
          busyLabel="Saving…"
          error={error}
          onClose={() => setConfirmRaise(false)}
          onConfirm={() => {
            setConfirmRaise(false);
            void save(true);
          }}
        >
          <p>
            These grants let the AI app publish plans, invite or activate clients, or send messages that
            reach your clients. Check every action yourself before you confirm it in the AI app.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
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
  onEdit,
}: {
  tokens: McpToken[];
  day: (iso: string) => string;
  onRevoke: (token: McpToken) => void;
  /** Left out until the trainer has agreed to the current opt-in text. */
  onEdit?: (token: McpToken) => void;
}) {
  return (
    <SettingsCard title="Your connections" testId="mcp-connections">
      <ul className="mcp-list">
        {tokens.map((token) => {
          const expired = new Date(token.expiresAt).getTime() <= Date.now();
          const summary = grantSummaryLabel(token.capabilities, token.scopes);
          return (
            <li key={token.id} data-testid="mcp-connection">
              <div>
                <b>{token.name}</b>
                <span>
                  {summary} · <code>{token.prefix}…</code>
                </span>
                <span>
                  Created {day(token.createdAt)} ·{" "}
                  {token.lastUsedAt ? `Last used ${day(token.lastUsedAt)}` : "Not used yet"} ·{" "}
                  {expired ? `Stopped working ${day(token.expiresAt)}` : `Works until ${day(token.expiresAt)}`}
                </span>
              </div>
              <div className="mcp-list-actions">
                {onEdit ? (
                  <Button
                    variant="secondary"
                    aria-label={`Edit access for ${token.name}`}
                    onClick={() => onEdit(token)}
                  >
                    Edit access
                  </Button>
                ) : null}
                <Button
                  variant="danger-quiet"
                  aria-label={`Revoke ${token.name}`}
                  onClick={() => onRevoke(token)}
                >
                  Revoke
                </Button>
              </div>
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
    <ConfirmDialog
      open
      onClose={onClose}
      title={one ? `Revoke ${one.name}?` : "Turn off AI connections?"}
      confirmLabel={one ? "Revoke" : "Turn off"}
      busyLabel="Working…"
      busy={busy}
      error={error}
      onConfirm={() => void go()}
    >
      <p>
        {one
          ? "This AI app stops reading from FitBud straight away. You can't undo this, but you can create a new token."
          : "Every AI app stops reading from FitBud straight away and its token stops working for good."}{" "}
        It does not delete what the app already received.
      </p>
    </ConfirmDialog>
  );
}