import { writeStructuredLog } from "../lib/log.js";
import type { McpCaller } from "./auth.js";
import { McpRestError } from "./dispatch.js";

/** Name, status and code only: an error's text can quote a client's words. */
export function logMcpFailure(
  message: string,
  input: { caller: McpCaller; requestId: string; toolName?: string; error: unknown },
): void {
  const rest = input.error instanceof McpRestError ? input.error : null;
  writeStructuredLog({
    level: rest && rest.status < 500 ? "warn" : "error",
    message,
    operation: input.toolName ? `mcp.${input.toolName}` : "mcp",
    requestId: input.requestId,
    actorUserId: input.caller.actor.userId,
    surface: "mcp",
    ...(rest ? { status: rest.status, errorCode: rest.code } : {}),
    errorName: input.error instanceof Error ? input.error.name : "Error",
  });
}
