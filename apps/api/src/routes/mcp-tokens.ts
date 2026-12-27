import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import {
  MCP_MAX_LIVE_TOKENS,
  createMcpTokenRequestSchema,
  createMcpTokenResponseSchema,
  mcpCapabilitiesFromCreateRequest,
  mcpConsentResponseSchema,
  mcpTokenListResponseSchema,
  patchMcpTokenRequestSchema,
  patchMcpTokenResponseSchema,
  recordMcpConsentRequestSchema,
  revokeMcpTokenResponseSchema,
} from "@fitbud/contracts";
import { MCP_CONSENT_TEXT_VERSION } from "@fitbud/core";
import { readFlagUncached } from "../config/flags.js";
import { createDb, type Db } from "../db/client.js";
import {
  listMcpTokens,
  loadMcpConsent,
  mintMcpToken,
  patchMcpToken,
  recordMcpConsent,
  revokeMcpConsent,
  revokeMcpToken,
} from "../domain/mcp-tokens.js";
import { nowIso } from "../lib/crypto.js";
import { fail, ok, type AppContext } from "../lib/envelope.js";
import { mcpPublicUrl } from "../lib/public-app-url.js";
import { consumeMcpRateLimit, mcpMintBuckets } from "../mcp/rate-limit.js";
import { optionalAuthMiddleware, requireAuthMiddleware, requireRole } from "../middleware/auth.js";
import { operation } from "../openapi/document.js";
import type { Env, Variables } from "../types.js";

/**
 * AI-MCP-2: Settings → AI connections. The trainer opts in, creates a token for
 * their own AI app, and disconnects it. Ordinary trainer REST with the normal
 * sign-in; the tokens made here work on `/mcp` only (D-AIMCP-2).
 */
export const mcpTokenRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const TAG = "AI connections";
const unavailable = {
  status: 404,
  description: "AI connections are switched off in this environment.",
};

const requireTrainerMcpFlag = createMiddleware<{ Bindings: Env; Variables: Variables }>(
  async (c, next) => {
    if (!(await readFlagUncached(c.env, createDb(c.env.DB), "trainer_mcp"))) {
      return fail(c, 404, "MCP_UNAVAILABLE", "AI connections are not available yet.");
    }
    await next();
  },
);

mcpTokenRoutes.use(
  "*",
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  requireTrainerMcpFlag,
);

async function consentResponse(c: AppContext, db: Db, trainerUserId: string) {
  return ok(
    c,
    mcpConsentResponseSchema.parse({
      ...(await loadMcpConsent(db, trainerUserId)),
      mcpUrl: mcpPublicUrl(c.env),
    }),
  );
}

mcpTokenRoutes.get(
  "/consent",
  operation({
    tag: TAG,
    summary: "Read the AI connection opt-in",
    description:
      "Whether the trainer has accepted the current text about connecting an AI app, and the address to give that app.",
    roles: ["trainer"],
    response: mcpConsentResponseSchema,
    errors: [unavailable],
  }),
  async (c) => consentResponse(c, createDb(c.env.DB), c.get("actor")!.userId),
);

mcpTokenRoutes.post(
  "/consent",
  operation({
    tag: TAG,
    summary: "Accept the AI connection text",
    description:
      "Records the opt-in with its time and text version. Repeating it for the same version changes nothing. Any other version is refused, because the trainer read different text.",
    roles: ["trainer"],
    body: recordMcpConsentRequestSchema,
    response: mcpConsentResponseSchema,
    errors: [unavailable, { status: 409, description: "The text has changed since it was shown." }],
  }),
  async (c) => {
    const parsed = recordMcpConsentRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid AI connection opt-in payload.");
    }
    if (parsed.data.consentTextVersion !== MCP_CONSENT_TEXT_VERSION) {
      return fail(
        c,
        409,
        "MCP_CONSENT_OUTDATED",
        "This text has been updated. Reload the page and read it again.",
      );
    }
    const db = createDb(c.env.DB);
    const trainerUserId = c.get("actor")!.userId;
    await recordMcpConsent(db, trainerUserId, nowIso());
    return consentResponse(c, db, trainerUserId);
  },
);

mcpTokenRoutes.delete(
  "/consent",
  operation({
    tag: TAG,
    summary: "Withdraw the opt-in",
    description: "Withdraws the opt-in and disconnects every AI app the trainer connected.",
    roles: ["trainer"],
    response: mcpConsentResponseSchema,
    errors: [unavailable],
  }),
  async (c) => {
    const db = createDb(c.env.DB);
    const trainerUserId = c.get("actor")!.userId;
    await revokeMcpConsent(db, trainerUserId, nowIso());
    return consentResponse(c, db, trainerUserId);
  },
);

mcpTokenRoutes.get(
  "/",
  operation({
    tag: TAG,
    summary: "List AI connections",
    description:
      "The trainer's own connections, newest first, with revoked ones last. Never the token or its hash.",
    roles: ["trainer"],
    response: mcpTokenListResponseSchema,
    errors: [unavailable],
  }),
  async (c) =>
    ok(
      c,
      mcpTokenListResponseSchema.parse({
        items: await listMcpTokens(createDb(c.env.DB), c.get("actor")!.userId),
      }),
    ),
);

mcpTokenRoutes.post(
  "/",
  operation({
    tag: TAG,
    summary: "Create an AI connection",
    description:
      "Returns the token once; FitBud stores only its hash. Accepts a capability map or a legacy scopes value. Takes no Idempotency-Key, because replaying the response would mean storing the token (D-AIMCP-26). At most five live connections, and ten new ones an hour.",
    roles: ["trainer"],
    body: createMcpTokenRequestSchema,
    successStatus: 201,
    response: createMcpTokenResponseSchema,
    errors: [
      unavailable,
      { status: 409, description: "The trainer has not opted in, or already has five live connections." },
      { status: 429, description: "Too many connections created in the last hour." },
    ],
  }),
  async (c) => {
    const parsed = createMcpTokenRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid AI connection payload.");
    }
    const db = createDb(c.env.DB);
    const trainerUserId = c.get("actor")!.userId;
    const rate = await consumeMcpRateLimit(db, {
      trainerUserId,
      buckets: mcpMintBuckets(trainerUserId),
    });
    if (!rate.allowed) {
      c.header("Retry-After", String(rate.retryAfterSeconds));
      return fail(
        c,
        429,
        "MCP_MINT_LIMIT",
        "You have created several connections in the last hour. Try again later.",
      );
    }
    const capabilities = mcpCapabilitiesFromCreateRequest(parsed.data);
    const minted = await mintMcpToken(db, {
      trainerUserId,
      name: parsed.data.name,
      capabilities,
      now: nowIso(),
    });
    if (minted.kind === "consent_required") {
      return fail(
        c,
        409,
        "MCP_CONSENT_REQUIRED",
        "Agree to the AI connection text before you connect an app.",
      );
    }
    if (minted.kind === "limit_reached") {
      return fail(
        c,
        409,
        "MCP_TOKEN_LIMIT",
        `You can have ${MCP_MAX_LIVE_TOKENS} connections at a time. Disconnect one first.`,
      );
    }
    c.header("Cache-Control", "no-store");
    return ok(
      c,
      createMcpTokenResponseSchema.parse({ token: minted.token, item: minted.item }),
      201,
    );
  },
);

mcpTokenRoutes.patch(
  "/:tokenId",
  operation({
    tag: TAG,
    summary: "Change a live AI connection",
    description:
      "Updates the name and/or capability grants of one of the trainer's own live connections without rotating the secret (D-AIMCPV2-5). Another trainer's token answers like one that does not exist. Revoked or expired tokens are refused.",
    roles: ["trainer"],
    body: patchMcpTokenRequestSchema,
    response: patchMcpTokenResponseSchema,
    errors: [
      unavailable,
      { status: 404, description: "No such connection, or AI connections are switched off." },
      { status: 409, description: "The connection is revoked or expired, or raising access needs the current opt-in text." },
    ],
  }),
  async (c) => {
    const parsed = patchMcpTokenRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid AI connection update.");
    }
    const result = await patchMcpToken(createDb(c.env.DB), {
      trainerUserId: c.get("actor")!.userId,
      tokenId: c.req.param("tokenId"),
      name: parsed.data.name,
      capabilities: parsed.data.capabilities,
      now: nowIso(),
    });
    if (result.kind === "not_found") {
      return fail(c, 404, "MCP_TOKEN_NOT_FOUND", "Connection not found.");
    }
    if (result.kind === "consent_required") {
      return fail(
        c,
        409,
        "MCP_CONSENT_REQUIRED",
        "Agree to the AI connection text before you give an app more access.",
      );
    }
    if (result.kind === "not_live") {
      return fail(
        c,
        409,
        "MCP_TOKEN_NOT_LIVE",
        "This connection is no longer active. Create a new one instead.",
      );
    }
    return ok(c, patchMcpTokenResponseSchema.parse({ item: result.item }));
  },
);

mcpTokenRoutes.delete(
  "/:tokenId",
  operation({
    tag: TAG,
    summary: "Disconnect an AI app",
    description:
      "Revokes one of the trainer's own tokens. Repeating it changes nothing. Another trainer's token answers like one that does not exist.",
    roles: ["trainer"],
    response: revokeMcpTokenResponseSchema,
    errors: [{ status: 404, description: "No such connection, or AI connections are switched off." }],
  }),
  async (c) => {
    const item = await revokeMcpToken(createDb(c.env.DB), {
      trainerUserId: c.get("actor")!.userId,
      tokenId: c.req.param("tokenId"),
      now: nowIso(),
    });
    if (!item) {
      return fail(c, 404, "MCP_TOKEN_NOT_FOUND", "Connection not found.");
    }
    return ok(c, revokeMcpTokenResponseSchema.parse({ item }));
  },
);
