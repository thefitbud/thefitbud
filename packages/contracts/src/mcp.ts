import { z } from "zod";
import { isoDateTimeSchema, uuidSchema } from "./identity.js";

/**
 * AI-MCP / AI-MCP-V2: a trainer connects their own AI app to FitBud with a
 * personal access token (D-AIMCP-2, D-AIMCP-3, D-AIMCPV2-2). These are the REST
 * shapes Settings uses to opt in and to manage tokens; the MCP endpoint itself
 * speaks the MCP protocol.
 */

/** Live (not revoked, not expired) tokens a trainer may hold at once. */
export const MCP_MAX_LIVE_TOKENS = 5;
export const MCP_TOKEN_NAME_MAX_LENGTH = 64;
export const MCP_TOKEN_LIFETIME_DAYS = 90;

/**
 * v1 two-value switch. Kept on the token for one release (D-AIMCPV2-3).
 * Derived from capabilities: `read_write` when any area is `draft` or `write`.
 */
export const mcpTokenScopesSchema = z.enum(["read", "read_write"]);
export type McpTokenScopes = z.infer<typeof mcpTokenScopesSchema>;

/** Coaching areas a connection may be granted (D-AIMCPV2-2). */
export const MCP_CAPABILITY_IDS = [
  "clients_activity",
  "exceptions_reviews",
  "libraries",
  "templates",
  "plans",
  "onboarding",
  "client_messaging",
] as const;
export const mcpCapabilityIdSchema = z.enum(MCP_CAPABILITY_IDS);
export type McpCapabilityId = z.infer<typeof mcpCapabilityIdSchema>;

export const MCP_CAPABILITY_LEVELS = ["off", "read", "draft", "write"] as const;
export const mcpCapabilityLevelSchema = z.enum(MCP_CAPABILITY_LEVELS);
export type McpCapabilityLevel = z.infer<typeof mcpCapabilityLevelSchema>;

/**
 * Highest level each area uses. Illegal higher levels are normalized down
 * (D-AIMCPV2-2): draft on a read-only area → read; write on templates → draft.
 */
export const MCP_CAPABILITY_MAX_LEVEL: Readonly<Record<McpCapabilityId, McpCapabilityLevel>> = {
  clients_activity: "read",
  exceptions_reviews: "write",
  libraries: "write",
  templates: "draft",
  plans: "write",
  onboarding: "write",
  client_messaging: "write",
};

const LEVEL_RANK: Record<McpCapabilityLevel, number> = {
  off: 0,
  read: 1,
  draft: 2,
  write: 3,
};

export function mcpLevelAtLeast(
  have: McpCapabilityLevel,
  need: McpCapabilityLevel,
): boolean {
  return LEVEL_RANK[have] >= LEVEL_RANK[need];
}

export function mcpClampLevel(
  id: McpCapabilityId,
  level: McpCapabilityLevel,
): McpCapabilityLevel {
  const max = MCP_CAPABILITY_MAX_LEVEL[id];
  return LEVEL_RANK[level] > LEVEL_RANK[max] ? max : level;
}

const capabilityField = mcpCapabilityLevelSchema;

/** Strict object: every area present. Unknown keys are stripped by the parser. */
export const mcpCapabilitiesSchema = z
  .object({
    clients_activity: capabilityField,
    exceptions_reviews: capabilityField,
    libraries: capabilityField,
    templates: capabilityField,
    plans: capabilityField,
    onboarding: capabilityField,
    client_messaging: capabilityField,
  })
  .strict();
export type McpCapabilities = z.infer<typeof mcpCapabilitiesSchema>;

/** Look only: every area read, client_messaging off for new tokens (D-AIMCPV2-22, 25). */
export const MCP_CAPABILITIES_LOOK_ONLY: McpCapabilities = {
  clients_activity: "read",
  exceptions_reviews: "read",
  libraries: "read",
  templates: "read",
  plans: "read",
  onboarding: "read",
  client_messaging: "off",
};

/** Look and notes: v1 `read_write` mapping (exceptions_reviews draft). */
export const MCP_CAPABILITIES_LOOK_AND_NOTES: McpCapabilities = {
  ...MCP_CAPABILITIES_LOOK_ONLY,
  exceptions_reviews: "draft",
  client_messaging: "read",
};

/** v1 `read` mapping: Look only but messaging read (v1 listed list_coach_asks). */
export const MCP_CAPABILITIES_V1_READ: McpCapabilities = {
  ...MCP_CAPABILITIES_LOOK_ONLY,
  client_messaging: "read",
};

export const MCP_CAPABILITIES_COACHING_DRAFTS: McpCapabilities = {
  ...MCP_CAPABILITIES_LOOK_AND_NOTES,
  libraries: "write",
  templates: "draft",
  plans: "draft",
  onboarding: "read",
  client_messaging: "off",
};

/** Full coaching: messaging stays off (D-AIMCPV2-25). */
export const MCP_CAPABILITIES_FULL_COACHING: McpCapabilities = {
  ...MCP_CAPABILITIES_COACHING_DRAFTS,
  exceptions_reviews: "write",
  plans: "write",
  onboarding: "write",
  client_messaging: "off",
};

export const mcpPresetIdSchema = z.enum([
  "look_only",
  "look_and_notes",
  "coaching_drafts",
  "full_coaching",
  "custom",
]);
export type McpPresetId = z.infer<typeof mcpPresetIdSchema>;

export const MCP_PRESET_CAPABILITIES: Readonly<
  Record<Exclude<McpPresetId, "custom">, McpCapabilities>
> = {
  look_only: MCP_CAPABILITIES_LOOK_ONLY,
  look_and_notes: MCP_CAPABILITIES_LOOK_AND_NOTES,
  coaching_drafts: MCP_CAPABILITIES_COACHING_DRAFTS,
  full_coaching: MCP_CAPABILITIES_FULL_COACHING,
};

/** Existing `read` / `read_write` rows with a null capabilities column. */
export function mcpCapabilitiesFromV1Scopes(scopes: McpTokenScopes): McpCapabilities {
  return scopes === "read_write" ? { ...MCP_CAPABILITIES_LOOK_AND_NOTES } : { ...MCP_CAPABILITIES_V1_READ };
}

/** Derived scopes for the CHECK column (D-AIMCPV2-3). */
export function mcpScopesFromCapabilities(map: McpCapabilities): McpTokenScopes {
  for (const id of MCP_CAPABILITY_IDS) {
    const level = map[id];
    if (level === "draft" || level === "write") return "read_write";
  }
  return "read";
}

/**
 * Normalize a partial or illegal map. Missing areas → `off` (new maps).
 * Unknown keys dropped. Levels above an area's max are clamped.
 */
export function normalizeMcpCapabilities(
  input: Partial<Record<string, unknown>> | null | undefined,
): McpCapabilities {
  const out: McpCapabilities = {
    clients_activity: "off",
    exceptions_reviews: "off",
    libraries: "off",
    templates: "off",
    plans: "off",
    onboarding: "off",
    client_messaging: "off",
  };
  if (!input || typeof input !== "object") return out;
  for (const id of MCP_CAPABILITY_IDS) {
    const raw = input[id];
    if (typeof raw !== "string") continue;
    const parsed = mcpCapabilityLevelSchema.safeParse(raw);
    if (!parsed.success) continue;
    out[id] = mcpClampLevel(id, parsed.data);
  }
  return out;
}

/** Parse stored JSON or fall back to the v1 mapping. */
export function mcpCapabilitiesFromStored(
  capabilitiesJson: string | null | undefined,
  scopes: McpTokenScopes,
): McpCapabilities {
  if (capabilitiesJson == null || capabilitiesJson === "") {
    return mcpCapabilitiesFromV1Scopes(scopes);
  }
  try {
    const parsed: unknown = JSON.parse(capabilitiesJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return mcpCapabilitiesFromV1Scopes(scopes);
    }
    return normalizeMcpCapabilities(parsed as Partial<Record<string, unknown>>);
  } catch {
    return mcpCapabilitiesFromV1Scopes(scopes);
  }
}

export const mcpConsentTextVersionSchema = z.string().trim().min(1).max(32);

export const mcpConsentResponseSchema = z.object({
  /** True only when the trainer accepted the current text and has not withdrawn it. */
  consented: z.boolean(),
  consentedAt: isoDateTimeSchema.nullable(),
  consentTextVersion: mcpConsentTextVersionSchema.nullable(),
  /** The address the trainer pastes into their AI app, for this environment. */
  mcpUrl: z.string().url(),
});
export type McpConsentResponse = z.infer<typeof mcpConsentResponseSchema>;

export const recordMcpConsentRequestSchema = z.object({
  consentTextVersion: mcpConsentTextVersionSchema,
});
export type RecordMcpConsentRequest = z.infer<typeof recordMcpConsentRequestSchema>;

/** One connection as Settings lists it. Never the token or its hash. */
export const mcpTokenSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(MCP_TOKEN_NAME_MAX_LENGTH),
  /** `fb_mcp_` and the first characters, so the trainer can tell tokens apart. */
  prefix: z.string().min(1).max(32),
  /** Derived v1 value; kept for one release (D-AIMCPV2-3). */
  scopes: mcpTokenScopesSchema,
  capabilities: mcpCapabilitiesSchema,
  expiresAt: isoDateTimeSchema,
  lastUsedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  revokedAt: isoDateTimeSchema.nullable(),
});
export type McpToken = z.infer<typeof mcpTokenSchema>;

export const mcpTokenListResponseSchema = z.object({ items: z.array(mcpTokenSchema) });
export type McpTokenListResponse = z.infer<typeof mcpTokenListResponseSchema>;

/**
 * Mint body: `{ name, capabilities }` or legacy `{ name, scopes }`.
 * If both are sent, capabilities wins. Neither → Look only (D-AIMCPV2-22).
 */
export const createMcpTokenRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(MCP_TOKEN_NAME_MAX_LENGTH),
    scopes: mcpTokenScopesSchema.optional(),
    capabilities: mcpCapabilitiesSchema.optional(),
  })
  .strict();
export type CreateMcpTokenRequest = z.infer<typeof createMcpTokenRequestSchema>;

/** Resolve the map a mint request asked for. */
export function mcpCapabilitiesFromCreateRequest(
  body: CreateMcpTokenRequest,
): McpCapabilities {
  if (body.capabilities) return normalizeMcpCapabilities(body.capabilities);
  if (body.scopes) return mcpCapabilitiesFromV1Scopes(body.scopes);
  return { ...MCP_CAPABILITIES_LOOK_ONLY };
}

/** The only response that ever carries the token. */
export const createMcpTokenResponseSchema = z.object({
  token: z.string().min(1),
  item: mcpTokenSchema,
});
export type CreateMcpTokenResponse = z.infer<typeof createMcpTokenResponseSchema>;

export const revokeMcpTokenResponseSchema = z.object({ item: mcpTokenSchema });
export type RevokeMcpTokenResponse = z.infer<typeof revokeMcpTokenResponseSchema>;

/** PATCH a live connection's name and/or grants without rotating the secret. */
export const patchMcpTokenRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(MCP_TOKEN_NAME_MAX_LENGTH).optional(),
    capabilities: mcpCapabilitiesSchema.optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.capabilities !== undefined, {
    message: "At least one of name or capabilities is required",
  });
export type PatchMcpTokenRequest = z.infer<typeof patchMcpTokenRequestSchema>;

export const patchMcpTokenResponseSchema = z.object({ item: mcpTokenSchema });
export type PatchMcpTokenResponse = z.infer<typeof patchMcpTokenResponseSchema>;
