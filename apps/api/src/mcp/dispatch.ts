import type { Hono } from "hono";
import { scheduleExceptionEvaluations } from "../domain/exceptions.js";
import type { Db } from "../db/client.js";
import type { AppContext } from "../lib/envelope.js";
import { bindInternalRequest } from "../middleware/auth.js";
import type { ActorContext, Env, Variables } from "../types.js";

type AppType = Hono<{ Bindings: Env; Variables: Variables }>;

/**
 * D-AIMCP-14 / D-AIMCPV2-15: tools read and write through the same route handlers
 * as the app, inside this Worker, as the token's trainer. The list below is
 * everything an AI connection can reach; anything else throws before a handler
 * runs. Adding a writing route here is a product decision, not a refactor.
 */
const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const route = (path: string) => new RegExp(`^${path.replaceAll(":id", ID)}$`, "i");

export const MCP_READ_ROUTES: readonly RegExp[] = [
  route("/exceptions/attention"),
  route("/exceptions/:id"),
  route("/exceptions/relationships/:id"),
  route("/exceptions/relationships/:id/interventions"),
  route("/coach-asks"),
  route("/clients"),
  route("/workspaces/relationships/:id"),
  route("/workspaces/relationships/:id/week"),
  route("/workspaces/relationships/:id/activity"),
  route("/activity/feed"),
  route("/history/relationships/:id"),
  route("/notifications/relationships/:id/responsiveness"),
  route("/checkins/inbox"),
  route("/checkins/relationships/:id"),
  route("/checkins/relationships/:id/notes"),
  route("/checkins/:id/review-context"),
  route("/progress/relationships/:id"),
  route("/progress/relationships/:id/metrics"),
  route("/plans/relationships/:id"),
  route("/plans/relationships/:id/effective"),
  route("/plans/:id"),
  route("/plans/:id/versions/:id"),
  route("/plans/:id/versions/:id/diff"),
  route("/plans/:id/versions/:id/consistency"),
  route("/onboarding/relationships/:id"),
  route("/onboarding/forms/current"),
  route("/libraries/exercises"),
  route("/libraries/exercises/:id"),
  route("/libraries/exercises/:id/alternatives"),
  route("/libraries/foods"),
  route("/libraries/foods/:id"),
  route("/libraries/foods/custom-logged"),
  route("/templates"),
  route("/templates/:id"),
  route("/invitations"),
  route("/invitations/:id"),
  route("/configurations/relationships/:id"),
];

export const MCP_WRITE_ROUTES: readonly RegExp[] = [
  route("/checkins/relationships/:id/notes"),
  route("/exceptions/:id/acknowledge"),
  route("/exceptions/:id/resolve"),
  route("/exceptions/bulk/resolve"),
  route("/checkins/:id/review"),
  route("/libraries/exercises"),
  route("/libraries/exercises/:id"),
  route("/libraries/foods"),
  route("/libraries/foods/:id"),
  route("/templates"),
  route("/templates/from-plan-version"),
  route("/templates/:id"),
  route("/templates/:id/fork"),
  route("/plans/relationships/:id"),
  route("/plans/relationships/:id/from-template"),
  route("/plans/:id/versions"),
  route("/plans/:id/versions/:id"),
  route("/plans/:id/versions/:id/preview"),
  route("/plans/:id/versions/:id/publish"),
  route("/plans/:id/versions/:id/assign"),
  route("/plans/:id/versions/:id/consistency-acknowledgement"),
  route("/invitations"),
  route("/invitations/:id/reissue"),
  route("/onboarding/relationships/:id/review"),
  route("/configurations/relationships/:id/draft"),
  route("/configurations/relationships/:id/activate"),
  route("/coach-asks/:id/answer"),
  route("/notifications/relationships/:id/nudges"),
];

type McpMethod = "GET" | "POST" | "PUT";

export function isMcpRouteAllowed(method: McpMethod, path: string): boolean {
  if (method === "GET") return MCP_READ_ROUTES.some((pattern) => pattern.test(path));
  // POST and PUT share the write allow-list (D-AIMCPV2-15). PATCH/DELETE stay closed.
  return MCP_WRITE_ROUTES.some((pattern) => pattern.test(path));
}

/** A REST refusal, by status and code only; its text never reaches the AI app. */
export class McpRestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super("REST request refused");
    this.name = "McpRestError";
  }
}

export type McpQuery = Record<string, string | number | null | undefined>;

export type McpRest = {
  get<T>(path: string, query?: McpQuery): Promise<T>;
  post<T>(path: string, body: unknown, idempotencyKey?: string): Promise<T>;
  put<T>(path: string, body: unknown, idempotencyKey?: string): Promise<T>;
  /** Runs what the handlers asked to do after the response, as sync push does. */
  flush(): Promise<void>;
};

let boundApp: AppType | null = null;

/** The app is handed in at start-up; importing it here would be circular. */
export function bindMcpApp(app: AppType): void {
  boundApp = app;
}

export function createMcpRest(c: AppContext, db: Db, actor: ActorContext): McpRest {
  const internal = { actor, exceptionEvaluations: new Set<string>() };

  async function send<T>(
    method: McpMethod,
    path: string,
    init: { query?: McpQuery; body?: unknown; idempotencyKey?: string },
  ): Promise<T> {
    if (!boundApp) throw new Error("MCP app is not bound");
    if (!isMcpRouteAllowed(method, path)) throw new Error("Route is not open to MCP");
    const url = new URL(path, "http://localhost");
    for (const [key, value] of Object.entries(init.query ?? {})) {
      if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = {
      "x-fitbud-role": "trainer",
      "x-request-id": c.get("requestId"),
    };
    if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    const request = new Request(url, {
      method,
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    bindInternalRequest(request, internal);
    let executionCtx: Parameters<AppType["fetch"]>[2];
    try {
      executionCtx = c.executionCtx;
    } catch {
      executionCtx = undefined; // no execution context outside Workers (tests)
    }
    const response = await boundApp.fetch(request, c.env, executionCtx);
    const json = (await response.json().catch(() => null)) as {
      data?: T;
      error?: { code?: string };
    } | null;
    if (!response.ok || !json || json.data === undefined) {
      throw new McpRestError(response.ok ? 502 : response.status, json?.error?.code ?? "UNKNOWN_ERROR");
    }
    return json.data;
  }

  return {
    get: (path, query) => send("GET", path, { query }),
    post: (path, body, idempotencyKey) => send("POST", path, { body, idempotencyKey }),
    put: (path, body, idempotencyKey) => send("PUT", path, { body, idempotencyKey }),
    flush: async () => {
      const ids = [...internal.exceptionEvaluations];
      internal.exceptionEvaluations.clear();
      await scheduleExceptionEvaluations(c, db, ids);
    },
  };
}
