import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import {
  mcpCapabilitiesFromStored,
  type McpCapabilities,
  type McpTokenScopes,
} from "@fitbud/contracts";
import { identityColumns } from "../auth/identity.js";
import { resolveFlagValue } from "../config/flags.js";
import type { Db } from "../db/client.js";
import {
  featureFlags,
  trainerMcpConsents,
  trainerMcpTokens,
  trainerProfiles,
  users,
} from "../db/schema.js";
import { isMcpTokenFormat } from "../domain/mcp-tokens.js";
import { sha256Hex } from "../lib/crypto.js";
import type { ActorContext, Env } from "../types.js";

/**
 * AI-MCP-4 / AI-MCP-V2-4: who is calling `/mcp`. A trainer's personal access
 * token is the only credential read here; the session cookie and Firebase tokens
 * are never looked at, and the REST middleware never looks at this one (D-AIMCP-2).
 */
export type McpCaller = {
  actor: ActorContext;
  /** The trainer's stored name; only its first word leaves the API. */
  trainerDisplayName: string;
  token: {
    id: string;
    name: string;
    scopes: McpTokenScopes;
    capabilities: McpCapabilities;
    expiresAt: string;
  };
  /** Write-tier tools require this flag (D-AIMCPV2-6). Read uncached with trainer_mcp. */
  writesEnabled: boolean;
};

export type McpAuthResult =
  | { kind: "ok"; caller: McpCaller }
  | { kind: "unavailable" }
  | { kind: "unauthenticated" };

const LAST_USED_INTERVAL_MS = 60_000;

function bearerToken(header: string | null): string | null {
  const match = /^Bearer +(\S+) *$/i.exec(header ?? "");
  return match && isMcpTokenFormat(match[1]!) ? match[1]! : null;
}

/**
 * One D1 round trip: the kill switch and the token with everything that decides
 * whether it still works. Every reason to refuse gives the same answer, so a
 * caller cannot tell a revoked token from one that never existed.
 */
export async function authenticateMcp(
  env: Env,
  db: Db,
  authorization: string | null,
  now: string,
): Promise<McpAuthResult> {
  const token = bearerToken(authorization);
  const flagQuery = db
    .select({ key: featureFlags.key, enabled: featureFlags.enabled })
    .from(featureFlags)
    .where(sql`${featureFlags.key} IN ('trainer_mcp', 'trainer_mcp_writes')`);

  if (!token) {
    const flags = await flagQuery;
    const mcp = flags.find((row) => row.key === "trainer_mcp");
    return resolveFlagValue(env, "trainer_mcp", mcp?.enabled)
      ? { kind: "unauthenticated" }
      : { kind: "unavailable" };
  }

  const tokenHash = await sha256Hex(token);
  const [flags, rows] = await db.batch([
    flagQuery,
    db
      .select({
        // A D1 batch returns rows keyed by column name, so a second "id" next to
        // the user's would overwrite it and shift every column after it.
        tokenId: sql<string>`${trainerMcpTokens.id}`.as("mcp_token_id"),
        tokenName: trainerMcpTokens.name,
        scopes: trainerMcpTokens.scopes,
        capabilitiesJson: trainerMcpTokens.capabilitiesJson,
        expiresAt: trainerMcpTokens.expiresAt,
        revokedAt: trainerMcpTokens.revokedAt,
        lastUsedAt: trainerMcpTokens.lastUsedAt,
        trainerDisplayName: trainerProfiles.displayName,
        ...identityColumns(),
      })
      .from(trainerMcpTokens)
      .innerJoin(
        trainerMcpConsents,
        and(
          eq(trainerMcpConsents.trainerUserId, trainerMcpTokens.trainerUserId),
          isNull(trainerMcpConsents.revokedAt),
        ),
      )
      .innerJoin(users, eq(users.id, trainerMcpTokens.trainerUserId))
      .innerJoin(trainerProfiles, eq(trainerProfiles.userId, users.id))
      .where(eq(trainerMcpTokens.tokenHash, tokenHash))
      .limit(1),
  ]);
  const mcpFlag = flags.find((row) => row.key === "trainer_mcp");
  const writesFlag = flags.find((row) => row.key === "trainer_mcp_writes");
  if (!resolveFlagValue(env, "trainer_mcp", mcpFlag?.enabled)) return { kind: "unavailable" };
  const writesEnabled = resolveFlagValue(env, "trainer_mcp_writes", writesFlag?.enabled);

  const row = rows[0];
  if (
    !row ||
    row.revokedAt !== null ||
    row.expiresAt <= now ||
    row.accountState !== "active" ||
    !(row.roles ?? "").split(",").includes("trainer")
  ) {
    return { kind: "unauthenticated" };
  }

  const touchBefore = new Date(Date.parse(now) - LAST_USED_INTERVAL_MS).toISOString();
  if (row.lastUsedAt === null || row.lastUsedAt < touchBefore) {
    await db
      .update(trainerMcpTokens)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(trainerMcpTokens.id, row.tokenId),
          or(isNull(trainerMcpTokens.lastUsedAt), lt(trainerMcpTokens.lastUsedAt, touchBefore)),
        ),
      );
  }

  const capabilities = mcpCapabilitiesFromStored(row.capabilitiesJson, row.scopes);

  return {
    kind: "ok",
    caller: {
      actor: {
        userId: row.id,
        firebaseUid: row.firebaseUid,
        accountState: row.accountState,
        // A token is not a fresh sign-in, so it can never prove one (D-W6-31).
        authTime: null,
        timezone: row.timezone,
        // A person who is also someone's client reaches only their trainer side.
        permittedRoles: ["trainer"],
        selectedRole: "trainer",
        surface: "mcp",
        trainerProfileId: row.trainerProfileId,
        traineeProfileId: null,
        authMethod: "pat",
      },
      trainerDisplayName: row.trainerDisplayName,
      token: {
        id: row.tokenId,
        name: row.tokenName,
        scopes: row.scopes,
        capabilities,
        expiresAt: row.expiresAt,
      },
      writesEnabled,
    },
  };
}
