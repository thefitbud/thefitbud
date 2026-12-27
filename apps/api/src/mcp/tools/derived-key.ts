import { sha256Hex } from "../../lib/crypto.js";
import type { McpToolContext } from "../tool.js";

/**
 * AI apps retry without an Idempotency-Key, so the key is what was asked: the
 * same words for the same client on the same day are one record (D-AIMCP-19).
 */
export async function derivedKey(
  ctx: McpToolContext,
  tool: string,
  parts: unknown[],
): Promise<string> {
  const day = ctx.startedAt.slice(0, 10);
  return `mcp:${await sha256Hex(JSON.stringify([ctx.caller.token.id, tool, day, ...parts]))}`;
}

/** A record older than this call was already there, so this was a repeat. */
export const isRepeat = (ctx: McpToolContext, createdAt: string) => createdAt < ctx.startedAt;
