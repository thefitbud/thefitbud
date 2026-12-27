import { addDaysIso, sha256Hex } from "../../lib/crypto.js";
import { findIdempotencyRecord, saveIdempotencyRecord } from "../../lib/idempotency.js";
import { McpToolError, type McpToolContext } from "../tool.js";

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

const MAX_REPEATS = 5;

/**
 * Runs a write that takes several REST calls once per day for the same request.
 * REST keys alone do not cover these: the second call of a retry would meet the
 * version the first attempt already moved on. `ref` holds ids
 * and outcomes, and for an invite the link that REST already keeps in the same table.
 *
 * `stored` returns null when the trainer has since removed what was made, and
 * the write then runs again. A null `ref` records nothing, so a repeat
 * runs again.
 */
export async function onceToday<Ref extends Record<string, string>, T>(
  ctx: McpToolContext,
  tool: string,
  parts: unknown[],
  steps: {
    stored(ref: Ref): Promise<T | null>;
    run(key: string): Promise<{ ref: Ref | null; value: T }>;
  },
): Promise<{ value: T; repeat: boolean }> {
  const asked = [...parts];
  const actorUserId = ctx.caller.actor.userId;
  const operation = `mcp.${tool}`;
  for (let attempt = 0; attempt < MAX_REPEATS; attempt += 1) {
    const idempotencyKey = await derivedKey(ctx, tool, asked);
    const prior = await findIdempotencyRecord(ctx.db, { actorUserId, operation, idempotencyKey });
    if (!prior) {
      const { ref, value } = await steps.run(idempotencyKey);
      if (ref) {
        await saveIdempotencyRecord(ctx.db, {
          actorUserId,
          operation,
          idempotencyKey,
          requestFingerprint: idempotencyKey,
          responseStatus: 200,
          responseBody: ref,
          expiresAt: addDaysIso(2),
        });
      }
      return { value, repeat: false };
    }
    const value = await steps.stored(JSON.parse(prior.responseBody) as Ref);
    if (value !== null) return { value, repeat: true };
    asked.push(prior.responseBody);
  }
  throw new McpToolError("Nothing was saved. This was removed several times today; do it in FitBud instead.");
}
