import type { Db } from "../db/client.js";

/**
 * AI-MCP-4: fixed-window counters in `trainer_mcp_rate_limits` (D-AIMCP-23).
 *
 * One D1 round trip. Buckets are counted in order, and each one only if every
 * bucket before it still had room, so a single runaway connection cannot use up
 * the trainer's shared allowance. A bucket stops being written once it is over
 * its limit: a client that keeps hammering costs reads, not writes.
 */

export type McpRateBucket = { key: string; limit: number; windowMs: number };

export type McpRateLimitResult =
  | { allowed: true }
  | {
      allowed: false;
      /** True for the first refusal of the window, the only one worth recording. */
      firstRefusal: boolean;
      retryAfterSeconds: number;
    };

export const MCP_TOKEN_LIMIT_PER_MINUTE = 60;
export const MCP_TRAINER_LIMIT_PER_MINUTE = 300;
export const MCP_MINT_LIMIT_PER_HOUR = 10;

const MINUTE_MS = 60_000;

export function mcpCallBuckets(input: { tokenId: string; trainerUserId: string }): McpRateBucket[] {
  return [
    { key: `token:${input.tokenId}`, limit: MCP_TOKEN_LIMIT_PER_MINUTE, windowMs: MINUTE_MS },
    {
      key: `trainer:${input.trainerUserId}`,
      limit: MCP_TRAINER_LIMIT_PER_MINUTE,
      windowMs: MINUTE_MS,
    },
  ];
}

export function mcpMintBuckets(trainerUserId: string): McpRateBucket[] {
  return [{ key: `mint:${trainerUserId}`, limit: MCP_MINT_LIMIT_PER_HOUR, windowMs: 60 * MINUTE_MS }];
}

function windowStartIso(now: number, windowMs: number): string {
  return new Date(Math.floor(now / windowMs) * windowMs).toISOString();
}

export async function consumeMcpRateLimit(
  db: Db,
  input: { trainerUserId: string; buckets: McpRateBucket[]; now?: number },
): Promise<McpRateLimitResult> {
  // The real clock, not `nowIso()`: a demo run with a pinned NOW must not sit in
  // one window for ever.
  const now = input.now ?? Date.now();
  const client = (db as Db & { $client: D1Database }).$client;
  const starts = input.buckets.map((bucket) => windowStartIso(now, bucket.windowMs));

  const results = await client.batch<{ count: number }>(
    input.buckets.map((bucket, index) => {
      const earlier = input.buckets.slice(0, index);
      const guards = earlier
        .map(
          () =>
            " AND NOT EXISTS (SELECT 1 FROM trainer_mcp_rate_limits WHERE bucket_key = ? AND window_start = ? AND count > ?)",
        )
        .join("");
      return client
        .prepare(
          `INSERT INTO trainer_mcp_rate_limits (bucket_key, trainer_user_id, window_start, count)
           SELECT ?, ?, ?, 1 WHERE true${guards}
           ON CONFLICT (bucket_key) DO UPDATE SET
             count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END,
             window_start = excluded.window_start
           WHERE window_start <> excluded.window_start OR count <= ?
           RETURNING count`,
        )
        .bind(
          bucket.key,
          input.trainerUserId,
          starts[index],
          ...earlier.flatMap((item, i) => [item.key, starts[i], item.limit]),
          bucket.limit,
        );
    }),
  );

  for (const [index, bucket] of input.buckets.entries()) {
    const count = results[index]?.results?.[0]?.count;
    if (count !== undefined && count <= bucket.limit) continue;
    const windowEnd = Date.parse(starts[index]!) + bucket.windowMs;
    return {
      allowed: false,
      firstRefusal: count !== undefined,
      retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - now) / 1000)),
    };
  }
  return { allowed: true };
}
