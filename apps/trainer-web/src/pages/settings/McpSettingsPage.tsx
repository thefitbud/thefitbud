import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Bot,
  Check,
  CircleAlert,
  Copy,
  Eye,
  Info,
  KeyRound,
  PencilLine,
  PlugZap,
  Plus,
  Send,
  ShieldCheck,
  Share2,
  Unplug,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import {
  MCP_CAPABILITIES_LOOK_ONLY,
  MCP_MAX_LIVE_TOKENS,
  MCP_TOKEN_LIFETIME_DAYS,
  MCP_TOKEN_NAME_MAX_LENGTH,
  type McpCapabilities,
  type McpConsentResponse,
  type McpToken,
} from "@fitbud/contracts";
import {
  MCP_CONSENT_COPY,
  MCP_CONSENT_TEXT_VERSION,
  formatCivilDate,
  formatLocalDate,
} from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { OverflowMenu } from "../../components/OverflowMenu";
import { apiClient } from "../../lib/api";
import { ErrorState, LoadingBlock, errorKindFromFailure } from "../../components/StatePanels";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  ModalCancel,
  Pill,
  Seg,
  TextInput,
} from "../../components/ui";
import { McpAccessEditor } from "./McpAccessEditor";
import { SettingsCard, SettingsRow } from "./SettingsLayout";
import {
  anyReachesClients,
  capabilitiesEqual,
  customSummary,
  grantSummaryLabel,
  raisedClientFacingWrite,
} from "./mcpAccess";
import "./McpSettingsPage.css";

/** From here on the list says when a connection stops, so it is not a surprise. */
const EXPIRES_SOON_DAYS = 14;
const DAY_MS = 86_400_000;

const isLive = (token: McpToken) => new Date(token.expiresAt).getTime() > Date.now();

type PageState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error"; error: unknown }
  | { kind: "ready"; consent: McpConsentResponse; tokens: McpToken[] };

type Confirm =
  | { kind: "revoke"; token: McpToken }
  | { kind: "turn-off" };

/**
 * AI-MCP-3 / AI-MCP-V2-3: opt in, mint with per-area grants, edit live connections, revoke.
 */
export function McpSettingsPage() {
  const { me } = useAuth();
  const timezone = me?.timezone ?? "Asia/Kolkata";
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [secret, setSecret] = useState<{ token: string; item: McpToken } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [editing, setEditing] = useState<McpToken | null>(null);
  /** The form, when it was asked for beside connections that already exist. */
  const [adding, setAdding] = useState(false);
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
      <div data-testid="screen-settings-ai">
        <EmptyState
          icon={<PlugZap className="ui-i" strokeWidth={1.75} aria-hidden />}
          title="AI connections are not available yet"
          meta="Connecting Claude or another AI app will show up here."
        />
      </div>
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
  const liveCount = tokens.filter(isLive).length;
  const showForm = consent.consented && !secret && (adding || tokens.length === 0);

  return (
    <div className="mcp-stack" data-testid="screen-settings-ai">
      <p className="mcp-status" role="status">
        {status ? (
          <>
            <Check className="ui-i" strokeWidth={2} aria-hidden />
            {status}
          </>
        ) : null}
      </p>

      {!consent.consented ? (
        <OptInCard
          changed={Boolean(consent.consentedAt)}
          onAgreed={(next) => {
            setStatus(null);
            setState({ kind: "ready", consent: next, tokens });
          }}
        />
      ) : null}

      {secret ? (
        <SecretCard
          secret={secret}
          mcpUrl={consent.mcpUrl}
          onDone={() => {
            setSecret(null);
            setStatus(`${secret.item.name} is ready. Its token is no longer shown.`);
          }}
        />
      ) : null}

      {showForm ? (
        <CreateCard
          focusName={adding}
          onCancel={tokens.length > 0 ? () => setAdding(false) : undefined}
          onCreated={(token, item) => {
            setStatus(null);
            setAdding(false);
            setSecret({ token, item });
            setState({ kind: "ready", consent, tokens: [item, ...tokens] });
          }}
          onFailed={() => {
            // The connection may exist all the same. The form stays, beside the list.
            setAdding(true);
            void load(true);
          }}
        />
      ) : null}

      {tokens.length > 0 ? (
        <ConnectionsCard
          tokens={tokens}
          liveCount={liveCount}
          day={day}
          onAdd={
            consent.consented && !secret && !showForm
              ? () => {
                  setStatus(null);
                  setAdding(true);
                }
              : undefined
          }
          onRevoke={(token) => {
            setStatus(null);
            setConfirm({ kind: "revoke", token });
          }}
          onEdit={
            consent.consented
              ? (token) => {
                  setStatus(null);
                  setEditing(token);
                }
              : undefined
          }
        />
      ) : null}

      {consent.consented || tokens.length > 0 ? (
        <SettingsCard testId="mcp-turn-off">
          <SettingsRow
            label="Turn off AI connections"
            help="Withdraws your agreement and disconnects every AI app at once. You can agree again later."
            inline
          >
            <Button variant="danger-quiet" onClick={() => setConfirm({ kind: "turn-off" })}>
              Turn off
            </Button>
          </SettingsRow>
        </SettingsCard>
      ) : null}

      {editing ? (
        <EditAccessModal
          token={editing}
          onClose={() => setEditing(null)}
          onSaved={(item) => {
            setEditing(null);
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
            if (confirm.kind === "turn-off") setAdding(false);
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

/** Icon, title, a line under it, and what belongs on the right. */
function CardHead({
  icon: Icon,
  title,
  children,
  aside,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="mcp-head">
      <span className="mcp-tile is-lg">
        <Icon className="ui-i" strokeWidth={1.75} aria-hidden />
      </span>
      <div>
        <h2>{title}</h2>
        {children ? <p>{children}</p> : null}
      </div>
      {aside}
    </header>
  );
}

/** The agreed points in their own order, under a caption each. The last group takes the rest. */
const CONSENT_GROUPS: ReadonlyArray<{ title: string; icon: LucideIcon; points: number }> = [
  { title: "What it sees", icon: Eye, points: 3 },
  { title: "Who gets it", icon: Share2, points: 2 },
  { title: "What it can change", icon: PencilLine, points: 3 },
  { title: "You stay in charge", icon: ShieldCheck, points: 2 },
];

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

  let next = 0;
  const groups = CONSENT_GROUPS.map((group, index) => {
    const from = next;
    next += group.points;
    return {
      ...group,
      texts: MCP_CONSENT_COPY.points.slice(from, index === CONSENT_GROUPS.length - 1 ? undefined : next),
    };
  });

  return (
    <SettingsCard
      testId="mcp-opt-in"
      footer={
        <Button disabled={!checked || busy} onClick={() => void agree()}>
          {busy ? "Saving…" : "Agree and continue"}
        </Button>
      }
    >
      <CardHead icon={PlugZap} title={MCP_CONSENT_COPY.title}>
        {MCP_CONSENT_COPY.intro}
      </CardHead>
      {changed ? (
        <p className="mcp-note">
          <Info className="ui-i" strokeWidth={1.75} aria-hidden />
          This text has changed since you agreed. Read it again before you add another AI app.
        </p>
      ) : null}
      <div className="mcp-consent">
        {groups.map(({ title, icon: Icon, texts }) => (
          <section key={title}>
            <h3>
              <Icon className="ui-i" strokeWidth={1.75} aria-hidden />
              {title}
            </h3>
            <ul>
              {texts.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mcp-agree">
        <Checkbox checked={checked} onChange={setChecked}>
          <span>{MCP_CONSENT_COPY.checkbox}</span>
        </Checkbox>
        <p>
          Read more in the <Link to="/privacy">Privacy Policy</Link> and the{" "}
          <Link to="/terms/trainer">Trainer Terms</Link>.
        </p>
        {error ? (
          <p className="mcp-error" role="alert">
            <CircleAlert className="ui-i" strokeWidth={1.75} aria-hidden />
            {error}
          </p>
        ) : null}
      </div>
    </SettingsCard>
  );
}

const NAME_MISSING = "Give it a name, so you can tell your connections apart.";
const ACK_MISSING = "Tick this to let it message clients, or set Client messages to Read.";

/** Name, access and the tick for client messages, with what is missing said at its place. */
function useAccessForm(start: { name: string; capabilities: McpCapabilities }, ackGiven: boolean) {
  const [name, setNameValue] = useState(start.name);
  const [capabilities, setCapabilities] = useState<McpCapabilities>(start.capabilities);
  const [messagingAck, setMessagingAck] = useState(false);
  const [tried, setTried] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const ackRef = useRef<HTMLDivElement>(null);
  const noName = name.trim().length === 0;
  const noAck = capabilities.client_messaging === "write" && !ackGiven && !messagingAck;

  return {
    name,
    capabilities,
    changed: name.trim() !== start.name || !capabilitiesEqual(capabilities, start.capabilities),
    /** Points at the first thing that is missing, or says the form can go. */
    check(): boolean {
      setTried(noName || noAck);
      if (noName) nameRef.current?.focus();
      else if (noAck) ackRef.current?.querySelector("button")?.focus();
      return !noName && !noAck;
    },
    nameField: (
      <Field
        label="Name"
        help="So you can tell your connections apart."
        error={tried && noName ? NAME_MISSING : undefined}
      >
        <TextInput
          inputRef={nameRef}
          value={name}
          onChange={setNameValue}
          maxLength={MCP_TOKEN_NAME_MAX_LENGTH}
          autoComplete="off"
          placeholder="Claude on my laptop"
        />
      </Field>
    ),
    nameRef,
    access: (
      <McpAccessEditor
        capabilities={capabilities}
        onChange={setCapabilities}
        messagingAck={messagingAck}
        onMessagingAckChange={setMessagingAck}
        ackError={tried && noAck ? ACK_MISSING : null}
        ackRef={ackRef}
      />
    ),
  };
}

function CreateCard({
  focusName,
  onCancel,
  onCreated,
  onFailed,
}: {
  focusName: boolean;
  /** Left out while this is the only thing on the page. */
  onCancel?: () => void;
  onCreated: (token: string, item: McpToken) => void;
  onFailed: () => void;
}) {
  const form = useAccessForm({ name: "", capabilities: MCP_CAPABILITIES_LOOK_ONLY }, false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const opened = useRef(focusName);
  const { nameRef } = form;
  useEffect(() => {
    if (opened.current) nameRef.current?.focus();
  }, [nameRef]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || !form.check()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiClient.createMcpToken({
        name: form.name.trim(),
        capabilities: form.capabilities,
      });
      onCreated(created.token, created.item);
    } catch (err) {
      setError(userFacingMessage(err));
      setBusy(false);
      onFailed();
    }
  }

  return (
    <SettingsCard testId="mcp-create">
      <form noValidate onSubmit={(event) => void create(event)}>
        <CardHead
          icon={PlugZap}
          title="Connect an AI app"
          aside={<span className="mcp-step">Step 1 of 2</span>}
        >
          Ask Claude, or another AI app you already use, about your clients. You choose what it can
          reach.
        </CardHead>
        <div className="mcp-form">
          {form.nameField}
          {form.access}
        </div>
        {error ? (
          <p className="mcp-error is-pad" role="alert">
            <CircleAlert className="ui-i" strokeWidth={1.75} aria-hidden />
            {error}
          </p>
        ) : null}
        <footer className="settings-card-f">
          <span className="settings-note">
            Next you get a token to paste into your AI app. It works for {MCP_TOKEN_LIFETIME_DAYS} days.
          </span>
          <span className="sp" />
          {onCancel ? (
            <Button variant="secondary" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Creating…" : "Create connection"}
          </Button>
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
  const before = token.capabilities;
  const form = useAccessForm(
    { name: token.name, capabilities: before },
    before.client_messaging === "write",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRaise, setConfirmRaise] = useState(false);

  async function save(confirmed = false) {
    if (busy || !form.changed || !form.check()) return;
    if (!confirmed && raisedClientFacingWrite(before, form.capabilities)) {
      setConfirmRaise(true);
      return;
    }
    const name = form.name.trim();
    setBusy(true);
    setError(null);
    try {
      const updated = await apiClient.patchMcpToken(token.id, {
        ...(name === token.name ? {} : { name }),
        ...(capabilitiesEqual(form.capabilities, before) ? {} : { capabilities: form.capabilities }),
      });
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
        dirty={form.changed}
        busy={busy}
        error={error}
        onClose={onClose}
        onSubmit={() => void save()}
        footer={
          <>
            <ModalCancel />
            <Button type="submit" disabled={!form.changed || busy}>
              {busy ? "Saving…" : "Save access"}
            </Button>
          </>
        }
        footerNote="It keeps the same token."
      >
        <div className="mcp-form">
          {form.nameField}
          {form.access}
        </div>
      </Modal>
      {confirmRaise ? (
        <ConfirmDialog
          open
          title="Allow client-facing actions?"
          confirmLabel="Save access"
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

type SetupApp = "claude" | "other";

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
  const [app, setApp] = useState<SetupApp>("claude");
  /** One loud button at a time: Copy, and once that is done, the way on. */
  const [copied, setCopied] = useState(false);
  useEffect(() => heading.current?.focus(), []);

  const address = <CopyLine label="Server address" value={mcpUrl} testId="mcp-url" />;
  const token = <CopyLine label="Token" value={secret.token} testId="mcp-token" loud={!copied} onCopied={() => setCopied(true)} />;

  return (
    <SettingsCard
      testId="mcp-secret"
      footer={
        <>
          <span className="settings-note">You can change what it can do at any time.</span>
          <span className="sp" />
          <Button variant={copied ? "primary" : "secondary"} onClick={onDone}>
            I have copied it
          </Button>
        </>
      }
    >
      <CardHead
        icon={KeyRound}
        title={`Connect ${secret.item.name}`}
        aside={<span className="mcp-step">Step 2 of 2</span>}
      >
        Copy two things into your AI app.
      </CardHead>
      <p ref={heading} tabIndex={-1} className="mcp-note is-warn">
        <CircleAlert className="ui-i" strokeWidth={1.75} aria-hidden />
        <span>
          <b>Copy the token now. FitBud shows it only this once.</b> Anyone who has it can use this
          connection, so treat it like a password.
        </span>
      </p>
      <div className="mcp-setup">
        <Seg
          aria-label="Which app you are connecting"
          options={[
            { value: "claude", label: "Claude" },
            { value: "other", label: "Another AI app" },
          ]}
          value={app}
          onChange={setApp}
        />
        {app === "claude" ? (
          <ol className="mcp-steps">
            <li>
              <p>Open Settings, then Connectors, and choose Add custom connector.</p>
            </li>
            <li>
              <p>Paste the server address and continue.</p>
              {address}
            </li>
            <li>
              <p>
                Choose API key as the sign-in method and paste the token. Send it as Authorization:
                Bearer.
              </p>
              {token}
            </li>
            <li>
              <p>In a chat, turn the connector on from the + menu.</p>
            </li>
          </ol>
        ) : (
          <ol className="mcp-steps">
            <li>
              <p>Check that the app supports remote MCP servers with a token.</p>
            </li>
            <li>
              <p>Give it the server address.</p>
              {address}
            </li>
            <li>
              <p>
                Give it the token, sent as this header: <code>Authorization: Bearer &lt;token&gt;</code>
              </p>
              {token}
            </li>
          </ol>
        )}
      </div>
    </SettingsCard>
  );
}

function CopyLine({
  label,
  value,
  testId,
  loud = false,
  onCopied,
}: {
  label: string;
  value: string;
  testId: string;
  loud?: boolean;
  onCopied?: () => void;
}) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("copied");
      onCopied?.();
    } catch {
      setResult("failed");
    }
  }

  const copied = result === "copied";
  return (
    <div className="mcp-copy">
      <code data-testid={testId}>{value}</code>
      <Button
        variant={loud ? "primary" : "secondary"}
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() => void copy()}
      >
        {copied ? (
          <Check className="ui-i" strokeWidth={2} aria-hidden />
        ) : (
          <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
        )}
        {copied ? "Copied" : "Copy"}
      </Button>
      <span className="mcp-copy-note" role="status">
        {result === "failed" ? "Couldn't copy. Select the text and copy it yourself." : null}
      </span>
    </div>
  );
}

function ConnectionsCard({
  tokens,
  liveCount,
  day,
  onAdd,
  onRevoke,
  onEdit,
}: {
  tokens: McpToken[];
  liveCount: number;
  day: (iso: string) => string;
  /** Left out while the form or a new token is already on the page. */
  onAdd?: () => void;
  onRevoke: (token: McpToken) => void;
  /** Left out until the trainer has agreed to the current opt-in text. */
  onEdit?: (token: McpToken) => void;
}) {
  const full = liveCount >= MCP_MAX_LIVE_TOKENS;
  return (
    <SettingsCard testId="mcp-connections">
      <CardHead
        icon={PlugZap}
        title="Your connections"
        aside={
          onAdd ? (
            <Button disabled={full} onClick={onAdd}>
              <Plus className="ui-i" strokeWidth={2} aria-hidden />
              Connect an AI app
            </Button>
          ) : undefined
        }
      >
        {full
          ? `You have ${MCP_MAX_LIVE_TOKENS} connections. Revoke one to add another.`
          : `${liveCount} of ${MCP_MAX_LIVE_TOKENS} in use`}
      </CardHead>
      <ul className="mcp-list">
        {tokens.map((token) => (
          <ConnectionRow
            key={token.id}
            token={token}
            day={day}
            onRevoke={() => onRevoke(token)}
            // The API refuses changes to a connection that has stopped.
            onEdit={onEdit && isLive(token) ? () => onEdit(token) : undefined}
          />
        ))}
      </ul>
    </SettingsCard>
  );
}

function ConnectionRow({
  token,
  day,
  onRevoke,
  onEdit,
}: {
  token: McpToken;
  day: (iso: string) => string;
  onRevoke: () => void;
  onEdit?: () => void;
}) {
  const live = isLive(token);
  const soon = live && new Date(token.expiresAt).getTime() - Date.now() < EXPIRES_SOON_DAYS * DAY_MS;
  const access = grantSummaryLabel(token.capabilities, token.scopes);
  return (
    <li className={live ? undefined : "is-off"} data-testid="mcp-connection">
      <span className="mcp-tile">
        <Bot className="ui-i" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="mcp-conn">
        <div className="mcp-conn-h">
          <b>{token.name}</b>
          <Pill tone={live ? "info" : "neutral"}>{access}</Pill>
          {live && anyReachesClients(token.capabilities) ? (
            <Pill tone="warn" icon={<Send className="ui-i" aria-hidden />}>
              Reaches clients
            </Pill>
          ) : null}
        </div>
        {access === "Custom" ? <p>{customSummary(token.capabilities)}</p> : null}
        <p>
          {token.lastUsedAt ? `Last used ${day(token.lastUsedAt)}` : "Not used yet"} ·{" "}
          <span className={soon ? "mcp-soon" : undefined}>
            {live ? `Works until ${day(token.expiresAt)}` : `Stopped working ${day(token.expiresAt)}`}
          </span>
        </p>
        <p className="mcp-conn-id">
          Created {day(token.createdAt)} · Token <code>{token.prefix}…</code>
        </p>
      </div>
      <div className="mcp-conn-a">
        {onEdit ? (
          <>
            <Button variant="quiet" aria-label={`Edit access for ${token.name}`} onClick={onEdit}>
              Edit access
            </Button>
            <OverflowMenu
              label={`More for ${token.name}`}
              items={[
                {
                  id: "revoke",
                  label: "Revoke",
                  icon: <Unplug className="ui-i" strokeWidth={1.75} aria-hidden />,
                  destructive: true,
                  onSelect: onRevoke,
                },
              ]}
            />
          </>
        ) : (
          <Button variant="danger-quiet" aria-label={`Revoke ${token.name}`} onClick={onRevoke}>
            Revoke
          </Button>
        )}
      </div>
    </li>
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