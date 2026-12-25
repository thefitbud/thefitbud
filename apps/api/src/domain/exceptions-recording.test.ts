import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { evaluateRelationshipExceptions, listAttentionExceptionsForTrainer } from "./exceptions.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";

/**
 * D-WEB-8: everything is recorded, except that "meal not logged" pauses for a
 * client with ten open, unnoted ones who has logged nothing for the look-back
 * window. Run on Farhan, the demo client who has stopped logging.
 */
const SEED = "2026-10-26T00:30:00.000Z";
const NEXT_DAY = "2026-10-27T14:00:00.000Z";

describe("exception recording (D-WEB-8)", () => {
  let handle: MemoryDbHandle;
  let rel: string;
  let trainerId: string;
  const q = (sql: string) => handle.sqlite.exec(sql)[0]?.values ?? [];
  const exec = (sql: string) => handle.sqlite.exec(sql);

  beforeAll(async () => {
    await prepareDemoSeededDb(SEED);
  }, 120_000);

  beforeEach(async () => {
    handle = await createDemoSeededDb(SEED);
    const row = q(
      `select r.id, r.trainer_user_id from coaching_relationships r
       join user_identities i on i.user_id = r.trainee_user_id
       where i.email = 'farhan.paused@demo.fitbud.test'`,
    )[0]!;
    rel = String(row[0]);
    trainerId = String(row[1]);
  });

  afterEach(() => handle.close());

  const openCount = (type: string) =>
    Number(
      q(`select count(*) from exceptions where coaching_relationship_id = '${rel}'
         and type = '${type}' and status in ('detected', 'active', 'acknowledged')`)[0]![0],
    );

  const run = async (now: string) => {
    const result = await evaluateRelationshipExceptions(handle.db, rel, now);
    const types: Record<string, number> = {};
    for (const item of result.exceptions) types[item.type] = (types[item.type] ?? 0) + 1;
    return types;
  };

  /** A log for the client's earliest unlogged meal on a date. */
  function logMeal(localDate: string, outcome: "confirmed" | "skipped", by: "trainee" | "coach" = "trainee") {
    const [id, planVersionId, at] = q(
      `select a.id, a.plan_version_id, a.window_starts_at from meal_assignments a
       left join meal_compliance c on c.assignment_id = a.id
       where a.coaching_relationship_id = '${rel}' and a.local_date = '${localDate}'
         and a.schedule_status = 'scheduled' and c.id is null
       order by a.window_starts_at limit 1`,
    )[0]!;
    const trainee = q(`select trainee_user_id from coaching_relationships where id = '${rel}'`)[0]![0];
    exec(
      `insert into meal_compliance (id, assignment_id, coaching_relationship_id, plan_version_id, trainee_user_id, outcome, record_version, logged_at, local_date, photo_required, logged_late, logged_after_resolve, logged_by_role, created_at, updated_at)
       values ('${crypto.randomUUID()}', '${String(id)}', '${rel}', '${String(planVersionId)}', '${String(trainee)}', '${outcome}', 0, '${String(at)}', '${localDate}', 0, 0, 0, '${by}', '${String(at)}', '${String(at)}')`,
    );
    return String(id);
  }

  it("adds no more unlogged meals for a silent client at ten, but still records workouts and check-ins", async () => {
    expect(openCount("overdue_meal")).toBe(10);
    exec(
      `delete from exceptions where coaching_relationship_id = '${rel}' and type <> 'overdue_meal' and status = 'active'`,
    );

    // Still at the seed instant, so the overdue check-in is inside the window.
    const created = await run(SEED);

    expect(created.overdue_meal).toBeUndefined();
    expect(created.missed_workout).toBeGreaterThan(0);
    expect(created.overdue_checkin).toBeGreaterThan(0);
    expect(openCount("overdue_meal")).toBe(10);
  });

  it("records every closed meal of the window when fewer than ten are open, not only up to ten", async () => {
    exec(
      `delete from exceptions where id = (select id from exceptions where coaching_relationship_id = '${rel}' and type = 'overdue_meal' limit 1)`,
    );
    const created = await run(NEXT_DAY);
    expect(created.overdue_meal).toBeGreaterThan(1);
    expect(openCount("overdue_meal")).toBeGreaterThan(10);
  });

  it("does not count items the trainer has noted", async () => {
    exec(
      `update exceptions set status = 'acknowledged', acknowledged_at = '${SEED}'
       where id = (select id from exceptions where coaching_relationship_id = '${rel}' and type = 'overdue_meal' limit 1)`,
    );
    expect((await run(NEXT_DAY)).overdue_meal).toBeGreaterThan(0);
  });

  it.each(["confirmed", "skipped"] as const)(
    "records meals again once the client logs one (%s)",
    async (outcome) => {
      const loggedId = logMeal("2026-10-27", outcome);
      const created = await run(NEXT_DAY);
      expect(created.overdue_meal).toBeGreaterThan(0);
      if (outcome === "skipped") expect(created.skipped_meal).toBe(1);
      expect(
        q(`select count(*) from exceptions where source_entity_id = '${loggedId}' and type = 'overdue_meal'`)[0]![0],
      ).toBe(0);
    },
  );

  it("does not treat an entry the coach made as the client logging, and still records it", async () => {
    logMeal("2026-10-27", "skipped", "coach");
    const created = await run(NEXT_DAY);
    expect(created.skipped_meal).toBe(1);
    expect(created.overdue_meal).toBeUndefined();
  });

  it("ignores logs from before the look-back window", async () => {
    logMeal("2026-10-22", "confirmed");
    expect((await run(NEXT_DAY)).overdue_meal).toBeUndefined();
  });

  it("never resolves anything, however many are open", async () => {
    const before = q(`select id, status from exceptions where coaching_relationship_id = '${rel}' order by id`);
    logMeal("2026-10-27", "confirmed");
    await run(NEXT_DAY);
    for (const [id, status] of before) {
      expect(q(`select status from exceptions where id = '${String(id)}'`)[0]![0]).toBe(status);
    }
  });

  it("keeps every client in the grouped feed when one has a long list", async () => {
    const list = () =>
      listAttentionExceptionsForTrainer(handle.db, trainerId, 50, SEED, { groupByRelationship: true });
    const clients = new Set((await list()).map((item) => item.coachingRelationshipId));
    expect(clients.size).toBeGreaterThan(1);
    // 2,100 newer items on one client: more than the 2,000 rows the feed used to keep.
    exec(
      `with recursive n(i) as (select 1 union all select i + 1 from n where i < 2100)
       insert into exceptions (id, coaching_relationship_id, type, severity, status, rule_version, source_entity_type, source_entity_id, summary, detected_at, created_at, updated_at)
       select 'bulk-' || i, '${rel}', 'skipped_meal', 'attention', 'active', 'test', 'meal_assignment', 'bulk-source-' || i, 'Skipped meal', '2030-01-01T00:00:00.000Z', '${SEED}', '${SEED}' from n`,
    );
    const after = await list();
    expect(new Set(after.map((item) => item.coachingRelationshipId))).toEqual(clients);
    expect(after.filter((item) => item.coachingRelationshipId === rel).length).toBeGreaterThan(2100);
  });
});
