import { Hono, type Context } from "hono";
import { z } from "zod";
import { createDb } from "../db/client.js";
import { fail } from "../lib/envelope.js";
import { operation } from "../openapi/document.js";
import type { Env, Variables } from "../types.js";
import { recordMcpAudit } from "./audit.js";
import { authenticateMcp, type McpCaller } from "./auth.js";
import { createMcpRest } from "./dispatch.js";
import { logMcpFailure } from "./log.js";
import { consumeMcpRateLimit, mcpCallBuckets } from "./rate-limit.js";

/**
 * AI-MCP-4: the Remote MCP endpoint. Stateless Streamable HTTP: one POST, one
 * answer, nothing kept between requests, so no Durable Object and no KV
 * (D-AIMCP-1). Both current protocol revisions are served by the SDK handler.
 */
type McpContext = Context<{ Bindings: Env; Variables: Variables }>;

const MAX_BODY_BYTES = 64 * 1024;
const UNKNOWN_TOOL = "unknown";
/** These open an endless event stream. FitBud has no events to send on one. */
const STREAMING_METHODS = new Set(["subscriptions/listen", "events/stream"]);

const JSON_RPC = { parseError: -32700, invalidRequest: -32600, methodNotFound: -32601 } as const;

function rpcError(c: McpContext, status: 400 | 404, code: number, message: string, id: unknown = null) {
  return c.json({ jsonrpc: "2.0", error: { code, message }, id }, status);
}

/** Reads at most the cap, so an oversized body never fills the Worker's memory. */
async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Lets MCP Inspector, running in a browser on the developer's machine, reach a
 * local API. Nowhere else: `/mcp` sends no CORS headers in staging or production,
 * and never allows credentials, so a web page cannot use it (D-AIMCP-28).
 */
function localInspectorOrigin(c: McpContext): string | null {
  const origin = c.req.header("origin");
  if (c.env.ENVIRONMENT !== "local" || !origin) return null;
  return /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin) ? origin : null;
}

export const mcpRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

mcpRoutes.use("*", async (c, next) => {
  const origin = localInspectorOrigin(c);
  if (origin && c.req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, GET, DELETE",
        "Access-Control-Allow-Headers":
          "Authorization, Content-Type, Accept, Last-Event-ID, Mcp-Session-Id, Mcp-Protocol-Version, Mcp-Method, Mcp-Name",
        Vary: "Origin",
      },
    });
  }
  await next();
  if (origin) {
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Vary", "Origin");
  }
  // Coaching data: no proxy or browser may keep a copy.
  c.header("Cache-Control", "no-store");
});

async function serveMcp(c: McpContext): Promise<Response> {
  const db = createDb(c.env.DB);
  // The real clock: a pinned demo NOW must not keep an expired token alive.
  const auth = await authenticateMcp(c.env, db, c.req.header("authorization") ?? null, new Date().toISOString());
  if (auth.kind === "unavailable") return fail(c, 404, "NOT_FOUND", "Route not found.");
  if (auth.kind === "unauthenticated") {
    c.header("WWW-Authenticate", 'Bearer realm="FitBud"');
    return fail(
      c,
      401,
      "UNAUTHENTICATED",
      "This connection is not valid. Create a new one in FitBud under Settings, AI connections.",
    );
  }
  const { caller } = auth;
  c.set("actor", caller.actor);

  const limit = await consumeMcpRateLimit(db, {
    trainerUserId: caller.actor.userId,
    buckets: mcpCallBuckets({ tokenId: caller.token.id, trainerUserId: caller.actor.userId }),
  });
  if (!limit.allowed) {
    if (limit.firstRefusal) {
      await recordMcpAudit(db, caller, {
        toolName: UNKNOWN_TOOL,
        relationshipId: null,
        outcome: "rate_limited",
      });
    }
    c.header("Retry-After", String(limit.retryAfterSeconds));
    return fail(c, 429, "RATE_LIMITED", "Too many requests from this connection. Try again in a minute.");
  }

  if (c.req.method !== "POST") {
    c.header("Allow", "POST");
    return fail(c, 405, "METHOD_NOT_ALLOWED", "This address accepts POST requests from an AI app.");
  }
  return serveMessage(c, db, caller);
}

async function serveMessage(
  c: McpContext,
  db: ReturnType<typeof createDb>,
  caller: McpCaller,
): Promise<Response> {
  const text = await readBody(c.req.raw);
  if (text === null) return fail(c, 413, "PAYLOAD_TOO_LARGE", "This request is too large.");
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return rpcError(c, 400, JSON_RPC.parseError, "Parse error");
  }
  // One request, one message: a batch would carry many calls past the rate limit.
  if (typeof message !== "object" || message === null || Array.isArray(message)) {
    return rpcError(c, 400, JSON_RPC.invalidRequest, "Send one JSON-RPC message per request");
  }
  const { method, id, params } = message as {
    method?: unknown;
    id?: unknown;
    params?: { name?: unknown };
  };
  if (typeof method === "string" && STREAMING_METHODS.has(method)) {
    return rpcError(c, 404, JSON_RPC.methodNotFound, "Method not found", id ?? null);
  }

  const rest = createMcpRest(c, db, caller.actor);
  const log = { audited: false };
  const requestId = c.get("requestId");
  const report = (error: Error) => logMcpFailure("mcp.protocol_error", { caller, requestId, error });
  // Loaded here and not at the top: the MCP library and zod 4 take tens of
  // milliseconds to start, which every cold start of the whole API would pay,
  // also while the feature is off (D-AIMCP-29).
  const { fetchMcpMessage, findMcpTool, findMcpToolName } = await import("./server.js");
  const { runTool, toolAllowedForCaller } = await import("./tool.js");

  // Hidden tools stay off tools/list but a call by name still gets a static
  // refusal and an audit row (D-AIMCPV2-4).
  if (method === "tools/call" && typeof params?.name === "string") {
    const tool = findMcpTool(params.name);
    if (tool && !toolAllowedForCaller(tool, caller)) {
      const result = await runTool(
        tool,
        ((params as { arguments?: Record<string, unknown> }).arguments ?? {}) as Record<
          string,
          unknown
        >,
        { db, caller, rest, requestId, log },
      );
      await rest.flush();
      return c.json({
        jsonrpc: "2.0",
        id: id ?? null,
        result: { content: result.content, isError: result.isError === true },
      });
    }
  }

  const response = await fetchMcpMessage(c.req.raw, message, report, { db, caller, rest, requestId, log });
  // Older clients get their answer as an event stream, and the tool runs while it
  // is read. Reading it here means the call, and its audit row, are finished
  // before anything is sent.
  const body = await response.text();

  if (method === "tools/call" && !log.audited) {
    // The SDK refused it first: no such tool, or arguments that do not fit.
    const name = findMcpToolName(params?.name) ?? UNKNOWN_TOOL;
    await recordMcpAudit(db, caller, { toolName: name, relationshipId: null, outcome: "error" });
  }
  await rest.flush();
  return new Response(body.length > 0 ? body : null, {
    status: response.status,
    headers: response.headers,
  });
}

const TAG = "AI connections";
const jsonRpcMessageSchema = z.object({ jsonrpc: z.literal("2.0") }).passthrough();
const errors = [
  { status: 404, description: "AI connections are switched off." },
  { status: 405, description: "Only POST carries messages. There is no event stream to open." },
  { status: 413, description: "The message is larger than 64 KB." },
  { status: 429, description: "Too many requests. Retry-After says how many seconds to wait." },
];

mcpRoutes.post(
  "/",
  operation({
    tag: TAG,
    summary: "Remote MCP endpoint for a trainer's own AI app",
    description:
      "Model Context Protocol over stateless Streamable HTTP: one JSON-RPC message in, one answer out. Tools read the token's trainer's own clients through the same rules as the REST API and can save a private note, an intervention note or mark an item noted.",
    security: "mcpToken",
    body: jsonRpcMessageSchema,
    response: jsonRpcMessageSchema,
    envelope: false,
    errors,
  }),
  serveMcp,
);
for (const method of ["get", "delete"] as const) {
  mcpRoutes[method](
    "/",
    operation({
      tag: TAG,
      summary: `Not supported (${method.toUpperCase()})`,
      description:
        "Part of the MCP transport that this server does not offer: it keeps no session and sends no events. Answers 405 once the token has been checked.",
      security: "mcpToken",
      response: jsonRpcMessageSchema,
      envelope: false,
      errors,
    }),
    serveMcp,
  );
}
