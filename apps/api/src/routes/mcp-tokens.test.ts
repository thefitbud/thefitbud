import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import {
  MCP_CAPABILITIES_LOOK_AND_NOTES,
  MCP_CAPABILITIES_LOOK_ONLY,
  MCP_CAPABILITIES_V1_READ,
  type McpConsentResponse,
  type McpToken,
} from "@fitbud/contracts";
import { createTestIdToken } from "../auth/firebase.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import * as schema from "../db/schema.js";
import { isMcpTokenFormat, mintMcpToken } from "../domain/mcp-tokens.js";
import { sha256Hex } from "../lib/crypto.js";
import { serializeSafeLog } from "../lib/log.js";
import { createMemoryDb, type MemoryDbHandle } from "../test-support/memory-db.js";
import { api, mcpTestEnv, mintToken, optIn, trainerCookie } from "../test-support/mcp.js";

describe("AI connection tokens (AI-MCP-2)", () => {
  let handle: MemoryDbHandle;
  let db: Db;
  const env = mcpTestEnv();

  beforeEach(async () => {
    handle = await createMemoryDb();
    db = handle.db;
    setTestDbOverride(db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    handle.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Every text value in every table, to prove something is stored nowhere. */
  function databaseText(): string {
    const { sqlite } = handle;
    const tables = (sqlite.exec("SELECT name FROM sqlite_master WHERE type = 'table'")[0]?.values ?? [])
      .map((row) => String(row[0]))
      .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("food_search_fts"));
    return JSON.stringify(tables.map((table) => sqlite.exec(`SELECT * FROM "${table}"`)[0]?.values ?? []));
  }

  it("opts in, creates a token shown once, lists it without the secret, and disconnects it", async () => {
    const { headers, userId } = await trainerCookie(env, "rahul@example.com");
    const before = await api<McpConsentResponse>(env, "GET", "/mcp-tokens/consent", { headers });
    expect(before.data).toEqual({
      consented: false,
      consentedAt: null,
      consentTextVersion: null,
      mcpUrl: "http://localhost:8787/mcp",
    });

    await optIn(env, headers);
    const created = await api<{ token: string; item: McpToken }>(env, "POST", "/mcp-tokens", {
      headers,
      body: { name: "  Claude on my laptop ", scopes: "read" },
    });
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const { token, item } = created.data;
    expect(isMcpTokenFormat(token)).toBe(true);
    expect(item).toMatchObject({
      name: "Claude on my laptop",
      scopes: "read",
      capabilities: MCP_CAPABILITIES_V1_READ,
      prefix: token.slice(0, "fb_mcp_".length + 8),
      lastUsedAt: null,
      revokedAt: null,
    });
    const days = (Date.parse(item.expiresAt) - Date.parse(item.createdAt)) / 86_400_000;
    expect(Math.round(days)).toBe(90);

    // Only the hash is stored, and nothing but the create response has the token.
    const [row] = await db.select().from(schema.trainerMcpTokens);
    expect(row).toMatchObject({ trainerUserId: userId, tokenHash: await sha256Hex(token) });
    expect(databaseText()).not.toContain(token);
    const list = await api<{ items: McpToken[] }>(env, "GET", "/mcp-tokens", { headers });
    expect(list.data.items).toEqual([item]);
    expect(list.text).not.toContain(token);
    expect(list.text).not.toContain(row!.tokenHash);

    const revoked = await api<{ item: McpToken }>(env, "DELETE", `/mcp-tokens/${item.id}`, { headers });
    expect(revoked.status).toBe(200);
    expect(revoked.data.item.revokedAt).not.toBeNull();
    const again = await api<{ item: McpToken }>(env, "DELETE", `/mcp-tokens/${item.id}`, { headers });
    expect(again.data.item.revokedAt).toBe(revoked.data.item.revokedAt);
  });

  it("refuses a token without the opt-in, and any text version but the current one", async () => {
    const { headers } = await trainerCookie(env, "rahul@example.com");
    const body = { name: "Claude", scopes: "read" };
    const early = await api(env, "POST", "/mcp-tokens", { headers, body });
    expect(early.status).toBe(409);
    expect(early.error).toMatchObject({ code: "MCP_CONSENT_REQUIRED" });

    const old = await api(env, "POST", "/mcp-tokens/consent", {
      headers,
      body: { consentTextVersion: "2020-01-01" },
    });
    expect(old.status).toBe(409);
    expect(old.error?.code).toBe("MCP_CONSENT_OUTDATED");
    expect(await db.select().from(schema.trainerMcpConsents)).toEqual([]);

    // A trainer who accepted an earlier text agrees again before the next token.
    await optIn(env, headers);
    await db.update(schema.trainerMcpConsents).set({ consentTextVersion: "2020-01-01" });
    const consent = await api<McpConsentResponse>(env, "GET", "/mcp-tokens/consent", { headers });
    expect(consent.data).toMatchObject({ consented: false, consentTextVersion: "2020-01-01" });
    expect((await api(env, "POST", "/mcp-tokens", { headers, body })).error?.code).toBe("MCP_CONSENT_REQUIRED");
  });

  it("keeps the first opt-in time when the same text is accepted again", async () => {
    const { headers } = await trainerCookie(env, "rahul@example.com");
    await optIn(env, headers);
    await db.update(schema.trainerMcpConsents).set({ consentedAt: "2026-12-01T05:00:00.000Z" });
    await optIn(env, headers);
    const [row] = await db.select().from(schema.trainerMcpConsents);
    expect(row).toMatchObject({
      consentedAt: "2026-12-01T05:00:00.000Z",
      consentTextVersion: MCP_CONSENT_TEXT_VERSION,
      revokedAt: null,
    });
  });

  it("withdrawing the opt-in disconnects every app of that trainer and nobody else's", async () => {
    const rahul = await trainerCookie(env, "rahul@example.com");
    const meera = await trainerCookie(env, "meera@example.com");
    for (const { headers } of [rahul, meera]) {
      await optIn(env, headers);
      await mintToken(env, headers);
      await mintToken(env, headers, "read_write", "Work laptop");
    }
    const withdrawn = await api<McpConsentResponse>(env, "DELETE", "/mcp-tokens/consent", {
      headers: rahul.headers,
    });
    expect(withdrawn.data).toMatchObject({ consented: false, consentedAt: null });
    const live = async (userId: string) =>
      (await db.select().from(schema.trainerMcpTokens).where(eq(schema.trainerMcpTokens.trainerUserId, userId)))
        .filter((row) => row.revokedAt === null).length;
    expect(await live(rahul.userId)).toBe(0);
    expect(await live(meera.userId)).toBe(2);
    // Opting in again does not bring the old connections back.
    await optIn(env, rahul.headers);
    expect(await live(rahul.userId)).toBe(0);
  });

  it("caps live tokens at five, also when requests arrive together; expired and revoked ones free a place", async () => {
    const { headers, userId } = await trainerCookie(env, "rahul@example.com");
    await optIn(env, headers);
    const now = new Date().toISOString();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        mintMcpToken(db, {
          trainerUserId: userId,
          name: `App ${i}`,
          capabilities: MCP_CAPABILITIES_LOOK_ONLY,
          now,
        }),
      ),
    );
    expect(results.filter((result) => result.kind === "created")).toHaveLength(5);
    const sixth = await api(env, "POST", "/mcp-tokens", { headers, body: { name: "Sixth", scopes: "read" } });
    expect(sixth.status).toBe(409);
    expect(sixth.error).toMatchObject({
      code: "MCP_TOKEN_LIMIT",
      message: "You can have 5 connections at a time. Disconnect one first.",
    });

    const [first, second] = await db.select().from(schema.trainerMcpTokens);
    await db
      .update(schema.trainerMcpTokens)
      .set({ expiresAt: "2026-01-01T00:00:00.000Z" })
      .where(eq(schema.trainerMcpTokens.id, first!.id));
    await mintToken(env, headers, "read", "After an expiry");
    await api(env, "DELETE", `/mcp-tokens/${second!.id}`, { headers });
    await mintToken(env, headers, "read", "After a disconnect");
  });

  it("never lets one trainer see or disconnect another's token, and does not say it exists", async () => {
    const rahul = await trainerCookie(env, "rahul@example.com");
    const meera = await trainerCookie(env, "meera@example.com");
    await optIn(env, rahul.headers);
    const { item } = await mintToken(env, rahul.headers);

    expect((await api<{ items: McpToken[] }>(env, "GET", "/mcp-tokens", { headers: meera.headers })).data.items).toEqual([]);
    const theirs = await api(env, "DELETE", `/mcp-tokens/${item.id}`, { headers: meera.headers });
    const missing = await api(env, "DELETE", `/mcp-tokens/${crypto.randomUUID()}`, { headers: meera.headers });
    expect(theirs.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(theirs.error?.message).toBe(missing.error?.message);
    const [row] = await db.select().from(schema.trainerMcpTokens);
    expect(row!.revokedAt).toBeNull();
  });

  it("is for signed-in trainers only", async () => {
    expect((await api(env, "GET", "/mcp-tokens")).status).toBe(401);

    const { headers } = await trainerCookie(env, "rahul@example.com");
    const invitation = await api<{ token: string }>(env, "POST", "/invitations", {
      headers: { ...headers, "Idempotency-Key": "invite-priya" },
      body: { recipientEmail: "priya@example.com", recipientDisplayName: "Priya Sharma" },
    });
    const trainee = { Authorization: `Bearer ${createTestIdToken("fb-priya", "priya@example.com")}` };
    const accepted = await api(env, "POST", "/invitations/accept", {
      headers: trainee,
      body: { token: invitation.data.token },
    });
    expect(accepted.status).toBe(200);
    for (const [method, path] of [
      ["GET", "/mcp-tokens"],
      ["POST", "/mcp-tokens"],
      ["POST", "/mcp-tokens/consent"],
    ] as const) {
      const result = await api(env, method, path, {
        headers: trainee,
        ...(method === "POST" ? { body: { name: "x", scopes: "read" } } : {}),
      });
      expect(result.status, `${method} ${path}`).toBe(403);
    }
  });

  it("is a 404 while the flag is off, and follows the stored flag on the very next request", async () => {
    const off = mcpTestEnv({ FLAG_TRAINER_MCP: undefined });
    const { headers } = await trainerCookie(off, "rahul@example.com");
    for (const [method, path] of [
      ["GET", "/mcp-tokens/consent"],
      ["POST", "/mcp-tokens/consent"],
      ["GET", "/mcp-tokens"],
      ["POST", "/mcp-tokens"],
    ] as const) {
      const result = await api(off, method, path, { headers, ...(method === "POST" ? { body: {} } : {}) });
      expect(result.status, `${method} ${path}`).toBe(404);
      expect(result.error).toMatchObject({ code: "MCP_UNAVAILABLE" });
    }

    // Same env object each time, as in a warm Worker: no cached value is served.
    const at = new Date().toISOString();
    await db.insert(schema.featureFlags).values({ key: "trainer_mcp", enabled: true, updatedAt: at });
    expect((await api(off, "GET", "/mcp-tokens", { headers })).status).toBe(200);
    await db.update(schema.featureFlags).set({ enabled: false });
    expect((await api(off, "GET", "/mcp-tokens", { headers })).status).toBe(404);
    // The environment override wins over the stored flag, both ways.
    expect((await api(env, "GET", "/mcp-tokens", { headers })).status).toBe(200);
    await db.update(schema.featureFlags).set({ enabled: true });
    expect((await api(mcpTestEnv({ FLAG_TRAINER_MCP: "0" }), "GET", "/mcp-tokens", { headers })).status).toBe(404);
  });

  it("allows ten new tokens an hour, then answers 429 until the next hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T06:10:00.000Z") });
    const { headers } = await trainerCookie(env, "rahul@example.com");
    await optIn(env, headers);
    for (let i = 0; i < 10; i += 1) {
      const { item } = await mintToken(env, headers, "read", `App ${i}`);
      await api(env, "DELETE", `/mcp-tokens/${item.id}`, { headers });
    }
    const body = { name: "One more", scopes: "read" };
    const refused = await api(env, "POST", "/mcp-tokens", { headers, body });
    expect(refused.status).toBe(429);
    expect(refused.error?.code).toBe("MCP_MINT_LIMIT");
    expect(refused.headers.get("retry-after")).toBe(String(50 * 60));

    vi.setSystemTime(new Date("2026-12-26T07:00:01.000Z"));
    expect((await api(env, "POST", "/mcp-tokens", { headers, body })).status).toBe(201);
  });

  it("rejects bad names and scopes with fixed text", async () => {
    const { headers } = await trainerCookie(env, "rahul@example.com");
    await optIn(env, headers);
    for (const body of [
      { name: "   ", scopes: "read" },
      { name: "x".repeat(65), scopes: "read" },
      { name: "Claude", scopes: "admin" },
      null,
    ]) {
      const result = await api(env, "POST", "/mcp-tokens", { headers, body });
      expect(result.status).toBe(400);
      expect(result.error?.message).toBe("Invalid AI connection payload.");
    }
  });

  it("gives each environment its own MCP address", async () => {
    const { headers } = await trainerCookie(env, "rahul@example.com");
    const { mcpPublicUrl } = await import("../lib/public-app-url.js");
    expect(mcpPublicUrl({ API_HOST: "api-staging.thefitbud.com", ENVIRONMENT: "staging" })).toBe(
      "https://api-staging.thefitbud.com/mcp",
    );
    expect(mcpPublicUrl({ API_HOST: "api.thefitbud.com", ENVIRONMENT: "production" })).toBe(
      "https://api.thefitbud.com/mcp",
    );
    expect((await api<McpConsentResponse>(env, "GET", "/mcp-tokens/consent", { headers })).data.mcpUrl).toBe(
      "http://localhost:8787/mcp",
    );
  });

  it("mints with a capability map, maps legacy scopes, and patches live grants without rotating the secret", async () => {
    const rahul = await trainerCookie(env, "rahul@example.com");
    const meera = await trainerCookie(env, "meera@example.com");
    await optIn(env, rahul.headers);

    const custom = await api<{ token: string; item: McpToken }>(env, "POST", "/mcp-tokens", {
      headers: rahul.headers,
      body: {
        name: "Custom",
        capabilities: {
          ...MCP_CAPABILITIES_LOOK_ONLY,
          libraries: "write",
          plans: "draft",
        },
      },
    });
    expect(custom.status).toBe(201);
    expect(custom.data.item.capabilities).toMatchObject({ libraries: "write", plans: "draft" });
    expect(custom.data.item.scopes).toBe("read_write");
    const [stored] = await db.select().from(schema.trainerMcpTokens);
    expect(stored!.capabilitiesJson).toContain('"libraries":"write"');

    const legacy = await mintToken(env, rahul.headers, "read_write", "Legacy notes");
    expect(legacy.item.capabilities).toEqual(MCP_CAPABILITIES_LOOK_AND_NOTES);

    const defaulted = await api<{ item: McpToken }>(env, "POST", "/mcp-tokens", {
      headers: rahul.headers,
      body: { name: "Default look only" },
    });
    expect(defaulted.status).toBe(201);
    expect(defaulted.data.item.capabilities).toEqual(MCP_CAPABILITIES_LOOK_ONLY);
    expect(defaulted.data.item.capabilities.client_messaging).toBe("off");

    const patched = await api<{ item: McpToken }>(env, "PATCH", `/mcp-tokens/${custom.data.item.id}`, {
      headers: rahul.headers,
      body: {
        name: "Custom renamed",
        capabilities: { ...MCP_CAPABILITIES_LOOK_ONLY, plans: "write" },
      },
    });
    expect(patched.status).toBe(200);
    expect(patched.data.item).toMatchObject({
      name: "Custom renamed",
      scopes: "read_write",
      capabilities: { plans: "write" },
    });
    expect(patched.text).not.toContain(custom.data.token);

    // Older opt-in text: more access is refused, less access and a new name are not.
    await db.update(schema.trainerMcpConsents).set({ consentTextVersion: "2020-01-01" });
    const patch = (body: unknown) =>
      api<{ item: McpToken }>(env, "PATCH", `/mcp-tokens/${custom.data.item.id}`, { headers: rahul.headers, body });
    const raised = await patch({ name: "Raised", capabilities: { ...MCP_CAPABILITIES_LOOK_ONLY, plans: "write", onboarding: "write" } });
    expect(raised.status).toBe(409);
    expect(raised.error?.code).toBe("MCP_CONSENT_REQUIRED");
    const lowered = await patch({ name: "Lowered", capabilities: { ...MCP_CAPABILITIES_LOOK_ONLY, plans: "off" } });
    expect(lowered.status).toBe(200);
    expect(lowered.data.item).toMatchObject({ name: "Lowered", capabilities: { plans: "off", onboarding: "read" } });
    expect((await patch({ capabilities: MCP_CAPABILITIES_LOOK_ONLY })).status).toBe(409);
    await optIn(env, rahul.headers);
    expect((await patch({ capabilities: MCP_CAPABILITIES_LOOK_ONLY })).status).toBe(200);

    const other = await api(env, "PATCH", `/mcp-tokens/${custom.data.item.id}`, {
      headers: meera.headers,
      body: { name: "Stolen" },
    });
    expect(other.status).toBe(404);

    await api(env, "DELETE", `/mcp-tokens/${custom.data.item.id}`, { headers: rahul.headers });
    const revoked = await api(env, "PATCH", `/mcp-tokens/${custom.data.item.id}`, {
      headers: rahul.headers,
      body: { name: "Again" },
    });
    expect(revoked.status).toBe(409);
    expect(revoked.error?.code).toBe("MCP_TOKEN_NOT_LIVE");
  });

  it("redacts a token from logs wherever it turns up", async () => {
    const { headers } = await trainerCookie(env, "rahul@example.com");
    await optIn(env, headers);
    const { token } = await mintToken(env, headers);
    const line = serializeSafeLog({
      level: "error",
      message: `unexpected value ${token}`,
      operation: `GET /mcp-tokens/${token}`,
      path: `/mcp-tokens/${token}`,
    });
    expect(line).not.toContain(token);
    expect(line).not.toContain("fb_mcp_");
  });
});
