import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { weekReadModelSchema, type WeekDay } from "@fitbud/contracts";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { DEMO_PASSWORD_PLAINTEXT } from "../seed/demo/spec.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import type { Env } from "../types.js";

/** `workoutSkipped`: the coach's week tells a skipped day from a completed one. */
const SEED = "2026-10-26T00:30:00.000Z";
const CLIENT = "rohan.slipping@demo.fitbud.test";
const WEEK_START = "2026-10-19";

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

describe("week read: skipped workouts", () => {
  let handle: MemoryDbHandle;
  const q = (sql: string) => handle.sqlite.exec(sql)[0]?.values ?? [];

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

  async function headers(email: string, role: "trainer" | "trainee") {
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

  async function days(path: string, auth: Record<string, string>): Promise<WeekDay[]> {
    const res = await app.request(path, { headers: auth }, testEnv());
    expect(res.status, await res.clone().text()).toBe(200);
    return weekReadModelSchema.parse(((await res.json()) as { data: unknown }).data).days;
  }

  it("marks a skipped day for the coach only, and leaves the state as done", async () => {
    const rel = String(
      q(`select r.id from coaching_relationships r join user_identities i on i.user_id = r.trainee_user_id
         where i.email = '${CLIENT}'`)[0]![0],
    );
    const dates = (status: string) =>
      q(`select a.local_date from workout_assignments a join workout_executions x on x.assignment_id = a.id
         where a.coaching_relationship_id = '${rel}' and x.status = '${status}'
           and a.schedule_status = 'scheduled' and a.local_date between '${WEEK_START}' and '2026-10-25'`).map(
        (row) => String(row[0]),
      );
    const skipped = dates("skipped");
    expect(skipped.length).toBeGreaterThan(0);

    const coach = await days(
      `/workspaces/relationships/${rel}/week?start=${WEEK_START}`,
      await headers("rahul.coach@demo.fitbud.test", "trainer"),
    );
    for (const day of coach) {
      expect({ date: day.date, skipped: day.workoutSkipped === true }).toEqual({
        date: day.date,
        skipped: skipped.includes(day.date),
      });
    }
    expect(coach.find((day) => day.date === skipped[0])?.state).toBe("done");

    // A completed day is never marked.
    handle.sqlite.exec(
      `update workout_executions set status = 'completed' where assignment_id in
         (select id from workout_assignments where coaching_relationship_id = '${rel}' and local_date = '${skipped[0]}')`,
    );
    const after = await days(
      `/workspaces/relationships/${rel}/week?start=${WEEK_START}`,
      await headers("rahul.coach@demo.fitbud.test", "trainer"),
    );
    expect(after.find((day) => day.date === skipped[0])?.workoutSkipped).toBeUndefined();
  });

  it("never sends the field on the client's own week", async () => {
    const own = await days(`/me/week?start=${WEEK_START}`, await headers(CLIENT, "trainee"));
    expect(own.some((day) => day.workoutSkipped !== undefined)).toBe(false);
  });
});
