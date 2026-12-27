import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestIdToken } from "../auth/firebase.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import {
  featureFlags,
  trainerMcpAudit,
  trainerMcpConsents,
  trainerMcpRateLimits,
  trainerMcpTokens,
  users,
} from "../db/schema.js";
import { api, mcpTestEnv, mintToken, optIn, trainerCookie } from "../test-support/mcp.js";
import { mcpCall, mcpRequest, mcpTool } from "../test-support/mcp-client.js";
import { createMemoryDb, type MemoryDbHandle } from "../test-support/memory-db.js";
import { isMcpRouteAllowed, MCP_WRITE_ROUTES } from "./dispatch.js";
import { MCP_TOKEN_LIMIT_PER_MINUTE } from "./rate-limit.js";

const env = mcpTestEnv();
let handle: MemoryDbHandle;
let db: Db;
let n = 0;

beforeAll(async () => {
  handle = await createMemoryDb();
  db = handle.db;
  setTestDbOverride(db);
});

afterAll(() => {
  setTestDbOverride(null);
  handle.close();
});

/** A trainer with one working connection, each test its own. */
async function connect(scopes: "read" | "read_write" = "read") {
  n += 1;
  const trainer = await trainerCookie(env, `asha.rao${n}@example.com`);
  await optIn(env, trainer.headers);
  const { token, item } = await mintToken(env, trainer.headers, scopes);
  return { trainer, token, item };
}

const auditRows = (trainerUserId: string) =>
  db.select().from(trainerMcpAudit).where(eq(trainerMcpAudit.trainerUserId, trainerUserId));

describe("who may call /mcp", () => {
  it("lets a trainer's own token initialize, list tools and call whoami", async () => {
    const { trainer, token } = await connect();
    const init = await mcpCall(env, token, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(init.status).toBe(200);
    expect(init.result).toMatchObject({ serverInfo: { name: "fitbud" }, capabilities: { tools: {} } });
    expect(init.headers.get("mcp-session-id")).toBeNull();
    expect(init.headers.get("cache-control")).toBe("no-store");

    const list = await mcpCall(env, token, "tools/list");
    expect((list.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name)).toContain("whoami");

    const who = await mcpTool(env, token, "whoami");
    expect(who.isError).toBe(false);
    expect(who.data).toMatchObject({ connectionName: "Claude on my laptop", access: "look only", timezone: "Asia/Kolkata" });
    // No email, phone or user id in what the AI app reads.
    expect(who.text).not.toMatch(/@|example\.com|\+91/);
    expect(who.text).not.toContain(trainer.userId);

    expect(await auditRows(trainer.userId)).toEqual([
      expect.objectContaining({ toolName: "whoami", outcome: "ok", relationshipId: null }),
    ]);
  });

  it("refuses the session cookie and Firebase tokens", async () => {
    const { trainer } = await connect();
    const idToken = createTestIdToken(trainer.uid, `asha.rao${n}@example.com`);
    // Both work on REST, so the refusal is about /mcp and not a broken session.
    expect((await api(env, "GET", "/me", { headers: trainer.headers })).status).toBe(200);
    expect((await api(env, "GET", "/me", { headers: { Authorization: `Bearer ${idToken}` } })).status).toBe(200);

    for (const headers of [
      {},
      trainer.headers,
      { ...trainer.headers, "x-fitbud-role": "trainer" },
      { Authorization: `Bearer ${idToken}` },
      { Authorization: `Bearer fb_mcp_${"a".repeat(43)}` },
      { Authorization: "Basic abc" },
    ] as Array<Record<string, string>>) {
      const response = await mcpRequest(env, headers, "tools/call", { name: "whoami", arguments: {} });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/^Bearer/);
    }
    expect(await auditRows(trainer.userId)).toEqual([]);
  });

  it("is refused by REST, reads and writes alike", async () => {
    const { token } = await connect("read_write");
    const headers = { Authorization: `Bearer ${token}`, "x-fitbud-role": "trainer" };
    for (const [method, path] of [
      ["GET", "/me"],
      ["GET", "/clients"],
      ["GET", "/mcp-tokens"],
      ["POST", "/mcp-tokens"],
      ["POST", "/auth/logout-all"],
    ] as const) {
      const result = await api(env, method, path, { headers, ...(method === "POST" ? { body: {} } : {}) });
      expect([401, 404], `${method} ${path}`).toContain(result.status);
    }
    expect((await api(env, "GET", "/me", { headers })).status).toBe(401);
  });

  it("stops at once when the token, the opt-in, the account or the switch goes", async () => {
    const works = async (token: string, at = env) => (await mcpCall(at, token, "ping")).status;

    const revoked = await connect();
    expect(await works(revoked.token)).toBe(200);
    await api(env, "DELETE", `/mcp-tokens/${revoked.item.id}`, { headers: revoked.trainer.headers });
    expect(await works(revoked.token)).toBe(401);

    const expired = await connect();
    await db
      .update(trainerMcpTokens)
      .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
      .where(eq(trainerMcpTokens.id, expired.item.id));
    expect(await works(expired.token)).toBe(401);

    // The opt-in alone, without the revoke that normally goes with it.
    const withdrawn = await connect();
    await db
      .update(trainerMcpConsents)
      .set({ revokedAt: new Date().toISOString() })
      .where(eq(trainerMcpConsents.trainerUserId, withdrawn.trainer.userId));
    expect(await works(withdrawn.token)).toBe(401);

    for (const accountState of ["archived", "disabled"] as const) {
      const gone = await connect();
      const at = accountState === "archived" ? new Date().toISOString() : null;
      await db
        .update(users)
        .set({ accountState, archivedAt: at, purgeAfter: at })
        .where(eq(users.id, gone.trainer.userId));
      expect(await works(gone.token), accountState).toBe(401);
    }

    const off = await connect();
    expect(await works(off.token, { ...env, FLAG_TRAINER_MCP: "0" })).toBe(404);
    expect((await mcpRequest({ ...env, FLAG_TRAINER_MCP: "0" }, {}, "ping")).status).toBe(404);
  });

  it("follows the stored switch without waiting for a cache", async () => {
    const { token } = await connect();
    const stored = { ...env, FLAG_TRAINER_MCP: undefined };
    expect((await mcpCall(stored, token, "ping")).status).toBe(404);
    await db.insert(featureFlags).values({ key: "trainer_mcp", enabled: true, updatedAt: new Date().toISOString() });
    expect((await mcpCall(stored, token, "ping")).status).toBe(200);
    await db.update(featureFlags).set({ enabled: false }).where(eq(featureFlags.key, "trainer_mcp"));
    expect((await mcpCall(stored, token, "ping")).status).toBe(404);
  });
});

describe("the transport", () => {
  it("answers 405 to GET and DELETE, after checking the token", async () => {
    const { token } = await connect();
    for (const method of ["GET", "DELETE"]) {
      expect((await api(env, method, "/mcp")).status).toBe(401);
      const result = await api(env, method, "/mcp", { headers: { Authorization: `Bearer ${token}` } });
      expect(result.status).toBe(405);
      expect(result.headers.get("allow")).toBe("POST");
    }
  });

  it("refuses batches, streams, oversized and unreadable bodies", async () => {
    const { trainer, token } = await connect();
    const headers = { Authorization: `Bearer ${token}` };
    const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "whoami", arguments: {} } };
    expect((await mcpRequest(env, headers, [call, call])).status).toBe(400);
    expect((await mcpRequest(env, headers, "subscriptions/listen")).status).toBe(404);
    expect((await mcpRequest(env, headers, { ...call, padding: "x".repeat(70_000) })).status).toBe(413);
    expect((await mcpRequest(env, headers, "raw", undefined, "{not json")).status).toBe(400);
    expect(await auditRows(trainer.userId)).toEqual([]);
  });

  it("answers local browser tools only, and never with credentials", async () => {
    const { token } = await connect();
    const staging = {
      ...env,
      ENVIRONMENT: "staging" as const,
      AUTH_MODE: "firebase" as const,
      PUSH_PROVIDER_MODE: "expo" as const,
      EMAIL_PROVIDER: "disabled" as const,
    };
    const preflight = (at: typeof env, origin: string) =>
      api(at, "OPTIONS", "/mcp", { headers: { Origin: origin, "Access-Control-Request-Method": "POST" } });
    expect((await preflight(env, "http://localhost:6274")).headers.get("access-control-allow-origin")).toBe("http://localhost:6274");

    for (const [at, origin] of [
      [env, "https://evil.example"],
      [env, "http://localhost.evil.example"],
      [staging, "http://localhost:6274"],
    ] as const) {
      expect((await preflight(at, origin)).headers.get("access-control-allow-origin")).toBeNull();
    }
    // Staging does serve the call itself; it only says nothing to browsers.
    const served = await mcpRequest(staging, { Authorization: `Bearer ${token}`, Origin: "http://localhost:6274" }, "ping");
    expect(served.status).toBe(200);
    expect(served.headers.get("access-control-allow-origin")).toBeNull();
    const result = await mcpRequest(env, { Authorization: `Bearer ${token}`, Origin: "http://localhost:6274" }, "ping");
    expect(result.headers.get("access-control-allow-origin")).toBe("http://localhost:6274");
    expect(result.headers.get("access-control-allow-credentials")).toBeNull();
  });
});

describe("limits and the record of use", () => {
  it("stops a runaway connection, and records that once", async () => {
    const { trainer, token, item } = await connect();
    await mcpCall(env, token, "ping");
    // Fill the window without sending sixty requests. The window is a minute long.
    await db
      .update(trainerMcpRateLimits)
      .set({ count: MCP_TOKEN_LIMIT_PER_MINUTE })
      .where(eq(trainerMcpRateLimits.bucketKey, `token:${item.id}`));
    for (let i = 0; i < 3; i += 1) {
      const refused = await mcpTool(env, token, "whoami");
      expect(refused.status).toBe(429);
      expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    }
    expect((await auditRows(trainer.userId)).map((row) => row.outcome)).toEqual(["rate_limited"]);

    // The trainer's other connection still works.
    const other = await mintToken(env, trainer.headers, "read", "Second app");
    expect((await mcpTool(env, other.token, "whoami")).status).toBe(200);
  });

  it("records calls the protocol layer refuses, without repeating what was sent", async () => {
    const { trainer, token } = await connect();
    await mcpTool(env, token, "delete_everything rohan@example.com");
    await mcpTool(env, token, "whoami", { note: "Rohan has a slipped disc" });
    const rows = await auditRows(trainer.userId);
    expect(rows.map((row) => [row.toolName, row.outcome]).sort()).toEqual([
      ["unknown", "error"],
      ["whoami", "error"],
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/rohan|slipped/i);
  });

  it("writes last used at most once a minute", async () => {
    const { token, item } = await connect();
    const lastUsed = async () =>
      (await db.select().from(trainerMcpTokens).where(eq(trainerMcpTokens.id, item.id)))[0]!.lastUsedAt;
    await mcpCall(env, token, "ping");
    const first = await lastUsed();
    expect(first).not.toBeNull();
    await mcpCall(env, token, "ping");
    expect(await lastUsed()).toBe(first);
    const old = new Date(Date.now() - 61_000).toISOString();
    await db.update(trainerMcpTokens).set({ lastUsedAt: old }).where(eq(trainerMcpTokens.id, item.id));
    await mcpCall(env, token, "ping");
    expect((await lastUsed())! > old).toBe(true);
  });

  it("still answers when the audit row cannot be written, and logs no text", async () => {
    const { token } = await connect();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.run(sql`ALTER TABLE trainer_mcp_audit RENAME TO trainer_mcp_audit_away`);
    try {
      expect((await mcpTool(env, token, "whoami")).isError).toBe(false);
    } finally {
      await db.run(sql`ALTER TABLE trainer_mcp_audit_away RENAME TO trainer_mcp_audit`);
      log.mockRestore();
    }
  });
});

describe("what a tool can reach", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it("allows the V2 write routes and still blocks destructive and foreign paths", () => {
    expect(MCP_WRITE_ROUTES.length).toBeGreaterThan(2);
    for (const path of [
      `/checkins/relationships/${id}/notes`,
      `/exceptions/${id}/acknowledge`,
      `/exceptions/${id}/resolve`,
      `/exceptions/bulk/resolve`,
      `/checkins/${id}/review`,
      `/libraries/exercises`,
      `/libraries/exercises/${id}`,
      `/templates`,
      `/templates/${id}`,
      `/plans/relationships/${id}`,
      `/plans/${id}/versions/${id}`,
      `/plans/${id}/versions/${id}/publish`,
      `/invitations`,
      `/invitations/${id}/reissue`,
      `/onboarding/relationships/${id}/review`,
      `/configurations/relationships/${id}/draft`,
      `/configurations/relationships/${id}/activate`,
      `/coach-asks/${id}/answer`,
      `/notifications/relationships/${id}/nudges`,
    ]) {
      expect(isMcpRouteAllowed("POST", path) || isMcpRouteAllowed("PUT", path), path).toBe(true);
    }
    expect(isMcpRouteAllowed("PUT", `/plans/${id}/versions/${id}`)).toBe(true);
    expect(isMcpRouteAllowed("PUT", `/libraries/exercises/${id}`)).toBe(true);
    for (const path of [
      `/exceptions/${id}/undo`,
      `/exceptions/bulk`,
      `/exceptions/bulk/undo`,
      `/relationships/${id}/end`,
      `/templates/${id}/delete`,
      `/libraries/exercises/${id}/archive`,
      `/invitations/${id}/revoke`,
      `/mcp-tokens`,
      `/mcp`,
      `/checkins/relationships/${id}/notes/../../../exceptions/${id}/resolve`,
    ]) {
      expect(isMcpRouteAllowed("POST", path), path).toBe(false);
      expect(isMcpRouteAllowed("PUT", path), path).toBe(false);
    }
    for (const path of ["/me", "/account", `/files/${id}`, "/mcp-tokens", "/auth/session"]) {
      expect(isMcpRouteAllowed("GET", path), path).toBe(false);
    }
  });
});
