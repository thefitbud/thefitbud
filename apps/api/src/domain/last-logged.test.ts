import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attentionGroupsResponseSchema,
  clientDirectoryListResponseSchema,
} from "@fitbud/contracts";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { DEMO_PASSWORD_PLAINTEXT } from "../seed/demo/spec.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import type { Env } from "../types.js";

/** `lastLoggedOn` on the client directory and the grouped attention feed. */
const SEED = "2026-10-26T00:30:00.000Z";
const TRAINER = "rahul.coach@demo.fitbud.test";

function testEnv(): Env {
  return {
    DB: {
      prepare() {
        throw new Error("D1 should not be used when test DB override is set");
      },
    } as unknown as D1Database,
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    ENVIRONMENT: "local",
    EMAIL_PROVIDER: "dev_sink",
  };
}

describe("lastLoggedOn", () => {
  let handle: MemoryDbHandle;
  let headers: Record<string, string>;
  const q = (sql: string) => handle.sqlite.exec(sql)[0]?.values ?? [];
  const exec = (sql: string) => handle.sqlite.exec(sql);

  beforeAll(async () => {
    await prepareDemoSeededDb(SEED);
  }, 120_000);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(SEED));
    handle = await createDemoSeededDb(SEED);
    setTestDbOverride(handle.db);
    const login = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: TRAINER, password: DEMO_PASSWORD_PLAINTEXT }),
      },
      testEnv(),
    );
    const { data } = (await login.json()) as { data: { token: string } };
    headers = { Authorization: `Bearer ${data.token}`, "x-fitbud-role": "trainer" };
  });

  afterEach(() => {
    vi.useRealTimers();
    setTestDbOverride(null);
    handle.close();
  });

  const relationshipOf = (email: string) =>
    String(
      q(`select r.id from coaching_relationships r
         join user_identities i on i.user_id = r.trainee_user_id where i.email = '${email}'`)[0]![0],
    );

  async function directory() {
    const res = await app.request("/clients?limit=50", { headers }, testEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown };
    return clientDirectoryListResponseSchema.parse(body.data).items;
  }

  async function groups() {
    const res = await app.request(
      "/exceptions/attention?groupBy=relationship&limit=50",
      { headers },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown };
    return attentionGroupsResponseSchema.parse(body.data);
  }

  function clearLogs(rel: string) {
    exec(`delete from measurements where coaching_relationship_id = '${rel}' and checkin_id is not null`);
    exec(`delete from checkin_reviews where coaching_relationship_id = '${rel}'`);
    exec(`update checkins set record_status = 'draft', submitted_at = null where coaching_relationship_id = '${rel}'`);
    exec(`delete from meal_compliance where coaching_relationship_id = '${rel}'`);
    const executions = `select id from workout_executions where coaching_relationship_id = '${rel}'`;
    exec(`delete from set_executions where exercise_execution_id in (select id from exercise_executions where workout_execution_id in (${executions}))`);
    exec(`delete from exercise_executions where workout_execution_id in (${executions})`);
    exec(`delete from workout_executions where coaching_relationship_id = '${rel}'`);
  }

  async function valueFor(rel: string) {
    const row = (await directory()).find((item) => item.relationshipId === rel);
    return row?.lastLoggedOn;
  }

  it("is null for a client who never logged, on the list and in attention", async () => {
    const rel = relationshipOf("farhan.paused@demo.fitbud.test");
    clearLogs(rel);
    expect(await valueFor(rel)).toBeNull();
    const feed = await groups();
    for (const list of [feed.groups, feed.needsYou]) {
      expect(list.find((group) => group.relationshipId === rel)?.lastLoggedOn).toBeNull();
    }
  });

  it("is the latest day of a meal the client logged or skipped, not one the coach entered", async () => {
    const rel = relationshipOf("farhan.paused@demo.fitbud.test");
    clearLogs(rel);
    const trainee = String(q(`select trainee_user_id from coaching_relationships where id = '${rel}'`)[0]![0]);
    const log = (localDate: string, outcome: string, by: string) => {
      const [id, plan] = q(
        `select id, plan_version_id from meal_assignments where coaching_relationship_id = '${rel}' and local_date = '${localDate}' limit 1`,
      )[0]!;
      exec(
        `insert into meal_compliance (id, assignment_id, coaching_relationship_id, plan_version_id, trainee_user_id, outcome, record_version, logged_at, local_date, photo_required, logged_late, logged_after_resolve, logged_by_role, created_at, updated_at)
         values ('${crypto.randomUUID()}', '${String(id)}', '${rel}', '${String(plan)}', '${trainee}', '${outcome}', 0, '${SEED}', '${localDate}', 0, 0, 0, '${by}', '${SEED}', '${SEED}')`,
      );
    };
    log("2026-10-20", "confirmed", "trainee");
    log("2026-10-22", "skipped", "trainee");
    log("2026-10-24", "confirmed", "coach");

    expect(await valueFor(rel)).toBe("2026-10-22");
    expect((await groups()).groups.find((g) => g.relationshipId === rel)?.lastLoggedOn).toBe("2026-10-22");
  });

  it("counts a submitted check-in and a workout, but not a draft", async () => {
    const rel = relationshipOf("rohan.slipping@demo.fitbud.test");
    clearLogs(rel);
    expect(await valueFor(rel)).toBeNull();
    const checkinDate = String(
      q(`select max(local_date) from checkins where coaching_relationship_id = '${rel}' and local_date <= '2026-10-26'`)[0]![0],
    );
    exec(
      `update checkins set record_status = 'submitted', submitted_at = '${SEED}' where coaching_relationship_id = '${rel}' and local_date = '${checkinDate}'`,
    );
    expect(await valueFor(rel)).toBe(checkinDate);

    // A later workout the client skipped moves it on.
    const [assignment, plan, localDate] = q(
      `select id, plan_version_id, local_date from workout_assignments
       where coaching_relationship_id = '${rel}' and local_date > '${checkinDate}' order by local_date limit 1`,
    )[0]!;
    exec(
      `insert into workout_executions (id, assignment_id, coaching_relationship_id, plan_version_id, trainee_user_id, status, record_version, started_at, require_session_rpe, logged_late, logged_by_role, created_at, updated_at)
       select '${crypto.randomUUID()}', '${String(assignment)}', '${rel}', '${String(plan)}', trainee_user_id, 'skipped', 0, '${SEED}', 0, 0, 'trainee', '${SEED}', '${SEED}'
       from coaching_relationships where id = '${rel}'`,
    );
    expect(await valueFor(rel)).toBe(String(localDate));
  });

  it("is kept on ended rows and null on invited rows", async () => {
    const rel = relationshipOf("rohan.slipping@demo.fitbud.test");
    const before = await valueFor(rel);
    expect(before).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    exec(`update coaching_relationships set status = 'ended', ended_at = '${SEED}' where id = '${rel}'`);
    const items = await directory();
    expect(items.find((item) => item.relationshipId === rel)?.lastLoggedOn).toBe(before);
    const invited = items.filter((item) => item.status === "invited");
    expect(invited.length).toBeGreaterThan(0);
    for (const item of invited) expect(item.lastLoggedOn).toBeNull();
  });
});
