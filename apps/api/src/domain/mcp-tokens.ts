import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  MCP_CAPABILITY_IDS,
  MCP_MAX_LIVE_TOKENS,
  MCP_TOKEN_LIFETIME_DAYS,
  mcpCapabilitiesFromStored,
  mcpLevelAtLeast,
  mcpScopesFromCapabilities,
  type McpCapabilities,
  type McpToken,
  type McpTokenScopes,
} from "@fitbud/contracts";
import { MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import type { Db } from "../db/client.js";
import { trainerMcpConsents, trainerMcpTokens } from "../db/schema.js";
import { addDaysIso, createId, sha256Hex } from "../lib/crypto.js";
import { revokeAllMcpTokens } from "./account-deletion.js";

/**
 * AI-MCP-2 / AI-MCP-V2-1..2: the trainer's opt-in and personal access tokens for
 * `/mcp`. Only the SHA-256 of a token is ever stored; the token itself is
 * returned by `mintMcpToken` once and exists nowhere else (D-AIMCP-3).
 */

export const MCP_TOKEN_PREFIX = "fb_mcp_";
/** 32 random bytes, base64url without padding. */
const MCP_TOKEN_PATTERN = /^fb_mcp_[A-Za-z0-9_-]{43}$/;
const DISPLAY_CHARS = 8;
const LIST_LIMIT = 50;

type TokenRow = typeof trainerMcpTokens.$inferSelect;

export function isMcpTokenFormat(value: string): boolean {
  return MCP_TOKEN_PATTERN.test(value);
}

function createMcpToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const encoded = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${MCP_TOKEN_PREFIX}${encoded}`;
}

export function toMcpTokenItem(row: TokenRow): McpToken {
  const capabilities = mcpCapabilitiesFromStored(row.capabilitiesJson, row.scopes);
  return {
    id: row.id,
    name: row.name,
    prefix: row.tokenPrefix,
    scopes: row.scopes,
    capabilities,
    expiresAt: row.expiresAt,
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
  };
}

export type McpConsentState = {
  consented: boolean;
  consentedAt: string | null;
  consentTextVersion: string | null;
};

const NO_CONSENT: McpConsentState = {
  consented: false,
  consentedAt: null,
  consentTextVersion: null,
};

export async function loadMcpConsent(db: Db, trainerUserId: string): Promise<McpConsentState> {
  const [row] = await db
    .select()
    .from(trainerMcpConsents)
    .where(eq(trainerMcpConsents.trainerUserId, trainerUserId))
    .limit(1);
  if (!row || row.revokedAt) return NO_CONSENT;
  return {
    consented: row.consentTextVersion === MCP_CONSENT_TEXT_VERSION,
    consentedAt: row.consentedAt,
    consentTextVersion: row.consentTextVersion,
  };
}

/** Records the opt-in. Repeating it for the same live version keeps the first time. */
export async function recordMcpConsent(
  db: Db,
  trainerUserId: string,
  now: string,
): Promise<void> {
  await db
    .insert(trainerMcpConsents)
    .values({
      trainerUserId,
      consentedAt: now,
      consentTextVersion: MCP_CONSENT_TEXT_VERSION,
      revokedAt: null,
    })
    .onConflictDoUpdate({
      target: trainerMcpConsents.trainerUserId,
      set: {
        consentedAt: now,
        consentTextVersion: MCP_CONSENT_TEXT_VERSION,
        revokedAt: null,
      },
      setWhere: sql`${trainerMcpConsents.revokedAt} IS NOT NULL OR ${trainerMcpConsents.consentTextVersion} <> ${MCP_CONSENT_TEXT_VERSION}`,
    });
}

/** Withdraws the opt-in and disconnects every AI app, in one transaction. */
export async function revokeMcpConsent(
  db: Db,
  trainerUserId: string,
  now: string,
): Promise<void> {
  await db.batch([
    db
      .update(trainerMcpConsents)
      .set({ revokedAt: now })
      .where(
        and(
          eq(trainerMcpConsents.trainerUserId, trainerUserId),
          isNull(trainerMcpConsents.revokedAt),
        ),
      ),
    revokeAllMcpTokens(db, trainerUserId, now),
  ]);
}

/** Newest first, with revoked ones last so they never push out a live one. */
export async function listMcpTokens(db: Db, trainerUserId: string): Promise<McpToken[]> {
  const rows = await db
    .select()
    .from(trainerMcpTokens)
    .where(eq(trainerMcpTokens.trainerUserId, trainerUserId))
    .orderBy(
      sql`${trainerMcpTokens.revokedAt} IS NOT NULL`,
      desc(trainerMcpTokens.createdAt),
      desc(trainerMcpTokens.id),
    )
    .limit(LIST_LIMIT);
  return rows.map(toMcpTokenItem);
}

export type MintMcpTokenResult =
  | { kind: "created"; token: string; item: McpToken }
  | { kind: "consent_required" }
  | { kind: "limit_reached" };

/**
 * Creates a token. The opt-in and the live-token cap are conditions of the
 * insert itself, so two requests at once cannot create a sixth live token and a
 * withdrawal cannot race a mint.
 */
export async function mintMcpToken(
  db: Db,
  input: {
    trainerUserId: string;
    name: string;
    capabilities: McpCapabilities;
    now: string;
  },
): Promise<MintMcpTokenResult> {
  const token = createMcpToken();
  const scopes: McpTokenScopes = mcpScopesFromCapabilities(input.capabilities);
  const capabilitiesJson = JSON.stringify(input.capabilities);
  const row: TokenRow = {
    id: createId(),
    trainerUserId: input.trainerUserId,
    tokenHash: await sha256Hex(token),
    tokenPrefix: token.slice(0, MCP_TOKEN_PREFIX.length + DISPLAY_CHARS),
    name: input.name,
    scopes,
    capabilitiesJson,
    expiresAt: addDaysIso(MCP_TOKEN_LIFETIME_DAYS, new Date(input.now)),
    revokedAt: null,
    lastUsedAt: null,
    createdAt: input.now,
  };
  const result = await db.run(sql`
    INSERT INTO trainer_mcp_tokens
      (id, trainer_user_id, token_hash, token_prefix, name, scopes, capabilities_json, expires_at, created_at)
    SELECT ${row.id}, ${row.trainerUserId}, ${row.tokenHash}, ${row.tokenPrefix},
      ${row.name}, ${row.scopes}, ${row.capabilitiesJson}, ${row.expiresAt}, ${row.createdAt}
    WHERE EXISTS (
        SELECT 1 FROM trainer_mcp_consents
        WHERE trainer_user_id = ${row.trainerUserId}
          AND revoked_at IS NULL
          AND consent_text_version = ${MCP_CONSENT_TEXT_VERSION}
      )
      AND (
        SELECT count(*) FROM trainer_mcp_tokens
        WHERE trainer_user_id = ${row.trainerUserId}
          AND revoked_at IS NULL
          AND expires_at > ${input.now}
      ) < ${MCP_MAX_LIVE_TOKENS}`);
  if (result.meta.changes === 1) {
    return { kind: "created", token, item: toMcpTokenItem(row) };
  }
  const consent = await loadMcpConsent(db, input.trainerUserId);
  return { kind: consent.consented ? "limit_reached" : "consent_required" };
}

/**
 * Disconnects one of the trainer's own tokens. Null when it is not theirs or
 * does not exist: the caller answers both the same way.
 */
export async function revokeMcpToken(
  db: Db,
  input: { trainerUserId: string; tokenId: string; now: string },
): Promise<McpToken | null> {
  const own = and(
    eq(trainerMcpTokens.id, input.tokenId),
    eq(trainerMcpTokens.trainerUserId, input.trainerUserId),
  );
  await db
    .update(trainerMcpTokens)
    .set({ revokedAt: input.now })
    .where(and(own, isNull(trainerMcpTokens.revokedAt)));
  const [row] = await db.select().from(trainerMcpTokens).where(own).limit(1);
  return row ? toMcpTokenItem(row) : null;
}

export type PatchMcpTokenResult =
  | { kind: "updated"; item: McpToken }
  | { kind: "not_found" }
  | { kind: "not_live" }
  | { kind: "consent_required" };

/**
 * Changes a live connection's name and/or capability map without rotating the
 * secret (D-AIMCPV2-5, D-AIMCPV2-28). Any area going up needs the current
 * opt-in text, as a new connection does; taking access away never does.
 */
export async function patchMcpToken(
  db: Db,
  input: {
    trainerUserId: string;
    tokenId: string;
    name?: string;
    capabilities?: McpCapabilities;
    now: string;
  },
): Promise<PatchMcpTokenResult> {
  const own = and(
    eq(trainerMcpTokens.id, input.tokenId),
    eq(trainerMcpTokens.trainerUserId, input.trainerUserId),
  );
  const [existing] = await db.select().from(trainerMcpTokens).where(own).limit(1);
  if (!existing) return { kind: "not_found" };
  if (existing.revokedAt !== null || existing.expiresAt <= input.now) {
    return { kind: "not_live" };
  }

  const current = mcpCapabilitiesFromStored(existing.capabilitiesJson, existing.scopes);
  const capabilities = input.capabilities ?? current;
  const raised = MCP_CAPABILITY_IDS.some((id) => !mcpLevelAtLeast(current[id], capabilities[id]));
  if (raised && !(await loadMcpConsent(db, input.trainerUserId)).consented) return { kind: "consent_required" };
  const scopes = mcpScopesFromCapabilities(capabilities);
  const name = input.name ?? existing.name;
  const capabilitiesJson = JSON.stringify(capabilities);

  await db
    .update(trainerMcpTokens)
    .set({
      name,
      scopes,
      capabilitiesJson,
    })
    .where(and(own, isNull(trainerMcpTokens.revokedAt)));

  const [row] = await db.select().from(trainerMcpTokens).where(own).limit(1);
  if (!row || row.revokedAt !== null) return { kind: "not_live" };
  return { kind: "updated", item: toMcpTokenItem(row) };
}
