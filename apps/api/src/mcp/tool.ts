import type { ToolAnnotations } from "@modelcontextprotocol/server";
import type { McpCapabilityId, McpCapabilityLevel } from "@fitbud/contracts";
import { mcpLevelAtLeast } from "@fitbud/contracts";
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
  "Nothing was saved. This connection does not allow that action. Change the connection's access in FitBud under Settings, AI connections.";
export const WRITES_FLAG_OFF =
  "Nothing was saved. Writing through AI connections is switched off in this environment.";
export const CONFIRM_REQUIRED =
  "Nothing was changed. Show the trainer the exact action first, then call again with confirm set to true.";
const TRY_AGAIN = "Something went wrong on FitBud's side. Try again in a moment.";
export const GRANT_DENIED =
  "This connection cannot use that tool. Change its access in FitBud under Settings, AI connections.";

const REST_MESSAGES: Record<string, McpToolError> = {
  RELATIONSHIP_ENDED: new McpToolError(CLIENT_ENDED, "denied"),
  INVALID_CURSOR: new McpToolError("That page marker is no longer valid. Call the tool again without a cursor."),
  DATABASE_BUSY: new McpToolError("FitBud is busy for a moment. Try again shortly."),
  PLAN_VERSION_IMMUTABLE: new McpToolError(
    "Nothing was changed. That plan version is published and cannot be edited. Create a new draft instead.",
    "denied",
  ),
  PLAN_VERSION_CONFLICT: new McpToolError(
    "Nothing was changed. Someone else updated this draft. Load it again and retry.",
    "denied",
  ),
  GLOBAL_TEMPLATE_IMMUTABLE: new McpToolError(
    "Nothing was changed. Global templates cannot be edited. Fork one into your own library first.",
    "denied",
  ),
  CONFIGURATION_INCOMPLETE: new McpToolError(
    "Nothing was activated. Some coaching setup sections are still incomplete.",
    "denied",
  ),
  CONFIGURATION_NOT_FOUND: new McpToolError(
    "Nothing was activated. Save a coaching configuration draft first.",
    "denied",
  ),
  RELATIONSHIP_NOT_READY: new McpToolError(
    "Nothing was changed. This client is not ready for that coaching step yet.",
    "denied",
  ),
  CONFIGURATION_NOT_EDITABLE: new McpToolError(
    "Nothing was changed. An active coaching configuration cannot be overwritten this way.",
    "denied",
  ),
  CONFIGURATION_VERSION_CONFLICT: new McpToolError(
    "Nothing was changed. Someone else updated this configuration. Load it again and retry.",
    "denied",
  ),
  INVALID_TRANSITION: new McpToolError(
    "Nothing was changed. That item is not in a state that allows this action.",
    "denied",
  ),
  INVITE_PENDING: new McpToolError(
    "A pending invite already exists for that person. Reissue it if you need a new link.",
    "denied",
  ),
  RECIPIENT_UNAVAILABLE: new McpToolError(
    "Nothing was sent. That person cannot be invited right now.",
    "denied",
  ),
  CLIENT_ENDED: new McpToolError(CLIENT_ENDED, "denied"),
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
  /** @deprecated Prefer capability + minLevel. Kept for v1 write annotations. */
  access: "read" | "write";
  /** Capability area this tool belongs to. Omit only for `whoami`. */
  capability?: McpCapabilityId;
  /** Minimum grant level. Default `read`. */
  minLevel: McpCapabilityLevel;
  /**
   * Extra capability that also unlocks this tool at minLevel (e.g. onboarding
   * summary listed for clients_activity OR onboarding).
   */
  altCapability?: McpCapabilityId;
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
  capability?: McpCapabilityId;
  minLevel?: McpCapabilityLevel;
  altCapability?: McpCapabilityId;
  run(ctx: McpToolContext, args: z.infer<z.ZodObject<Shape>>): Promise<unknown>;
}): McpToolDefinition {
  const minLevel = tool.minLevel ?? (tool.access === "write" ? "draft" : "read");
  return {
    ...tool,
    minLevel,
    input: z.strictObject(tool.input) as unknown as z.ZodObject,
    annotations: {
      title: tool.title,
      readOnlyHint: tool.access === "read",
      // Writes only ever add or advance state: nothing the connection can do deletes.
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    run: tool.run as unknown as McpToolDefinition["run"],
  };
}

/** Whether this token's grants (and write flag) allow listing or calling the tool. */
export function toolAllowedForCaller(tool: McpToolDefinition, caller: McpCaller): boolean {
  if (!tool.capability) return true;
  const caps = caller.token.capabilities;
  const granted =
    mcpLevelAtLeast(caps[tool.capability], tool.minLevel) ||
    (tool.altCapability != null && mcpLevelAtLeast(caps[tool.altCapability], tool.minLevel));
  if (!granted) return false;
  if ((tool.minLevel === "draft" || tool.minLevel === "write") && !caller.writesEnabled) {
    return false;
  }
  return true;
}

export type McpToolResult = { content: Array<{ type: "text"; text: string }>; isError?: true };

export type McpCallLog = { audited: boolean };

/**
 * Runs one tool call: grant check, then the tool, then masking, then one audit row.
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
    if (!toolAllowedForCaller(tool, caller)) {
      if (
        tool.capability &&
        (tool.minLevel === "draft" || tool.minLevel === "write") &&
        mcpLevelAtLeast(caller.token.capabilities[tool.capability], tool.minLevel) &&
        !caller.writesEnabled
      ) {
        throw new McpToolError(WRITES_FLAG_OFF, "denied");
      }
      throw new McpToolError(GRANT_DENIED, "denied");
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
