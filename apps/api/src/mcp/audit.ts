import type { Db } from "../db/client.js";
import { trainerMcpAudit } from "../db/schema.js";
import { createId, nowIso } from "../lib/crypto.js";
import { writeStructuredLog } from "../lib/log.js";
import type { McpCaller } from "./auth.js";

export type McpAuditOutcome = "ok" | "denied" | "error" | "rate_limited";

/**
 * One row per tool call: who, which connection, which tool, which client and how
 * it ended. Never arguments, note text or anything a client wrote (D-AIMCP-21).
 *
 * A failed audit write is logged and swallowed: the coaching write it describes
 * has already happened, and reporting an error would make the AI app repeat it.
 */
export async function recordMcpAudit(
  db: Db,
  caller: McpCaller,
  entry: { toolName: string; relationshipId: string | null; outcome: McpAuditOutcome },
): Promise<void> {
  try {
    await db.insert(trainerMcpAudit).values({
      id: createId(),
      trainerUserId: caller.actor.userId,
      tokenId: caller.token.id,
      toolName: entry.toolName,
      relationshipId: entry.relationshipId,
      outcome: entry.outcome,
      createdAt: nowIso(),
    });
  } catch (error) {
    writeStructuredLog({
      level: "error",
      message: "mcp.audit_failed",
      operation: "mcp.audit",
      actorUserId: caller.actor.userId,
      surface: "mcp",
      errorName: error instanceof Error ? error.name : "Error",
    });
  }
}
