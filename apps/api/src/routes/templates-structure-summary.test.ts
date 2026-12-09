import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../index.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import { planTemplates } from "../db/schema.js";
import { createTestIdToken } from "../auth/firebase.js";
import { nowIso } from "../lib/crypto.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createMemoryDb, type MemoryDbHandle } from "../test-support/memory-db.js";
import type { Env } from "../types.js";

function dummyD1(): D1Database {
  return {
    prepare() {
      throw new Error("D1 should not be used when test DB override is set");
    },
    dump: async () => new ArrayBuffer(0),
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
  } as unknown as D1Database;
}

function testEnv(): Env {
  return {
    DB: dummyD1(),
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    ENVIRONMENT: "local",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
  };
}

async function createTrainerSession(email: string) {
  const token = createTestIdToken(`trainer-${email}`, email);
  const sessionResponse = await app.request(
    "/auth/session",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token, timezone: "Asia/Kolkata" }),
    },
    testEnv(),
  );
  expect(sessionResponse.status).toBe(200);
  const setCookie = sessionResponse.headers.get("set-cookie");
  expect(setCookie).toBeTruthy();
  return { cookie: setCookie!.split(";")[0]! };
}

async function trainerUserId(cookie: string): Promise<string> {
  const me = await app.request("/me", { headers: { Cookie: cookie } }, testEnv());
  expect(me.status).toBe(200);
  const body = (await me.json()) as { data: { userId: string } };
  return body.data.userId;
}

const uuid = (n: number) =>
  `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;

function content(days: number, exercisesPerDay: number, meals: number) {
  return {
    workoutDays: Array.from({ length: days }, (_, d) => ({
      id: uuid(100 + d),
      order: d + 1,
      name: `Day ${d + 1}`,
      exercises: Array.from({ length: exercisesPerDay }, (_, e) => ({
        id: uuid(1000 + d * 100 + e),
        order: e + 1,
        name: "Squat",
        instructions: "Depth to parallel",
        setTargets: [
          { id: uuid(5000 + d * 100 + e), order: 1, reps: 5, loadLabel: "RPE 7", rpe: 7 },
        ],
      })),
    })),
    mealPrescriptions: Array.from({ length: meals }, (_, m) => ({
      id: uuid(9000 + m),
      order: m + 1,
      name: `Meal ${m + 1}`,
      scheduleHint: null,
      instructions: null,
      photoRequired: false,
    })),
  };
}

type Summary = { workoutDays: number; exercises: number; meals: number };
type Item = { id: string; structureSummary?: Summary };

async function list(cookie: string): Promise<Item[]> {
  const response = await app.request("/templates?limit=50", { headers: { Cookie: cookie } }, testEnv());
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return (JSON.parse(text) as { data: { items: Item[] } }).data.items;
}

describe("template list structureSummary", () => {
  let handle: MemoryDbHandle;
  let queries: string[] = [];

  beforeEach(async () => {
    handle = await createMemoryDb();
    setTestDbOverride(handle.db);
    queries = [];
    const client = (handle.db as unknown as { $client: D1Database }).$client;
    const prepare = client.prepare.bind(client);
    client.prepare = ((query: string) => {
      queries.push(query);
      return prepare(query);
    }) as D1Database["prepare"];
  });

  afterEach(() => {
    setTestDbOverride(null);
    handle.close();
  });

  it("matches the counts of the full template, with an unchanged query count as templates are added and no foreign templates", async () => {
    const coachA = await createTrainerSession("summary-coach-a@example.com");
    const coachB = await createTrainerSession("summary-coach-b@example.com");
    const now = nowIso();
    const mineId = await trainerUserId(coachA.cookie);
    const otherId = await trainerUserId(coachB.cookie);
    const row = (
      id: string,
      ownership: "global" | "trainer",
      owner: string | null,
      type: "workout" | "nutrition" | "combined",
      c: ReturnType<typeof content>,
    ) => ({
      id,
      ownership,
      trainerUserId: owner,
      title: `T ${id.slice(0, 4)}`,
      templateType: type,
      contentJson: JSON.stringify(c),
      recordVersion: 0,
      createdAt: now,
      updatedAt: now,
    });
    const first = uuid(1);
    await (handle.db as Db).insert(planTemplates).values([row(first, "global", null, "workout", content(3, 4, 0))]);

    queries.length = 0;
    const seeded = await list(coachA.cookie);
    expect(seeded.length).toBeGreaterThan(0);
    const baselineQueries = queries.length;

    const ids = { nutrition: uuid(2), combined: uuid(3), foreign: uuid(4) };
    await (handle.db as Db).insert(planTemplates).values([
      row(ids.nutrition, "trainer", mineId, "nutrition", content(0, 0, 5)),
      row(ids.combined, "trainer", mineId, "combined", content(2, 3, 4)),
      row(uuid(5), "global", null, "workout", content(1, 1, 0)),
      row(uuid(6), "global", null, "combined", content(1, 2, 2)),
      row(ids.foreign, "trainer", otherId, "workout", content(1, 1, 0)),
    ]);

    queries.length = 0;
    const items = await list(coachA.cookie);
    expect(queries.length).toBe(baselineQueries);
    expect(items.map((i) => i.id)).not.toContain(ids.foreign);
    expect(items).toHaveLength(seeded.length + 4);

    for (const item of items) {
      const full = await app.request(`/templates/${item.id}`, { headers: { Cookie: coachA.cookie } }, testEnv());
      expect(full.status).toBe(200);
      const c = ((await full.json()) as { data: { content: ReturnType<typeof content> } }).data.content;
      expect(item.structureSummary).toEqual({
        workoutDays: c.workoutDays.length,
        exercises: c.workoutDays.reduce((n, d) => n + d.exercises.length, 0),
        meals: c.mealPrescriptions.length,
      });
    }
    expect(items.find((i) => i.id === ids.combined)?.structureSummary).toEqual({
      workoutDays: 2,
      exercises: 6,
      meals: 4,
    });
  });

  it("omits structureSummary for a row with malformed content_json and still serves the list", async () => {
    const coach = await createTrainerSession("summary-malformed@example.com");
    const now = nowIso();
    const mineId = await trainerUserId(coach.cookie);
    const base = {
      ownership: "trainer" as const,
      trainerUserId: mineId,
      recordVersion: 0,
      createdAt: now,
    };
    const ids = { good: uuid(11), badJson: uuid(12), badShape: uuid(13), good2: uuid(14) };
    await (handle.db as Db).insert(planTemplates).values([
      { ...base, id: ids.good, title: "Good", templateType: "combined", contentJson: JSON.stringify(content(2, 3, 4)), updatedAt: "2026-01-04T00:00:00.000Z" },
      { ...base, id: ids.badJson, title: "Bad json", templateType: "workout", contentJson: "{not json", updatedAt: "2026-01-03T00:00:00.000Z" },
      { ...base, id: ids.badShape, title: "Bad shape", templateType: "workout", contentJson: JSON.stringify({ workoutDays: "legacy" }), updatedAt: "2026-01-02T00:00:00.000Z" },
      { ...base, id: ids.good2, title: "Good 2", templateType: "nutrition", contentJson: JSON.stringify(content(0, 0, 5)), updatedAt: "2026-01-01T00:00:00.000Z" },
    ]);

    const mine = (await list(coach.cookie)).filter((i) => Object.values(ids).includes(i.id));
    expect(mine.map((i) => i.id)).toEqual([ids.good, ids.badJson, ids.badShape, ids.good2]);
    expect(mine[0]!.structureSummary).toEqual({ workoutDays: 2, exercises: 6, meals: 4 });
    expect(mine[1]).not.toHaveProperty("structureSummary");
    expect(mine[2]).not.toHaveProperty("structureSummary");
    expect(mine[3]!.structureSummary).toEqual({ workoutDays: 0, exercises: 0, meals: 5 });
  });
});
