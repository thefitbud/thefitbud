import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  recentDaysResponseSchema,
  weekReadModelSchema,
  type RecentDaysItem,
} from "@fitbud/contracts";
import { addDaysToLocalDate } from "@fitbud/core";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { DEMO_PASSWORD_PLAINTEXT } from "../seed/demo/spec.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import type { Env } from "../types.js";

/** Home and the Clients list mark each client's last 7 days (D-WEB-18). */
const SEED = "2026-10-26T06:30:00.000Z";
const TRAINER = "rahul.coach@demo.fitbud.test";
const OTHER_TRAINER = "nova.coach@demo.fitbud.test";
const CLIENT = "rohan.slipping@demo.fitbud.test";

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

describe("GET /workspaces/recent-days", () => {
  let handle: MemoryDbHandle;
  const q = (sql: string) => handle.sqlite.exec(sql)[0]?.values ?? [];
  const idOf = (email: string) =>
    String(
      q(`select r.id from coaching_relationships r join user_identities i on i.user_id = r.trainee_user_id
         where i.email = '${email}'`)[0]![0],
    );

  beforeAll(async () => {
    await prepareDemoSeededDb(SEED);
  }, 120_000);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(SEED));
    handle = await createDemoSeededDb(SEED);
    setTestDbOverride(handle.db);
  });

  afterEach(() => {
    vi.useRealTimers();
    setTestDbOverride(null);
    handle.close();
  });

  async function headers(email: string, role: "trainer" | "trainee" = "trainer") {
    const login = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email, password: DEMO_PASSWORD_PLAINTEXT }),
      },
      testEnv(),
    );
    const { data } = (await login.json()) as { data: { token: string } };
    return { Authorization: `Bearer ${data.token}`, "x-fitbud-role": role };
  }

  const get = (path: string, auth: Record<string, string>) =>
    app.request(path, { headers: auth }, testEnv());

  async function recentDays(ids: string[], auth: Record<string, string>): Promise<RecentDaysItem[]> {
    const res = await get(`/workspaces/recent-days?ids=${ids.join(",")}`, auth);
    expect(res.status, await res.clone().text()).toBe(200);
    return recentDaysResponseSchema.parse(((await res.json()) as { data: unknown }).data).items;
  }

  it("gives every client seven days ending on their own today, the same days the week read gives", async () => {
    const auth = await headers(TRAINER);
    const ids = q(
      `select r.id from coaching_relationships r join user_identities i on i.user_id = r.trainer_user_id
       where i.email = '${TRAINER}' and r.status = 'active' order by r.id`,
    ).map((row) => String(row[0]));
    expect(ids.length).toBeGreaterThan(10);

    const items = await recentDays(ids, auth);
    expect(items.map((item) => item.relationshipId).sort()).toEqual([...ids].sort());
    for (const item of items) {
      const start = addDaysToLocalDate(item.today, -6);
      expect(item.days.map((day) => day.date)).toEqual(
        Array.from({ length: 7 }, (_, i) => addDaysToLocalDate(start, i)),
      );
      const week = await get(
        `/workspaces/relationships/${item.relationshipId}/week?start=${start}`,
        auth,
      );
      const model = weekReadModelSchema.parse(((await week.json()) as { data: unknown }).data);
      expect(item.days).toEqual(model.days);
    }
    // The seed has real activity behind these marks, not seven empty days.
    expect(items.some((item) => item.days.some((day) => day.state === "missed"))).toBe(true);
    expect(items.some((item) => item.days.some((day) => (day.mealsLogged ?? 0) > 0))).toBe(true);
  });

  it("says how many logged meals were skipped, to the coach only", async () => {
    const skipped = q(
      `select a.coaching_relationship_id, a.local_date, count(*)
       from meal_assignments a join meal_compliance c on c.assignment_id = a.id
       where c.outcome = 'skipped' and a.schedule_status = 'scheduled'
         and a.local_date between '2026-10-20' and '2026-10-26'
       group by 1, 2 limit 1`,
    )[0];
    expect(skipped, "the seed should hold a skipped meal in the last week").toBeTruthy();
    const [relationshipId, date, count] = skipped as [string, string, number];
    const [item] = await recentDays([relationshipId], await headers(TRAINER));
    expect(item!.days.find((day) => day.date === date)?.mealsSkipped).toBe(count);

    const trainee = String(
      q(`select i.email from user_identities i join coaching_relationships r on r.trainee_user_id = i.user_id
         where r.id = '${relationshipId}'`)[0]![0],
    );
    const mine = await get(
      "/me/week?start=2026-10-20",
      await headers(trainee, "trainee"),
    );
    expect(mine.status).toBe(200);
    expect(await mine.text()).not.toContain("mealsSkipped");
  });

  it("leaves out clients the trainer does not own", async () => {
    const rohan = idOf(CLIENT);
    expect(await recentDays([rohan], await headers(OTHER_TRAINER))).toEqual([]);
  });

  it("refuses a trainee, a missing list, a bad id and more than 50 ids", async () => {
    const rohan = idOf(CLIENT);
    expect(
      (await get(`/workspaces/recent-days?ids=${rohan}`, await headers(CLIENT, "trainee"))).status,
    ).toBe(403);
    const auth = await headers(TRAINER);
    for (const path of [
      "/workspaces/recent-days",
      "/workspaces/recent-days?ids=not-an-id",
      `/workspaces/recent-days?ids=${Array.from({ length: 51 }, () => crypto.randomUUID()).join(",")}`,
    ]) {
      expect((await get(path, auth)).status).toBe(400);
    }
  });
});
