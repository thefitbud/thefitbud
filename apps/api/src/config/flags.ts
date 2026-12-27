import { eq } from "drizzle-orm";
import { DEFAULT_FEATURE_FLAGS, type FeatureFlagKey, envFlagOverride } from "@fitbud/core";
import type { Db } from "../db/client";
import { featureFlags } from "../db/schema";
import type { Env } from "../types";

export type ResolvedFlags = Record<FeatureFlagKey, boolean>;

const cache = new WeakMap<Env, ResolvedFlags>();

export async function getFlags(env: Env, db: Db): Promise<ResolvedFlags> {
  const cached = cache.get(env);
  if (cached) {
    return cached;
  }

  const rows = await db.select().from(featureFlags);
  const resolved: ResolvedFlags = { ...DEFAULT_FEATURE_FLAGS };
  for (const row of rows) {
    const key = row.key as FeatureFlagKey;
    if (key in resolved) {
      resolved[key] = row.enabled;
    }
  }
  for (const key of Object.keys(resolved) as FeatureFlagKey[]) {
    const override = envFlagOverride(
      env as unknown as Record<string, string | undefined>,
      key,
    );
    if (override !== undefined) {
      resolved[key] = override;
    }
  }
  cache.set(env, resolved);
  return resolved;
}

/**
 * The stored value for one flag, or the environment override. `getFlags` caches
 * per isolate, which is fine for display; a kill switch must take effect on the
 * next request, so `trainer_mcp` is read through this (D-AIMCP-20).
 */
export function resolveFlagValue(
  env: Env,
  key: FeatureFlagKey,
  stored: boolean | null | undefined,
): boolean {
  return (
    envFlagOverride(env as unknown as Record<string, string | undefined>, key) ??
    stored ??
    DEFAULT_FEATURE_FLAGS[key]
  );
}

/** One uncached read of a single flag. */
export async function readFlagUncached(env: Env, db: Db, key: FeatureFlagKey): Promise<boolean> {
  const [row] = await db
    .select({ enabled: featureFlags.enabled })
    .from(featureFlags)
    .where(eq(featureFlags.key, key))
    .limit(1);
  return resolveFlagValue(env, key, row?.enabled);
}

export async function seedMissingFlags(db: Db, now: string): Promise<void> {
  for (const [key, enabled] of Object.entries(DEFAULT_FEATURE_FLAGS)) {
    await db
      .insert(featureFlags)
      .values({ key, enabled, updatedAt: now })
      .onConflictDoNothing();
  }
}
