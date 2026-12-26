import { z } from "zod";
import { isoDateTimeSchema, uuidSchema } from "./identity.js";

/**
 * AI-MCP-2: a trainer connects their own AI app to FitBud with a personal access
 * token (D-AIMCP-2, D-AIMCP-3). These are the REST shapes Settings uses to opt
 * in and to manage tokens; the MCP endpoint itself speaks the MCP protocol.
 */

/** Live (not revoked, not expired) tokens a trainer may hold at once. */
export const MCP_MAX_LIVE_TOKENS = 5;
export const MCP_TOKEN_NAME_MAX_LENGTH = 64;
export const MCP_TOKEN_LIFETIME_DAYS = 90;

/** `read_write` adds private notes and marking an exception reviewed, nothing else. */
export const mcpTokenScopesSchema = z.enum(["read", "read_write"]);
export type McpTokenScopes = z.infer<typeof mcpTokenScopesSchema>;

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
  scopes: mcpTokenScopesSchema,
  expiresAt: isoDateTimeSchema,
  lastUsedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  revokedAt: isoDateTimeSchema.nullable(),
});
export type McpToken = z.infer<typeof mcpTokenSchema>;

export const mcpTokenListResponseSchema = z.object({ items: z.array(mcpTokenSchema) });
export type McpTokenListResponse = z.infer<typeof mcpTokenListResponseSchema>;

export const createMcpTokenRequestSchema = z.object({
  name: z.string().trim().min(1).max(MCP_TOKEN_NAME_MAX_LENGTH),
  scopes: mcpTokenScopesSchema,
});
export type CreateMcpTokenRequest = z.infer<typeof createMcpTokenRequestSchema>;

/** The only response that ever carries the token. */
export const createMcpTokenResponseSchema = z.object({
  token: z.string().min(1),
  item: mcpTokenSchema,
});
export type CreateMcpTokenResponse = z.infer<typeof createMcpTokenResponseSchema>;

export const revokeMcpTokenResponseSchema = z.object({ item: mcpTokenSchema });
export type RevokeMcpTokenResponse = z.infer<typeof revokeMcpTokenResponseSchema>;
