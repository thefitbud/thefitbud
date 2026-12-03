/**
 * TWL-2 / TWL-3: re-engagement candidates and subscription attention run in a
 * constant number of D1 statements, whatever the number of clients, and answer
 * exactly what the old per-client loops answered. Real routes on the persisted
 * demo seed (Rahul's trainer account) plus extra clients written as the
 * production workflow stores them.
 */
import { and, eq, gte } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../index.js";
import { schema, setTestDbOverride, type Db } from "../db/client.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createId } from "../lib/crypto.js";
import type { Env } from "../types.js";
import { DEMO_PASSWORD_PLAINTEXT } from "../seed/demo/spec.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import {
  resolveClientDisplayName,
  resolveClientWhatsappE164,
} from "../domain/client-identity.js";
import { whatsappHref } from "@fitbud/core";
import { deriveRenewalState, formatLocalDate } from "@fitbud/core";

const SEED = "2026-10-26T00:30:00.000Z";
const NOW = "2026-10-27T09:00:00.000Z";
const RAHUL = "rahul.coach@demo.fitbud.test";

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

type Headers = Record<string, string>;

async function trainerHeaders(email: string): Promise<Headers> {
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
  const token = (JSON.parse(text) as { data: { token: string } }).data.token;
  return { Authorization: `Bearer ${token}`, "x-fitbud-role": "trainer" };
}

async function getItems<T>(path: string, headers: Headers): Promise<T[]> {
  const response = await app.request(path, { headers }, testEnv());
  const text = await response.text();
  expect(response.status, `${path}: ${text}`).toBe(200);
  return (JSON.parse(text) as { data: { items: T[] } }).data.items;
}

/** The pre-TWL-2 implementation: two queries per active client. */
async function legacyReengagement(db: Db, trainerUserId: string, nowIso: string) {
  const relationships = await db
    .select()
    .from(schema.coachingRelationships)
    .where(eq(schema.coachingRelationships.trainerUserId, trainerUserId));
  const active = relationships.filter((r) => r.status === "active");
  const since48h = new Date(Date.parse(nowIso) - 2 * 86_400_000).toISOString();
  const items = [];
  for (const rel of active) {
    const log = await db
      .select({ id: schema.mealCompliance.id })
      .from(schema.mealCompliance)
      .where(
        and(
          eq(schema.mealCompliance.coachingRelationshipId, rel.id),
          gte(schema.mealCompliance.loggedAt, since48h),
        ),
      )
      .limit(1);
    if (log[0]) continue;
    const reminders = await db
      .select()
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.coachingRelationshipId, rel.id),
          gte(schema.notifications.createdAt, since48h),
        ),
      )
      .limit(10);
    if (reminders.length < 3) continue;
    const profile = (
      await db
        .select()
        .from(schema.traineeProfiles)
        .where(eq(schema.traineeProfiles.userId, rel.traineeUserId))
    )[0];
    const identity = (
      await db
        .select()
        .from(schema.userIdentities)
        .where(eq(schema.userIdentities.userId, rel.traineeUserId))
    )[0];
    const phone = resolveClientWhatsappE164(rel, identity?.mobileE164);
    items.push({
      relationshipId: rel.id,
      traineeDisplayName: resolveClientDisplayName(rel, profile?.displayName) ?? "Client",
      waMeUrl: phone
        ? whatsappHref({
            phoneE164: phone,
            draftText: "Hi — checking in on your FitBud plan. Reply when you can log today.",
          })
        : "https://wa.me/",
      clientWhatsappE164: phone,
    });
  }
  return items;
}

/** The pre-TWL-3 implementation: one query per relationship. */
async function legacyAttention(db: Db, trainerUserId: string, nowIso: string) {
  const relationships = await db
    .select()
    .from(schema.coachingRelationships)
    .where(eq(schema.coachingRelationships.trainerUserId, trainerUserId));
  const trainer = (
    await db.select({ tz: schema.users.timezone }).from(schema.users).where(eq(schema.users.id, trainerUserId))
  )[0];
  const today = formatLocalDate(new Date(nowIso), trainer?.tz ?? "UTC");
  const items = [];
  for (const rel of relationships) {
    if (rel.status === "ended") continue;
    const versions = await db
      .select()
      .from(schema.subscriptionVersions)
      .where(eq(schema.subscriptionVersions.coachingRelationshipId, rel.id));
    const current = versions.sort((a, b) => b.versionNumber - a.versionNumber)[0];
    if (!current) continue;
    const renewalState = deriveRenewalState({ today, renewsOn: current.renewsOn });
    if (renewalState === "current") continue;
    items.push({
      coachingRelationshipId: rel.id,
      traineeUserId: rel.traineeUserId,
      planName: current.planName,
      paymentFrequency: current.paymentFrequency,
      renewsOn: current.renewsOn,
      renewalState,
      versionNumber: current.versionNumber,
    });
  }
  return items.sort((l, r) => l.renewsOn.localeCompare(r.renewsOn));
}

describe("batched trainer reads (TWL-2, TWL-3)", () => {
  let handle: MemoryDbHandle;
  let db: Db;
  let headers: Headers;
  let rahulId: string;

  beforeAll(async () => {
    await prepareDemoSeededDb(SEED);
  }, 120_000);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
    handle = await createDemoSeededDb(SEED);
    db = handle.db;
    setTestDbOverride(db);
    headers = await trainerHeaders(RAHUL);
    const [rahul] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .innerJoin(schema.userIdentities, eq(schema.userIdentities.userId, schema.users.id))
      .where(eq(schema.userIdentities.email, RAHUL));
    rahulId = rahul!.id;
  });

  afterEach(() => {
    vi.useRealTimers();
    setTestDbOverride(null);
    handle.close();
  });

  /** A client written as the invitation flow stores it: user, profile, active relationship. */
  async function addClient(
    i: number,
    options: {
      status?: "active" | "ended";
      reminders?: number;
      subscriptions?: Array<{ version: number; renewsOn: string; plan: string }>;
      contactPhone?: string | null;
    } = {},
  ) {
    const now = NOW;
    const traineeId = createId();
    const relId = createId();
    await db.insert(schema.users).values({
      id: traineeId,
      firebaseUid: `twl-trainee-${i}-${traineeId}`,
      timezone: "Asia/Kolkata",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(schema.traineeProfiles).values({
      id: createId(),
      userId: traineeId,
      displayName: `Twl Client ${i}`,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(schema.coachingRelationships).values({
      id: relId,
      trainerUserId: rahulId,
      traineeUserId: traineeId,
      status: options.status ?? "active",
      startedAt: now,
      endedAt: options.status === "ended" ? now : null,
      contactPhoneE164: options.contactPhone ?? null,
      createdAt: now,
      updatedAt: now,
    } as typeof schema.coachingRelationships.$inferInsert);
    for (let n = 0; n < (options.reminders ?? 0); n += 1) {
      await db.insert(schema.notifications).values({
        id: createId(),
        recipientUserId: traineeId,
        coachingRelationshipId: relId,
        notificationType: "meal_reminder",
        domainEntityType: "coaching_relationship",
        domainEntityId: relId,
        state: "delivered",
        dedupeKey: `twl-${relId}-${n}`,
        createdAt: new Date(Date.parse(NOW) - (n + 1) * 3_600_000).toISOString(),
      });
    }
    for (const sub of options.subscriptions ?? []) {
      await db.insert(schema.subscriptionVersions).values({
        id: createId(),
        coachingRelationshipId: relId,
        versionNumber: sub.version,
        planName: sub.plan,
        paymentFrequency: "monthly",
        startsOn: "2026-09-01",
        renewsOn: sub.renewsOn,
        createdAt: now,
      });
    }
    return relId;
  }

  async function addMany(count: number) {
    for (let i = 0; i < count; i += 1) {
      await addClient(i, {
        status: i % 7 === 3 ? "ended" : "active",
        reminders: i % 3 === 0 ? 4 : i % 3 === 1 ? 2 : 3,
        contactPhone: i % 4 === 0 ? "+919800000000" : null,
        subscriptions: [
          { version: 1, renewsOn: "2026-12-01", plan: `Old ${i}` },
          // The latest version wins, even when an older one is overdue.
          { version: 2, renewsOn: i % 2 === 0 ? "2026-10-20" : i % 5 === 0 ? "2026-10-30" : "2027-03-01", plan: `Plan ${i}` },
        ],
      });
    }
  }

  const route = "/notifications/reengagement-candidates";

  it("re-engagement: same candidates as the per-client loop, on the seed and with extra clients", async () => {
    // Every seeded client gets three recent reminders, so the 48 h log check decides.
    const seededRels = await db
      .select()
      .from(schema.coachingRelationships)
      .where(
        and(
          eq(schema.coachingRelationships.trainerUserId, rahulId),
          eq(schema.coachingRelationships.status, "active"),
        ),
      );
    for (const rel of seededRels) {
      for (let n = 0; n < 3; n += 1) {
        await db.insert(schema.notifications).values({
          id: createId(),
          recipientUserId: rel.traineeUserId,
          coachingRelationshipId: rel.id,
          notificationType: "meal_reminder",
          domainEntityType: "coaching_relationship",
          domainEntityId: rel.id,
          state: "delivered",
          dedupeKey: `twl-seed-${rel.id}-${n}`,
          createdAt: new Date(Date.parse(NOW) - (n + 1) * 3_600_000).toISOString(),
        });
      }
    }
    await addMany(30);
    const expected = await legacyReengagement(db, rahulId, NOW);
    const actual = await getItems(route, headers);
    expect(actual).toEqual(expected);
    expect(actual.length).toBeGreaterThan(10);
    expect(actual.length).toBeLessThan(seededRels.length + 30);
  });

  it("re-engagement: no clients, ended clients and clients without activity give []", async () => {
    await db
      .update(schema.coachingRelationships)
      .set({ status: "ended", endedAt: NOW })
      .where(eq(schema.coachingRelationships.trainerUserId, rahulId));
    expect(await getItems(route, headers)).toEqual([]);
  });

  it("re-engagement: statement count does not grow with the number of clients", async () => {
    const counts: number[] = [];
    let added = 0;
    for (const target of [1, 10, 40]) {
      await addMany(0);
      for (; added < target; added += 1) await addClient(added, { reminders: 3 });
      handle.queryCounter.reset();
      await getItems(route, headers);
      counts.push(handle.queryCounter.count);
    }
    console.info(`[TWL-2] D1 statements for 1/10/40 added clients: ${counts.join(" / ")}`);
    expect(counts[1]).toBe(counts[0]);
    expect(counts[2]).toBe(counts[0]);
    // The whole request: the relationships and one batched read (TWL-2: at most 3).
    expect(counts[0]).toBeLessThanOrEqual(3);
  });

  const attention = "/subscriptions/attention";

  it("attention: same items and order as the per-relationship loop; the latest version wins", async () => {
    await addMany(30);
    const expected = await legacyAttention(db, rahulId, NOW);
    const actual = await getItems(attention, headers);
    expect(actual).toEqual(expected);
    expect(actual.length).toBeGreaterThan(5);
    // Old version 1 (renews 1 Dec) never shows; version 2 decides.
    expect(actual.every((item) => (item as { versionNumber: number }).versionNumber >= 1)).toBe(true);
    expect(actual.some((item) => String((item as { planName: string }).planName).startsWith("Old"))).toBe(false);
  });

  it("attention: ended relationships and relationships without a subscription are skipped", async () => {
    await addClient(100, { status: "ended", subscriptions: [{ version: 1, renewsOn: "2026-10-01", plan: "Ended" }] });
    await addClient(101, {});
    const items = await getItems<{ planName: string }>(attention, headers);
    expect(items.some((item) => item.planName === "Ended")).toBe(false);
    expect(items).toEqual(await legacyAttention(db, rahulId, NOW));
  });

  it("attention: statement count does not grow with the number of relationships", async () => {
    const counts: number[] = [];
    let added = 0;
    for (const target of [1, 10, 40]) {
      for (; added < target; added += 1) {
        await addClient(added, {
          subscriptions: [
            { version: 1, renewsOn: "2026-10-01", plan: "v1" },
            { version: 2, renewsOn: "2026-10-05", plan: "v2" },
          ],
        });
      }
      handle.queryCounter.reset();
      await getItems(attention, headers);
      counts.push(handle.queryCounter.count);
    }
    console.info(`[TWL-3] D1 statements for 1/10/40 added relationships: ${counts.join(" / ")}`);
    expect(counts[1]).toBe(counts[0]);
    expect(counts[2]).toBe(counts[0]);
    // The whole request is one batched read (TWL-3: at most 2).
    expect(counts[0]).toBeLessThanOrEqual(2);
  });

  it("only the caller's own relationships are read", async () => {
    await addMany(6);
    const priya = await trainerHeaders("priya.coach@demo.fitbud.test");
    const priyaItems = await getItems<{ coachingRelationshipId: string }>(attention, priya);
    const rahulItems = await getItems<{ coachingRelationshipId: string }>(attention, headers);
    const rahulIds = new Set(rahulItems.map((i) => i.coachingRelationshipId));
    expect(priyaItems.every((i) => !rahulIds.has(i.coachingRelationshipId))).toBe(true);
    const priyaCandidates = await getItems<{ relationshipId: string }>(route, priya);
    const rahulCandidates = await getItems<{ relationshipId: string }>(route, headers);
    const rc = new Set(rahulCandidates.map((i) => i.relationshipId));
    expect(priyaCandidates.every((i) => !rc.has(i.relationshipId))).toBe(true);
  });
});
