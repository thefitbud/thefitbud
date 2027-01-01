/** AI connections in the coach's app, opened from the shell: behaviour and copy, not layout. */
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import {
  MCP_PRESET_CAPABILITIES,
  createMcpTokenResponseSchema,
  mcpConsentResponseSchema,
  mcpTokenListResponseSchema,
  mcpTokenSchema,
  type McpToken,
} from "@fitbud/contracts";
import { MCP_CONSENT_COPY, MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import { fireEvent, mockAuth, render, screen, waitFor } from "../../test/render";
import { pinFixtureClock } from "../../test/pinFixtureClock";

pinFixtureClock();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SECRET = "fb_mcp_test-only-not-a-real-token-0123456789abcdef";
const day = 24 * 60 * 60 * 1000;

const consent = (over: Record<string, unknown> = {}) =>
  mcpConsentResponseSchema.parse({
    consented: true,
    consentedAt: "2026-12-28T06:00:00.000Z",
    consentTextVersion: MCP_CONSENT_TEXT_VERSION,
    mcpUrl: "https://api.example.test/mcp",
    ...over,
  });
const notYet = { consented: false, consentedAt: null, consentTextVersion: null };

const connection = (over: Partial<McpToken> = {}) =>
  mcpTokenSchema.parse({
    id: uuid(1),
    name: "Laptop",
    prefix: "fb_mcp_abcdefgh",
    scopes: "read",
    capabilities: MCP_PRESET_CAPABILITIES.look_only,
    createdAt: "2026-12-28T06:00:00.000Z",
    expiresAt: new Date(Date.now() + 60 * day).toISOString(),
    lastUsedAt: null,
    revokedAt: null,
    ...over,
  });
const listOf = (...items: McpToken[]) => mcpTokenListResponseSchema.parse({ items });

const api = {
  getMcpConsent: vi.fn(),
  listMcpTokens: vi.fn(),
  recordMcpConsent: vi.fn(),
  revokeMcpConsent: vi.fn(),
  createMcpToken: vi.fn(),
  patchMcpToken: vi.fn(),
  revokeMcpToken: vi.fn(),
};
const auth = mockAuth({ api, relationships: [], me: { timezone: "Asia/Kolkata" } });
const reportError = vi.fn();
const clipboard = vi.fn();
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../lib/reportError", () => ({ reportError }));
vi.mock("expo-clipboard", () => ({ setStringAsync: clipboard }));
vi.mock("../AttentionTab", () => ({ AttentionTab: () => <div /> }));
vi.mock("../ClientsTab", () => ({ ClientsTab: () => <div /> }));
vi.mock("../ClientStatusScreen", () => ({ ClientStatusScreen: () => <div /> }));
vi.mock("../MoreScreen", () => ({
  TrainerMoreScreen: (p: { onOpenAiConnections: () => void }) => (
    <button onClick={p.onOpenAiConnections}>open-ai</button>
  ),
}));
vi.mock("../../components/Screen", () => ({
  Screen: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => (
    <div>
      {children}
      {footer}
    </div>
  ),
}));

const { TrainerShell } = await import("../TrainerShell");

const refused = (status: number, code: string, message = code) =>
  new ApiClientError({ status, code, message, requestId: "r" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/**
 * Presses a button again after a failure. react-native-web takes a press only a
 * beat after it draws the button as enabled, so one press can come too early.
 */
const pressAgain = (name: string | RegExp, call: Mock, times: number) =>
  waitFor(() => {
    press(name);
    expect(call).toHaveBeenCalledTimes(times);
  });

function open() {
  render(<TrainerShell />);
  fireEvent.click(screen.getByTestId("tab-more"));
  fireEvent.click(screen.getByText("open-ai"));
}

beforeEach(() => {
  vi.clearAllMocks();
  clipboard.mockResolvedValue(true);
  api.getMcpConsent.mockResolvedValue(consent());
  api.listMcpTokens.mockResolvedValue(listOf());
});

describe("agreeing", () => {
  it("shows the whole text and sends the version it showed, only once ticked", async () => {
    api.getMcpConsent.mockResolvedValue(consent(notYet));
    api.recordMcpConsent.mockResolvedValue(consent());
    open();
    await screen.findByTestId("ai-opt-in");
    for (const point of MCP_CONSENT_COPY.points) expect(screen.getByText(point)).toBeTruthy();
    expect(screen.queryByTestId("ai-connect")).toBeNull();
    press("Agree and continue");
    expect(api.recordMcpConsent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("ai-agree"));
    press("Agree and continue");
    expect(await screen.findByText("No AI app connected")).toBeTruthy();
    expect(api.recordMcpConsent).toHaveBeenCalledWith({
      consentTextVersion: MCP_CONSENT_TEXT_VERSION,
    });
  });

  it("asks again when the text changed, and until then a connection can only be revoked", async () => {
    api.getMcpConsent.mockResolvedValue(consent({ consented: false }));
    api.listMcpTokens.mockResolvedValue(listOf(connection()));
    open();
    expect(await screen.findByText(/This text has changed since you agreed/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("ai-connection"));
    expect(await screen.findByTestId("ai-revoke")).toBeTruthy();
    expect(screen.queryByTestId("ai-preset-look_only")).toBeNull();
  });

  it("tells a coach on an old app version to update, not to reload a page", async () => {
    api.getMcpConsent.mockResolvedValue(consent(notYet));
    api.recordMcpConsent.mockRejectedValue(refused(409, "MCP_CONSENT_OUTDATED", "Reload the page."));
    open();
    fireEvent.click(await screen.findByTestId("ai-agree"));
    press("Agree and continue");
    expect(await screen.findByText(/Update FitBud, or agree on trainer web/)).toBeTruthy();
  });
});

describe("reading the list", () => {
  it("says so when AI connections are switched off", async () => {
    api.getMcpConsent.mockRejectedValue(refused(404, "MCP_UNAVAILABLE"));
    open();
    expect(await screen.findByText("AI connections are not available yet.")).toBeTruthy();
    expect(screen.queryByTestId("ai-connect")).toBeNull();
  });

  it("offers Try again after a failure", async () => {
    api.listMcpTokens.mockRejectedValueOnce(refused(500, "INTERNAL"));
    open();
    expect(await screen.findByText("Couldn’t load AI connections")).toBeTruthy();
    press("Try again");
    expect(await screen.findByText("No AI app connected")).toBeTruthy();
  });

  it("shows each connection's access and use, without the revoked ones", async () => {
    api.listMcpTokens.mockResolvedValue(
      listOf(
        connection({ lastUsedAt: "2026-12-28T10:00:00.000Z" }),
        connection({ id: uuid(2), name: "Old phone", expiresAt: "2026-12-01T06:00:00.000Z" }),
        connection({ id: uuid(3), name: "Gone", revokedAt: "2026-12-20T06:00:00.000Z" }),
      ),
    );
    open();
    expect(await screen.findByText("Look only · Last used Mon 28 Dec")).toBeTruthy();
    expect(screen.getByText("Look only · Stopped working Tue 1 Dec")).toBeTruthy();
    expect(screen.queryByText("Gone")).toBeNull();
  });
});

describe("connecting an app", () => {
  async function openSetup() {
    open();
    fireEvent.click(await screen.findByTestId("ai-connect"));
    fireEvent.change(await screen.findByTestId("ai-name"), { target: { value: " Laptop " } });
  }
  const pickLevel = async (area: string, level: string) => {
    fireEvent.click(screen.getByTestId(`ai-area-${area}`));
    fireEvent.click(await screen.findByTestId(`ai-level-${level}`));
  };

  it("creates it with the chosen access, shows the token once and never reports it", async () => {
    api.createMcpToken.mockResolvedValue(
      createMcpTokenResponseSchema.parse({ token: SECRET, item: connection() }),
    );
    await openSetup();
    fireEvent.click(screen.getByTestId("ai-preset-coaching_drafts"));
    await pickLevel("plans", "read");
    expect(screen.getByTestId("ai-preset-custom").getAttribute("aria-checked")).toBe("true");
    press("Create token");

    expect((await screen.findByTestId("ai-token")).textContent).toBe(SECRET);
    expect(screen.getByTestId("ai-url").textContent).toBe("https://api.example.test/mcp");
    expect(api.createMcpToken).toHaveBeenCalledWith({
      name: "Laptop",
      capabilities: { ...MCP_PRESET_CAPABILITIES.coaching_drafts, plans: "read" },
    });
    press("Copy token");
    expect(await screen.findByRole("button", { name: "Token copied" })).toBeTruthy();
    expect(clipboard).toHaveBeenCalledWith(SECRET);

    api.listMcpTokens.mockResolvedValue(listOf(connection()));
    press("I have copied it");
    expect(await screen.findByText("Laptop is ready. Its token is no longer shown.")).toBeTruthy();
    expect(await screen.findByTestId("ai-connection")).toBeTruthy();
    expect(document.body.textContent).not.toContain(SECRET);
    expect(JSON.stringify(reportError.mock.calls)).not.toContain(SECRET);
  });

  it("asks before leaving with a token that was not copied", async () => {
    api.createMcpToken.mockResolvedValue(
      createMcpTokenResponseSchema.parse({ token: SECRET, item: connection() }),
    );
    await openSetup();
    press("Create token");
    await screen.findByTestId("ai-token");
    press(/^Back/);
    expect(await screen.findByText("Leave without copying the token?")).toBeTruthy();
    press("Stay here");
    expect(screen.getByTestId("ai-token")).toBeTruthy();
  });

  it("lets it send to clients only after the warning is ticked", async () => {
    api.createMcpToken.mockRejectedValue(refused(409, "MCP_TOKEN_LIMIT", "You can have 5 connections at a time. Disconnect one first."));
    await openSetup();
    await pickLevel("client_messaging", "write");
    press("Create token");
    expect(api.createMcpToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("ai-messaging-ack"));
    press("Create token");
    expect(await screen.findByText(/You can have 5 connections at a time/)).toBeTruthy();
  });

  it("stops at five working connections; one that expired does not count", async () => {
    const five = [1, 2, 3, 4, 5].map((n) => connection({ id: uuid(n), name: `App ${n}` }));
    api.listMcpTokens.mockResolvedValue(
      listOf(...five, connection({ id: uuid(6), expiresAt: "2026-12-01T06:00:00.000Z" })),
    );
    open();
    fireEvent.click(await screen.findByTestId("ai-connect"));
    expect(
      await screen.findByText("You have 5 connections. Revoke one to add another."),
    ).toBeTruthy();
  });
});

describe("a connection", () => {
  async function openIt(token = connection()) {
    api.listMcpTokens.mockResolvedValue(listOf(token));
    open();
    fireEvent.click(await screen.findByTestId("ai-connection"));
    await screen.findByTestId("ai-revoke");
  }

  it("asks before giving it a way to reach clients, then saves the same token", async () => {
    api.patchMcpToken.mockResolvedValue({ item: connection() });
    await openIt();
    expect(screen.queryByTestId("ai-save")).toBeNull();
    fireEvent.click(screen.getByTestId("ai-preset-full_coaching"));
    fireEvent.click(screen.getByTestId("ai-save"));
    expect(await screen.findByText("Allow client-facing actions?")).toBeTruthy();
    expect(api.patchMcpToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Save access" }).at(-1)!);
    expect(await screen.findByText("Laptop’s access is updated.")).toBeTruthy();
    expect(api.patchMcpToken).toHaveBeenCalledWith(uuid(1), {
      capabilities: MCP_PRESET_CAPABILITIES.full_coaching,
    });
  });

  it("lowers access without asking", async () => {
    api.patchMcpToken.mockResolvedValue({ item: connection() });
    await openIt(connection({ capabilities: MCP_PRESET_CAPABILITIES.full_coaching }));
    fireEvent.click(screen.getByTestId("ai-preset-look_only"));
    fireEvent.click(screen.getByTestId("ai-save"));
    await waitFor(() => expect(api.patchMcpToken).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Allow client-facing actions?")).toBeNull();
  });

  it("revokes after the question, and keeps the question open when that fails", async () => {
    api.revokeMcpToken.mockRejectedValueOnce(new TypeError("Network request failed"));
    await openIt();
    fireEvent.click(screen.getByTestId("ai-revoke"));
    expect(await screen.findByText("Revoke Laptop?")).toBeTruthy();
    press("Revoke");
    expect(await screen.findByText(/offline/)).toBeTruthy();
    api.revokeMcpToken.mockResolvedValue({ item: connection() });
    api.listMcpTokens.mockResolvedValue(listOf());
    await pressAgain("Revoke", api.revokeMcpToken, 2);
    expect(await screen.findByText("Laptop is disconnected.")).toBeTruthy();
    expect(await screen.findByText("No AI app connected")).toBeTruthy();
  });

  it("can only be revoked once it has expired", async () => {
    await openIt(connection({ expiresAt: "2026-12-01T06:00:00.000Z" }));
    expect(screen.getByText("This connection is no longer active. Create a new one instead.")).toBeTruthy();
    expect(screen.queryByTestId("ai-preset-look_only")).toBeNull();
  });
});

it("turns everything off after the question", async () => {
  api.listMcpTokens.mockResolvedValue(listOf(connection()));
  api.revokeMcpConsent.mockResolvedValue(consent(notYet));
  open();
  fireEvent.click(await screen.findByTestId("ai-turn-off"));
  await screen.findByText("Turn off AI connections?");
  press("Turn off");
  expect(await screen.findByText("AI connections are off. Every AI app is disconnected.")).toBeTruthy();
  expect(screen.queryByTestId("ai-connection")).toBeNull();
  expect(screen.getByTestId("ai-opt-in")).toBeTruthy();
});
