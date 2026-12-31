/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@fitbud/api-client";
import {
  MCP_CAPABILITIES_COACHING_DRAFTS,
  MCP_CAPABILITIES_FULL_COACHING,
  MCP_CAPABILITIES_LOOK_AND_NOTES,
  MCP_CAPABILITIES_LOOK_ONLY,
  MCP_CAPABILITIES_V1_READ,
  MCP_CAPABILITY_IDS,
  MCP_CAPABILITY_MAX_LEVEL,
  mcpCapabilitiesFromV1Scopes,
  normalizeMcpCapabilities,
  type McpConsentResponse,
  type McpToken,
} from "@fitbud/contracts";
import { MCP_CONSENT_COPY, MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import { McpSettingsPage } from "./McpSettingsPage";
import { AREAS, customSummary, describeLevel, grantSummaryLabel } from "./mcpAccess";

const api = vi.hoisted(() => ({
  getMcpConsent: vi.fn(),
  recordMcpConsent: vi.fn(),
  revokeMcpConsent: vi.fn(),
  listMcpTokens: vi.fn(),
  createMcpToken: vi.fn(),
  revokeMcpToken: vi.fn(),
  patchMcpToken: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ apiClient: api }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ me: { timezone: "Asia/Kolkata" } }) }));

const SECRET = "fb_mcp_k3yThatIsShownOnce";
const mcpUrl = "https://api.example.test/mcp";
const none: McpConsentResponse = { consented: false, consentedAt: null, consentTextVersion: null, mcpUrl };
const agreed: McpConsentResponse = {
  consented: true,
  consentedAt: "2026-12-24T05:00:00.000Z",
  consentTextVersion: MCP_CONSENT_TEXT_VERSION,
  mcpUrl,
};

function connection(over: Partial<McpToken> = {}): McpToken {
  const scopes = over.scopes ?? "read";
  return {
    id: "6f8f1f51-43a4-4e36-9a1f-0f6c5f0f8a01",
    name: "Claude on my laptop",
    prefix: "fb_mcp_a1b2",
    scopes,
    capabilities: over.capabilities ?? mcpCapabilitiesFromV1Scopes(scopes),
    createdAt: "2026-12-23T23:30:00.000Z",
    expiresAt: "2027-03-23T23:30:00.000Z",
    lastUsedAt: null,
    revokedAt: null,
    ...over,
  };
}

const failure = (status: number, code: string, message = "internal detail 0x1f") =>
  new ApiClientError({ status, code, message, requestId: "r1" });

function open(consent: McpConsentResponse, items: McpToken[] = []) {
  api.getMcpConsent.mockResolvedValue(consent);
  api.listMcpTokens.mockResolvedValue({ items });
  return render(
    <MemoryRouter>
      <McpSettingsPage />
    </MemoryRouter>,
  );
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

function clickPreset(id: string) {
  fireEvent.click(screen.getByTestId(`mcp-preset-${id}`));
}

function areaSeg(id: string, label: string) {
  return within(screen.getByTestId(`mcp-area-${id}`)).getByRole("radio", { name: label });
}

function askToRevoke(name: string) {
  fireEvent.click(button(`More for ${name}`));
  fireEvent.click(screen.getByRole("menuitem", { name: "Revoke" }));
}

describe("AI connections", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T06:30:00Z") }));
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    vi.useRealTimers();
  });

  it("says so, with no form, while the feature is off", async () => {
    api.getMcpConsent.mockRejectedValue(failure(404, "MCP_UNAVAILABLE"));
    api.listMcpTokens.mockRejectedValue(failure(404, "MCP_UNAVAILABLE"));
    render(
      <MemoryRouter>
        <McpSettingsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("AI connections are not available yet")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("asks for agreement first, unticked, and only then offers a token", async () => {
    api.recordMcpConsent.mockResolvedValue(agreed);
    open(none);
    await screen.findByText(MCP_CONSENT_COPY.title);
    for (const point of MCP_CONSENT_COPY.points) expect(screen.getByText(point)).toBeTruthy();
    const box = screen.getByRole("checkbox", { name: MCP_CONSENT_COPY.checkbox });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(button("Agree and continue").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Create connection" })).toBeNull();

    fireEvent.click(box);
    fireEvent.click(button("Agree and continue"));
    await screen.findByRole("button", { name: "Create connection" });
    expect(api.recordMcpConsent).toHaveBeenCalledWith({ consentTextVersion: MCP_CONSENT_TEXT_VERSION });
    expect(screen.queryByTestId("mcp-opt-in")).toBeNull();
  });

  it("asks for a name before it creates anything", async () => {
    open(agreed);
    fireEvent.click(await screen.findByRole("button", { name: "Create connection" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Give it a name/);
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    expect(api.createMcpToken).not.toHaveBeenCalled();
  });

  it("keeps the form closed when agreeing fails", async () => {
    api.recordMcpConsent.mockRejectedValue(failure(500, "UNKNOWN_ERROR"));
    open(none);
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(button("Agree and continue"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Something went wrong on our side. Try again.",
    );
    expect(screen.queryByRole("button", { name: "Create connection" })).toBeNull();
  });

  it("says the text changed when an earlier agreement is out of date, and still lists connections", async () => {
    open({ ...agreed, consented: false, consentTextVersion: "2026-01-01" }, [connection()]);
    expect(await screen.findByText(/This text has changed since you agreed/)).toBeTruthy();
    expect(screen.getAllByTestId("mcp-connection")).toHaveLength(1);
    // Access can be taken away before agreeing, but not added.
    expect(screen.getByRole("button", { name: /^Revoke / })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Edit access/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Connect an AI app" })).toBeNull();
  });

  it("defaults to Look only and mints capabilities", async () => {
    api.createMcpToken.mockResolvedValue({
      token: SECRET,
      item: connection({ capabilities: MCP_CAPABILITIES_LOOK_ONLY }),
    });
    open(agreed);
    await screen.findByTestId("mcp-preset-look_only");
    expect(screen.getByTestId("mcp-preset-look_only").className).toContain("is-on");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Claude" } });
    fireEvent.click(button("Create connection"));
    await screen.findByTestId("mcp-token");
    expect(api.createMcpToken).toHaveBeenCalledWith({
      name: "Claude",
      capabilities: MCP_CAPABILITIES_LOOK_ONLY,
    });
  });

  it("fills the map from a preset", async () => {
    api.createMcpToken.mockResolvedValue({
      token: SECRET,
      item: connection({ capabilities: MCP_CAPABILITIES_FULL_COACHING }),
    });
    open(agreed);
    await screen.findByTestId("mcp-areas");
    clickPreset("full_coaching");
    expect(areaSeg("client_messaging", "Off").getAttribute("aria-checked")).toBe("true");
    expect(areaSeg("plans", "Write").getAttribute("aria-checked")).toBe("true");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Coach" } });
    fireEvent.click(button("Create connection"));
    await screen.findByTestId("mcp-token");
    expect(api.createMcpToken).toHaveBeenCalledWith({
      name: "Coach",
      capabilities: MCP_CAPABILITIES_FULL_COACHING,
    });
  });

  it("saves a custom capabilities payload", async () => {
    const custom = {
      ...MCP_CAPABILITIES_COACHING_DRAFTS,
      libraries: "write" as const,
      plans: "draft" as const,
    };
    api.createMcpToken.mockResolvedValue({ token: SECRET, item: connection({ capabilities: custom }) });
    open(agreed);
    await screen.findByTestId("mcp-areas");
    clickPreset("coaching_drafts");
    fireEvent.click(areaSeg("libraries", "Write"));
    fireEvent.click(areaSeg("plans", "Draft"));
    clickPreset("custom");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Custom" } });
    fireEvent.click(button("Create connection"));
    await screen.findByTestId("mcp-token");
    expect(api.createMcpToken).toHaveBeenCalledWith({ name: "Custom", capabilities: custom });
  });

  it("blocks create until messaging write is acknowledged, and says so there", async () => {
    api.createMcpToken.mockResolvedValue({ token: SECRET, item: connection() });
    open(agreed);
    await screen.findByTestId("mcp-areas");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Msg" } });
    fireEvent.click(areaSeg("client_messaging", "Write"));
    expect(screen.getByTestId("mcp-messaging-callout")).toBeTruthy();
    fireEvent.click(button("Create connection"));
    const box = screen.getByRole("checkbox", { name: /I understand client text can steer the AI/ });
    expect(within(screen.getByTestId("mcp-messaging-callout")).getByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(box);
    expect(api.createMcpToken).not.toHaveBeenCalled();

    fireEvent.click(box);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(button("Create connection"));
    await screen.findByTestId("mcp-token");
    expect(api.createMcpToken).toHaveBeenCalledWith({
      name: "Msg",
      capabilities: { ...MCP_CAPABILITIES_LOOK_ONLY, client_messaging: "write" },
    });
  });

  it("takes the tick back when another access level is picked", async () => {
    open(agreed);
    await screen.findByTestId("mcp-areas");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Msg" } });
    fireEvent.click(areaSeg("client_messaging", "Write"));
    fireEvent.click(screen.getByRole("checkbox"));
    clickPreset("look_only");
    expect(screen.queryByTestId("mcp-messaging-callout")).toBeNull();
    fireEvent.click(areaSeg("client_messaging", "Write"));
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });

  it("says in words what each area allows, and what reaches a client", async () => {
    open(agreed);
    const plans = await screen.findByTestId("mcp-area-plans");
    expect(plans.textContent).toContain(describeLevel("plans", "read"));
    expect(plans.textContent).not.toContain("Reaches clients");
    fireEvent.click(areaSeg("plans", "Write"));
    expect(plans.textContent).toContain(describeLevel("plans", "write"));
    expect(plans.textContent).toContain("Reaches clients");
    expect(screen.getByTestId("mcp-preset-custom").className).toContain("is-on");
    fireEvent.click(areaSeg("plans", "Read"));
    expect(screen.getByTestId("mcp-preset-look_only").className).toContain("is-on");
  });

  it("has a sentence for every level the API accepts, and offers none above it", () => {
    for (const id of MCP_CAPABILITY_IDS) {
      expect(AREAS[id].levels[0]![0]).toBe("off");
      expect(AREAS[id].levels.at(-1)![0]).toBe(MCP_CAPABILITY_MAX_LEVEL[id]);
      for (const [level, words] of AREAS[id].levels) expect(describeLevel(id, level)).toBe(words);
    }
  });

  it("spells out a hand-picked connection in the list", async () => {
    const caps = { ...MCP_CAPABILITIES_LOOK_ONLY, plans: "draft" as const, libraries: "off" as const };
    open(agreed, [connection({ capabilities: caps })]);
    const row = await screen.findByTestId("mcp-connection");
    expect(row.textContent).toContain("Custom");
    expect(row.textContent).toContain(
      "Draft: plans · Read: clients, check-ins, templates and onboarding",
    );
    expect(customSummary(normalizeMcpCapabilities({}))).toBe("Every area is off");
  });

  it("shows the token once: gone after Done, after leaving, and never in the list", async () => {
    api.createMcpToken.mockResolvedValue({
      token: SECRET,
      item: connection({
        scopes: "read_write",
        capabilities: MCP_CAPABILITIES_LOOK_AND_NOTES,
      }),
    });
    const page = open(agreed);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "  Claude on my laptop " } });
    clickPreset("look_and_notes");
    fireEvent.click(button("Create connection"));

    expect((await screen.findByTestId("mcp-token")).textContent).toBe(SECRET);
    expect(screen.getByTestId("mcp-url").textContent).toBe(mcpUrl);
    expect(api.createMcpToken).toHaveBeenCalledWith({
      name: "Claude on my laptop",
      capabilities: MCP_CAPABILITIES_LOOK_AND_NOTES,
    });
    const row = screen.getByTestId("mcp-connection");
    expect(row.textContent).toContain("Look and notes");
    expect(row.textContent).toContain("fb_mcp_a1b2…");
    expect(row.textContent).not.toContain(SECRET);

    fireEvent.click(button("I have copied it"));
    expect(page.container.innerHTML).not.toContain(SECRET);
    page.unmount();
    open(agreed, [connection()]);
    await screen.findByTestId("mcp-connection");
    expect(document.body.innerHTML).not.toContain(SECRET);
  });

  it("labels legacy read scopes in the list", async () => {
    const caps = MCP_CAPABILITIES_V1_READ;
    open(agreed, [connection({ scopes: "read", capabilities: caps })]);
    const row = await screen.findByTestId("mcp-connection");
    expect(row.textContent).toContain("Read");
    expect(grantSummaryLabel(caps, "read")).toBe("Read");
  });

  it("PATCHes edit access without showing the secret again", async () => {
    const token = connection({ capabilities: MCP_CAPABILITIES_LOOK_ONLY });
    const updated = connection({
      capabilities: MCP_CAPABILITIES_LOOK_AND_NOTES,
      scopes: "read_write",
    });
    api.patchMcpToken.mockResolvedValue({ item: updated });
    open(agreed, [token]);
    fireEvent.click(await screen.findByRole("button", { name: "Edit access for Claude on my laptop" }));
    const dialog = await screen.findByTestId("mcp-edit-access");
    fireEvent.click(within(dialog).getByTestId("mcp-preset-look_and_notes"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save access" }));
    await waitFor(() => expect(api.patchMcpToken).toHaveBeenCalledWith(token.id, {
      capabilities: MCP_CAPABILITIES_LOOK_AND_NOTES,
    }));
    expect(screen.queryByTestId("mcp-secret")).toBeNull();
    expect(screen.getByTestId("mcp-connection").textContent).toContain("Look and notes");
    expect(screen.getByRole("status").textContent).toContain("access is updated");
  });

  it("renames a connection without touching its access", async () => {
    const token = connection();
    api.patchMcpToken.mockResolvedValue({ item: { ...token, name: "Claude at home" } });
    open(agreed, [token]);
    fireEvent.click(await screen.findByRole("button", { name: "Edit access for Claude on my laptop" }));
    const dialog = within(await screen.findByTestId("mcp-edit-access"));
    expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Save access" }).disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText("Name"), { target: { value: " Claude at home " } });
    fireEvent.click(dialog.getByRole("button", { name: "Save access" }));
    await waitFor(() =>
      expect(api.patchMcpToken).toHaveBeenCalledWith(token.id, { name: "Claude at home" }),
    );
    expect((await screen.findByTestId("mcp-connection")).textContent).toContain("Claude at home");
  });

  it("asks once more before a connection gets to act towards clients", async () => {
    const token = connection({ capabilities: MCP_CAPABILITIES_LOOK_ONLY });
    api.patchMcpToken.mockResolvedValue({
      item: { ...token, capabilities: MCP_CAPABILITIES_FULL_COACHING },
    });
    open(agreed, [token]);
    fireEvent.click(await screen.findByRole("button", { name: "Edit access for Claude on my laptop" }));
    const dialog = within(await screen.findByTestId("mcp-edit-access"));
    fireEvent.click(dialog.getByTestId("mcp-preset-full_coaching"));
    fireEvent.click(dialog.getByRole("button", { name: "Save access" }));
    const ask = within(
      await screen.findByRole("dialog", { name: "Allow client-facing actions?" }),
    );
    expect(api.patchMcpToken).not.toHaveBeenCalled();
    fireEvent.click(ask.getByRole("button", { name: "Save access" }));
    await waitFor(() =>
      expect(api.patchMcpToken).toHaveBeenCalledWith(token.id, {
        capabilities: MCP_CAPABILITIES_FULL_COACHING,
      }),
    );
  });

  it("copies the token, and says so when the browser blocks it", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    api.createMcpToken.mockResolvedValue({ token: SECRET, item: connection() });
    open(agreed);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Claude" } });
    fireEvent.click(button("Create connection"));
    fireEvent.click(await screen.findByRole("button", { name: "Copy token" }));
    await waitFor(() => expect(button("Copy token").textContent).toBe("Copied"));
    expect(writeText).toHaveBeenCalledWith(SECRET);
    fireEvent.click(button("Copy server address"));
    expect(await screen.findByText("Couldn't copy. Select the text and copy it yourself.")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("shows a safe message when creating fails, keeps the form, and refreshes the list", async () => {
    api.createMcpToken.mockRejectedValue(failure(500, "UNKNOWN_ERROR"));
    open(agreed);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Claude" } });
    api.listMcpTokens.mockResolvedValue({ items: [connection({ name: "Claude" })] });
    fireEvent.click(button("Create connection"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Something went wrong on our side. Try again.",
    );
    expect(document.body.textContent).not.toMatch(/0x1f|500/);
    await screen.findByTestId("mcp-connection");
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Claude");
  });

  it("lists dates in the trainer's timezone, and an expired token as stopped", async () => {
    open(agreed, [
      connection({ lastUsedAt: "2026-12-25T10:00:00.000Z" }),
      connection({
        id: "6f8f1f51-43a4-4e36-9a1f-0f6c5f0f8a02",
        name: "Old",
        expiresAt: "2026-12-20T10:00:00.000Z",
      }),
    ]);
    const [live, old] = await screen.findAllByTestId("mcp-connection");
    expect(live!.textContent).toContain("Last used Fri 25 Dec · Works until Wed 24 Mar 2027");
    expect(live!.textContent).toContain("Created Thu 24 Dec");
    expect(old!.textContent).toContain("Not used yet · Stopped working Sun 20 Dec");
    // The API refuses to change a stopped connection, so only Revoke is offered.
    expect(within(old!).queryByRole("button", { name: /Edit access/ })).toBeNull();
    expect(within(old!).getByRole("button", { name: "Revoke Old" })).toBeTruthy();
    expect(screen.getByText("1 of 5 in use")).toBeTruthy();
  });

  it("stops at five live connections", async () => {
    open(
      agreed,
      Array.from({ length: 5 }, (_, i) =>
        connection({ id: `6f8f1f51-43a4-4e36-9a1f-0f6c5f0f8a1${i}`, name: `App ${i}` }),
      ),
    );
    expect(await screen.findByText("You have 5 connections. Revoke one to add another.")).toBeTruthy();
    expect(button("Connect an AI app").disabled).toBe(true);
    expect(screen.queryByTestId("mcp-create")).toBeNull();
  });

  it("opens the form beside existing connections, and puts it away on Cancel", async () => {
    open(agreed, [connection()]);
    expect(await screen.findByTestId("mcp-connection")).toBeTruthy();
    expect(screen.queryByTestId("mcp-create")).toBeNull();
    fireEvent.click(button("Connect an AI app"));
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    fireEvent.click(button("Cancel"));
    expect(screen.queryByTestId("mcp-create")).toBeNull();
    expect(button("Connect an AI app")).toBeTruthy();
  });

  it("revokes only after a confirmation", async () => {
    api.revokeMcpToken.mockResolvedValue({ item: connection({ revokedAt: "2026-12-26T06:30:00.000Z" }) });
    open(agreed, [connection()]);
    await screen.findByTestId("mcp-connection");
    askToRevoke("Claude on my laptop");
    let dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.revokeMcpToken).not.toHaveBeenCalled();
    expect(screen.getByTestId("mcp-connection")).toBeTruthy();

    askToRevoke("Claude on my laptop");
    dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(screen.queryByTestId("mcp-connection")).toBeNull());
    expect(api.revokeMcpToken).toHaveBeenCalledWith(connection().id);
    expect(screen.getByRole("status").textContent).toBe("Claude on my laptop is disconnected.");
  });

  it("keeps a token that is not copied yet when another connection is revoked", async () => {
    const older = connection({ id: "6f8f1f51-43a4-4e36-9a1f-0f6c5f0f8a09", name: "Old laptop" });
    api.createMcpToken.mockResolvedValue({ token: SECRET, item: connection() });
    api.revokeMcpToken.mockResolvedValue({ item: older });
    open(agreed, [older]);
    fireEvent.click(await screen.findByRole("button", { name: "Connect an AI app" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Claude" } });
    fireEvent.click(button("Create connection"));
    await screen.findByTestId("mcp-token");
    const revoke = async (name: string) => {
      askToRevoke(name);
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    };
    await revoke("Old laptop");
    expect(screen.getByTestId("mcp-token").textContent).toBe(SECRET);
    await revoke("Claude on my laptop");
    expect(screen.queryByTestId("mcp-token")).toBeNull();
  });

  it("turns everything off and goes back to the agreement", async () => {
    api.revokeMcpConsent.mockResolvedValue(none);
    open(agreed, [connection()]);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Turn off" }));
    await screen.findByTestId("mcp-opt-in");
    expect(screen.queryByTestId("mcp-connection")).toBeNull();
  });

  it("offers a retry when loading fails", async () => {
    api.getMcpConsent.mockRejectedValueOnce(failure(500, "UNKNOWN_ERROR"));
    api.listMcpTokens.mockResolvedValue({ items: [] });
    render(
      <MemoryRouter>
        <McpSettingsPage />
      </MemoryRouter>,
    );
    const retry = await screen.findByRole("button", { name: /try again|retry/i });
    api.getMcpConsent.mockResolvedValue(none);
    fireEvent.click(retry);
    await screen.findByTestId("mcp-opt-in");
  });
});