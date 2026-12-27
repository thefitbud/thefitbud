import type { ToolAnnotations } from "@modelcontextprotocol/server";
import { z } from "zod4";
import type { Db } from "../db/client.js";
import { nowIso } from "../lib/crypto.js";
import { recordMcpAudit, type McpAuditOutcome } from "./audit.js";
import type { McpCaller } from "./auth.js";
import { loadClientRoster, type McpClient, type McpClientRoster } from "./clients.js";
import { McpRestError, type McpRest } from "./dispatch.js";
import { logMcpFailure } from "./log.js";
import { maskPayload } from "./pii.js";

/** A refusal the trainer may read. Only ever built from fixed sentences. */
export class McpToolError extends Error {
  constructor(
    message: string,
    readonly outcome: Extract<McpAuditOutcome, "denied" | "error"> = "error",
  ) {
    super(message);
    this.name = "McpToolError";
  }
}

export const CLIENT_NOT_FOUND = "Client not found.";
export const CLIENT_ENDED =
  "Coaching with this client has ended, so nothing was saved. Ended clients are read-only.";
export const WRITE_SCOPE_REQUIRED =
  "Nothing was saved. This connection can only read. To save notes, the trainer needs a new connection with \"Read and notes\" access, created in FitBud under Settings, AI connections.";
const TRY_AGAIN = "Something went wrong on FitBud's side. Try again in a moment.";

const REST_MESSAGES: Record<string, McpToolError> = {
  RELATIONSHIP_ENDED: new McpToolError(CLIENT_ENDED, "denied"),
  INVALID_CURSOR: new McpToolError("That page marker is no longer valid. Call the tool again without a cursor."),
  DATABASE_BUSY: new McpToolError("FitBud is busy for a moment. Try again shortly."),
};

/** Turns a REST refusal into a fixed sentence. Its own text never leaves here. */
function fromRestError(error: McpRestError): McpToolError {
  const known = REST_MESSAGES[error.code];
  if (known) return known;
  if (error.status === 403 || error.status === 404) return new McpToolError(CLIENT_NOT_FOUND, "denied");
  if (error.status === 400 || error.status === 422) {
    return new McpToolError("FitBud could not use those filters. Check them against the tool's description and try again.");
  }
  return new McpToolError(TRY_AGAIN);
}

export type McpToolContext = {
  db: Db;
  caller: McpCaller;
  rest: McpRest;
  /** When this call started; a record older than this was already there. */
  startedAt: string;
  roster(): Promise<McpClientRoster>;
  /** The trainer's own client, or "Client not found.", before anything else runs. */
  client(relationshipId: string): Promise<McpClient>;
};

export type McpToolDefinition = {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject;
  access: "read" | "write";
  annotations: ToolAnnotations;
  run(ctx: McpToolContext, args: Record<string, unknown>): Promise<unknown>;
};

/** Unknown arguments are refused, so a model never believes one was obeyed. */
export function defineTool<Shape extends z.ZodRawShape>(tool: {
  name: string;
  title: string;
  description: string;
  input: Shape;
  access: "read" | "write";
  run(ctx: McpToolContext, args: z.infer<z.ZodObject<Shape>>): Promise<unknown>;
}): McpToolDefinition {
  return {
    ...tool,
    input: z.strictObject(tool.input) as unknown as z.ZodObject,
    annotations: {
      title: tool.title,
      readOnlyHint: tool.access === "read",
      // Writes only ever add: nothing the connection can do edits or removes.
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    run: tool.run as unknown as McpToolDefinition["run"],
  };
}

export type McpToolResult = { content: Array<{ type: "text"; text: string }>; isError?: true };

export type McpCallLog = { audited: boolean };

/**
 * Runs one tool call: scope, then the tool, then masking, then one audit row.
 * It never throws, because the SDK would put the error's own text in the reply.
 */
export async function runTool(
  tool: McpToolDefinition,
  args: Record<string, unknown>,
  deps: { db: Db; caller: McpCaller; rest: McpRest; requestId: string; log: McpCallLog },
): Promise<McpToolResult> {
  const { db, caller, rest } = deps;
  let relationshipId: string | null = null;
  let roster: Promise<McpClientRoster> | null = null;
  const loadRoster = () => (roster ??= loadClientRoster(db, caller.actor.userId));
  const ctx: McpToolContext = {
    db,
    caller,
    rest,
    startedAt: nowIso(),
    roster: loadRoster,
    client: async (id) => {
      const client = (await loadRoster()).get(id.toLowerCase());
      if (!client) throw new McpToolError(CLIENT_NOT_FOUND, "denied");
      relationshipId = client.relationshipId;
      return client;
    },
  };

  let outcome: McpAuditOutcome = "ok";
  let result: McpToolResult;
  try {
    if (tool.access === "write" && caller.token.scopes !== "read_write") {
      throw new McpToolError(WRITE_SCOPE_REQUIRED, "denied");
    }
    const payload = await tool.run(ctx, args);
    result = { content: [{ type: "text", text: JSON.stringify(maskPayload(payload)) }] };
  } catch (error) {
    const known =
      error instanceof McpToolError
        ? error
        : error instanceof McpRestError
          ? fromRestError(error)
          : new McpToolError(TRY_AGAIN);
    if (!(error instanceof McpToolError)) {
      logMcpFailure("mcp.tool_failed", { caller, requestId: deps.requestId, toolName: tool.name, error });
    }
    outcome = known.outcome;
    result = { content: [{ type: "text", text: known.message }], isError: true };
  }
  deps.log.audited = true;
  await recordMcpAudit(db, caller, { toolName: tool.name, relationshipId, outcome });
  return result;
}
