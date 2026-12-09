import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { schema, setTestDbOverride } from "../db/client.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import {
  DEMO_TRAINEE,
  DEMO_TRAINER,
  describeTrips,
  installRoundTripCounter,
  loginHeaders,
  measureRequest,
  type RoundTripCounter,
} from "../test-support/query-count.js";
import { workspaceActivityListResponseSchema } from "@fitbud/contracts";

/**
 * TWL-10a: meal activity items carry what the Activity row shows (compliance
 * slice, planned kcal), from the same single list query, so the web needs no
 * `GET /meals/assignments/:id` per row.
 */
const SEED = "2026-10-26T00:30:00.000Z";
const NOW = "2026-10-27T09:00:00.000Z";

type Item = {
  id: string;
  title: string;
  state: string;
  compliance?: Record<string, unknown> | null;
  plannedEnergyKcal?: number;
};
type Assignment = {
  mealName: string;
  status: string;
  compliance: Record<string, unknown> | null;
  prescription: { items: Array<Record<string, unknown>> };
};

describe("meal activity embeds the row's meal data (TWL-10a)", () => {
  let handle: MemoryDbHandle;
  let counter: RoundTripCounter;
  let headers: Record<string, string>;
  let relationshipId: string;

  beforeAll(async () => {
    await prepareDemoSeededDb(SEED);
  }, 120_000);

  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(NOW));
    handle = await createDemoSeededDb(SEED);
    counter = installRoundTripCounter(handle);
    headers = await loginHeaders(DEMO_TRAINER, "trainer");
    const [rel] = await handle.db
      .select({ id: schema.coachingRelationships.id })
      .from(schema.coachingRelationships)
      .innerJoin(
        schema.userIdentities,
        eq(schema.userIdentities.userId, schema.coachingRelationships.traineeUserId),
      )
      .where(
        and(
          eq(schema.userIdentities.emailNorm, DEMO_TRAINEE),
          eq(schema.coachingRelationships.status, "active"),
        ),
      )
      .limit(1);
    if (!rel) throw new Error("demo seed has no relationship for the demo trainee");
    relationshipId = rel.id;
  });

  afterEach(() => {
    vi.useRealTimers();
    setTestDbOverride(null);
    handle.close();
  });

  const list = (limit: number) =>
    measureRequest(
      counter,
      `/workspaces/relationships/${relationshipId}/activity?type=meal&limit=${limit}`,
      { headers },
    );

  it("matches the per-assignment read for every field the row shows, in one list query", async () => {
    const run = await list(50);
    expect(run.status).toBe(200);
    const page = workspaceActivityListResponseSchema.parse(
      (run.body as { data: unknown }).data,
    );
    const items = page.items as Item[];
    expect(items.length).toBeGreaterThan(3);
    const logged = items.filter((item) => item.compliance);
    expect(logged.length).toBeGreaterThan(0);
    expect(items.some((item) => item.compliance === null)).toBe(true);

    for (const item of items) {
      const read = await measureRequest(counter, `/meals/assignments/${item.id}`, { headers });
      expect(read.status).toBe(200);
      const full = (read.body as { data: Assignment }).data;
      expect(item.title).toBe(full.mealName);
      expect(item.state).toBe(full.status);
      expect(item.plannedEnergyKcal).toBeGreaterThan(0);
      const c = full.compliance;
      if (!c) {
        expect(item.compliance).toBeNull();
        continue;
      }
      expect(item.compliance).toEqual({
        id: c.id,
        outcome: c.outcome,
        notes: c.notes,
        deviationKind: c.deviationKind,
        mediaAssetId: c.mediaAssetId,
        ...(c.loggedItems ? { loggedItems: c.loggedItems } : {}),
        ...(c.loggedTotals ? { loggedTotals: c.loggedTotals } : {}),
        lastEditedByRole: c.lastEditedByRole ?? null,
      });
      // Nothing beyond the row's slice leaks into the list.
      expect(item.compliance).not.toHaveProperty("traineeUserId");
      expect(item.compliance).not.toHaveProperty("planVersionId");
    }
  });

  it("is one batched read: round trips do not grow with the number of meal items", async () => {
    const one = await list(1);
    const many = await list(50);
    expect(one.status).toBe(200);
    expect(many.status).toBe(200);
    const n = (many.body as { data: { items: unknown[] } }).data.items.length;
    expect(n).toBeGreaterThan(5);
    expect(many.roundTrips, describeTrips(many.trips)).toBe(one.roundTrips);
  });

  it("does not show another trainer's client", async () => {
    const other = await loginHeaders("priya.coach@demo.fitbud.test", "trainer");
    const run = await measureRequest(
      counter,
      `/workspaces/relationships/${relationshipId}/activity?type=meal&limit=10`,
      { headers: other },
    );
    expect(run.status).toBe(404);
    expect(JSON.stringify(run.body)).not.toContain("compliance");
  });
});
