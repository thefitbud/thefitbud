/**
 * Z9-15: GET /clients exposes each relationship's coaching start (`startedAt`).
 * Uses the persisted demo seed (real relationships, invitations and trainers).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import { app } from "../index.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import { coachingRelationships, users } from "../db/schema.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import type { Env } from "../types.js";
import { DEMO_PASSWORD_PLAINTEXT } from "../seed/demo/spec.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import { demoUuid } from "../seed/demo/ids.js";

function testEnv(): Env {
  return {
    DB: {
      prepare() {
        throw new Error("D1 should not be used when test DB override is set");
      },
      dump: async () => new ArrayBuffer(0),
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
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

async function login(email: string): Promise<string> {
  const response = await app.request(
    "/auth/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: email, password: DEMO_PASSWORD_PLAINTEXT }),
    },
    testEnv(),
  );
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return (JSON.parse(text) as { data: { token: string } }).data.token;
}

async function listClients(token: string): Promise<ClientDirectoryItem[]> {
  const response = await app.request(
    "/clients?limit=100",
    { headers: { Authorization: `Bearer ${token}`, "x-fitbud-role": "trainer" } },
    testEnv(),
  );
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return (JSON.parse(text) as { data: { items: ClientDirectoryItem[] } }).data.items;
}

const FROZEN_REFERENCE_INSTANT = "2026-10-17T14:30:00.000Z";

describe("GET /clients startedAt (Z9-15)", () => {
  let db: Db;
  let close: () => void = () => {};

  beforeAll(async () => {
    await prepareDemoSeededDb(FROZEN_REFERENCE_INSTANT);
  });

  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(FROZEN_REFERENCE_INSTANT));
    const handle = await createDemoSeededDb(FROZEN_REFERENCE_INSTANT);
    db = handle.db;
    close = handle.close;
    setTestDbOverride(db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    close();
    vi.useRealTimers();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  async function persistedRelationship(trainer: string, trainee: string) {
    const id = demoUuid("relationship", trainer, trainee);
    const [row] = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, id));
    expect(row, `${trainee} relationship exists in the seed`).toBeDefined();
    return row!;
  }

  it("returns the persisted relationship start for an active client", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const items = await listClients(token);
    const row = await persistedRelationship("rahul.coach", "aarav.ontrack");
    expect(row.status).toBe("active");
    const item = items.find((i) => i.relationshipId === row.id);
    expect(item).toBeDefined();
    expect(item!.startedAt).toBe(row.startedAt);
    expect(item!.endedAt ?? null).toBeNull();
    expect(item!.week).toBeGreaterThan(0);
  });

  it("returns both startedAt and endedAt for an ended client", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const items = await listClients(token);
    const row = await persistedRelationship("rahul.coach", "kavya.ended");
    expect(row.status).toBe("ended");
    expect(row.endedAt).toBeTruthy();
    const item = items.find((i) => i.relationshipId === row.id);
    expect(item).toBeDefined();
    expect(item!.startedAt).toBe(row.startedAt);
    expect(item!.endedAt).toBe(row.endedAt);
  });

  it("returns null startedAt for an invited client with no relationship", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const items = await listClients(token);
    const invited = items.filter((i) => i.status === "invited");
    expect(invited.length).toBeGreaterThan(0);
    for (const item of invited) {
      expect(item.relationshipId).toBeNull();
      expect(item.startedAt).toBeNull();
    }
    expect(invited.some((i) => i.traineeDisplayName.includes("Anita"))).toBe(true);
  });

  it("does not list another trainer's clients", async () => {
    const priya = await login("priya.coach@demo.fitbud.test");
    const items = await listClients(priya);
    // Guard against a vacuous pass: Priya has her own clients in the seed.
    expect(items.some((i) => i.relationshipId && i.startedAt)).toBe(true);
    const rahulIds = new Set([
      (await persistedRelationship("rahul.coach", "aarav.ontrack")).id,
      (await persistedRelationship("rahul.coach", "kavya.ended")).id,
    ]);
    for (const item of items) {
      expect(rahulIds.has(item.relationshipId ?? "")).toBe(false);
    }
    const rahul = await listClients(await login("rahul.coach@demo.fitbud.test"));
    const priyaIds = new Set(items.map((i) => i.relationshipId).filter(Boolean));
    for (const item of rahul) {
      expect(priyaIds.has(item.relationshipId)).toBe(false);
    }
  });

  // Z10-21 (D-W10-8): civil dates come from the trainer's zone.
  async function setEndInstant(endedAt: string) {
    const row = await persistedRelationship("rahul.coach", "kavya.ended");
    await db
      .update(coachingRelationships)
      .set({ startedAt: "2026-08-02T19:00:00.000Z", endedAt })
      .where(eq(coachingRelationships.id, row.id));
    return row.id;
  }

  async function setTrainerZone(zone: string) {
    const id = demoUuid("user", "rahul.coach@demo.fitbud.test");
    await db.update(users).set({ timezone: zone }).where(eq(users.id, id));
  }

  it("returns startedOn/endedOn as civil dates in an Asia/Kolkata trainer's zone", async () => {
    await setTrainerZone("Asia/Kolkata");
    const id = await setEndInstant("2026-10-21T18:30:00.000Z");
    const items = await listClients(await login("rahul.coach@demo.fitbud.test"));
    const item = items.find((i) => i.relationshipId === id)!;
    expect(item.endedAt).toBe("2026-10-21T18:30:00.000Z");
    expect(item.endedOn).toBe("2026-10-22");
    expect(item.startedOn).toBe("2026-08-03");
    const active = items.find((i) => i.status === "active" && i.startedAt)!;
    expect(active.endedOn ?? null).toBeNull();
  });

  it("returns the previous civil day for a UTC-negative trainer zone", async () => {
    await setTrainerZone("America/Los_Angeles");
    const id = await setEndInstant("2026-10-22T05:00:00.000Z");
    const items = await listClients(await login("rahul.coach@demo.fitbud.test"));
    const item = items.find((i) => i.relationshipId === id)!;
    expect(item.endedOn).toBe("2026-10-21");
    expect(item.startedOn).toBe("2026-08-02");
  });
  async function query(token: string, qs: string) {
    const response = await app.request(
      `/clients?${qs}`,
      { headers: { Authorization: `Bearer ${token}`, "x-fitbud-role": "trainer" } },
      testEnv(),
    );
    const text = await response.text();
    return {
      status: response.status,
      body: JSON.parse(text) as {
        data: { items: ClientDirectoryItem[]; nextCursor: string | null };
      },
    };
  }

  it("searches goal and current plan title as well as name", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const all = await listClients(token);
    const withGoal = all.find((i) => i.goalShort && i.goalShort.length > 3)!;
    const withPlan = all.find((i) => i.effectivePlan?.title)!;
    expect(withGoal).toBeDefined();
    expect(withPlan).toBeDefined();

    const goalWord = withGoal.goalShort!.toLowerCase();
    const byGoal = (await query(token, `q=${encodeURIComponent(goalWord)}&limit=50`))
      .body.data.items;
    expect(byGoal.some((i) => i.relationshipId === withGoal.relationshipId)).toBe(true);
    for (const item of byGoal) {
      const haystack = [
        item.traineeDisplayName,
        item.goalShort ?? "",
        item.effectivePlan?.title ?? "",
      ]
        .join(" ")
        .toLowerCase();
      expect(haystack).toContain(goalWord);
    }

    const planWord = withPlan.effectivePlan!.title.toLowerCase();
    const byPlan = (await query(token, `q=${encodeURIComponent(planWord)}&limit=50`))
      .body.data.items;
    expect(byPlan.some((i) => i.relationshipId === withPlan.relationshipId)).toBe(true);
  });

  it("sorts by name A to Z and pages without gaps or repeats", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const full = (await query(token, "sort=name&limit=50")).body.data.items;
    const names = full.map((i) => i.traineeDisplayName.trim().toLowerCase());
    expect(names).toEqual([...names].sort());
    expect(full.length).toBeGreaterThan(3);

    const seen: ClientDirectoryItem[] = [];
    let cursor: string | null = null;
    do {
      const page = await query(
        token,
        `sort=name&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
      );
      expect(page.status).toBe(200);
      seen.push(...page.body.data.items);
      cursor = page.body.data.nextCursor;
    } while (cursor);
    expect(seen.map((i) => i.traineeDisplayName)).toEqual(
      full.map((i) => i.traineeDisplayName),
    );
  });

  it("sorts by next check-in, soonest first, with no check-in last", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const items = (await query(token, "sort=checkin&limit=50")).body.data.items;
    const keys = items.map((i) => i.nextCheckin?.localDate ?? "9999-99-99");
    expect(keys).toEqual([...keys].sort());
    expect(items.some((i) => i.nextCheckin)).toBe(true);
  });

  it("keeps only clients with updates when updates=1", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const all = await listClients(token);
    const expected = all.filter(
      (i) =>
        (i.attention?.needsYouCount ?? 0) > 0 ||
        i.nextCheckin?.status === "submitted",
    );
    const got = (await query(token, "updates=1&limit=50")).body.data.items;
    expect(got.map((i) => i.relationshipId).sort()).toEqual(
      expected.map((i) => i.relationshipId).sort(),
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThan(all.length);
  });

  it("rejects an unknown sort or updates value", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    expect((await query(token, "sort=risk")).status).toBe(400);
    expect((await query(token, "updates=0")).status).toBe(400);
  });
  async function post(token: string, path: string, payload: unknown = {}) {
    const response = await app.request(
      path,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-fitbud-role": "trainer",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
      testEnv(),
    );
    const text = await response.text();
    return {
      status: response.status,
      body: JSON.parse(text) as { data?: { pausedAt?: string | null; status: string } },
    };
  }

  async function headerOf(token: string, relationshipId: string) {
    const response = await app.request(
      `/workspaces/relationships/${relationshipId}`,
      { headers: { Authorization: `Bearer ${token}`, "x-fitbud-role": "trainer" } },
      testEnv(),
    );
    const json = (await response.json()) as {
      data: { header: { pausedAt?: string | null; pausedReason?: string | null } };
    };
    return json.data.header;
  }

  it("keeps an optional private reason with the pause, trainer-only, and clears it on resume", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const row = await persistedRelationship("rahul.coach", "aarav.ontrack");
    const tooLong = await post(token, `/relationships/${row.id}/pause`, { reason: "x".repeat(501) });
    expect(tooLong.status).toBe(400);
    expect((await headerOf(token, row.id)).pausedAt ?? null).toBeNull();

    const paused = await post(token, `/relationships/${row.id}/pause`, { reason: "  Travelling  " });
    expect(paused.status).toBe(200);
    // The relationship payload carries no reason.
    expect(JSON.stringify(paused.body)).not.toContain("Travelling");
    expect(await headerOf(token, row.id)).toMatchObject({ pausedReason: "Travelling" });

    // A repeated pause keeps the first reason.
    await post(token, `/relationships/${row.id}/pause`, { reason: "Other" });
    expect((await headerOf(token, row.id)).pausedReason).toBe("Travelling");

    await post(token, `/relationships/${row.id}/resume`);
    const after = await headerOf(token, row.id);
    expect(after.pausedAt ?? null).toBeNull();
    expect(after.pausedReason ?? null).toBeNull();
    const stored = await persistedRelationship("rahul.coach", "aarav.ontrack");
    expect(stored.id).toBe(row.id);
  });

  it("pauses and resumes a client, keeping the relationship active", async () => {
    const token = await login("rahul.coach@demo.fitbud.test");
    const row = await persistedRelationship("rahul.coach", "aarav.ontrack");

    const paused = await post(token, `/relationships/${row.id}/pause`);
    expect(paused.status).toBe(200);
    expect(paused.body.data?.status).toBe("active");
    const pausedAt = paused.body.data?.pausedAt;
    expect(pausedAt).toBeTruthy();

    // Repeating the call keeps the first pause time.
    const again = await post(token, `/relationships/${row.id}/pause`);
    expect(again.body.data?.pausedAt).toBe(pausedAt);

    const onlyPaused = (await query(token, "paused=1&limit=50")).body.data.items;
    expect(onlyPaused.map((i) => i.relationshipId)).toEqual([row.id]);
    expect(onlyPaused[0]!.pausedAt).toBe(pausedAt);
    expect(onlyPaused[0]!.status).toBe("active");
    // Still listed with everyone else, so history and the workspace stay reachable.
    expect((await listClients(token)).some((i) => i.relationshipId === row.id)).toBe(true);

    const resumed = await post(token, `/relationships/${row.id}/resume`);
    expect(resumed.status).toBe(200);
    expect(resumed.body.data?.pausedAt ?? null).toBeNull();
    expect((await query(token, "paused=1&limit=50")).body.data.items).toEqual([]);
  });

  it("does not let another trainer pause a client, or pause an ended one", async () => {
    const row = await persistedRelationship("rahul.coach", "aarav.ontrack");
    const priya = await login("priya.coach@demo.fitbud.test");
    expect((await post(priya, `/relationships/${row.id}/pause`)).status).toBe(404);
    expect((await post(priya, `/relationships/${row.id}/resume`)).status).toBe(404);

    const rahul = await login("rahul.coach@demo.fitbud.test");
    const ended = await persistedRelationship("rahul.coach", "kavya.ended");
    expect((await post(rahul, `/relationships/${ended.id}/pause`)).status).toBe(409);
    expect((await query(rahul, "paused=0")).status).toBe(400);
  });
});
