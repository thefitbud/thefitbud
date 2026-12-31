import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../index.js";
import { drizzle } from "drizzle-orm/d1";
import { setTestDbOverride, type Db } from "../db/client.js";
import { createTestIdToken } from "../auth/firebase.js";
import { addDaysToLocalDate, formatLocalDate } from "@fitbud/core";
import type { Env } from "../types.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import * as schema from "../db/schema.js";



import {
  createMemoryDb as createSharedMemoryDb,
  type SqlJsCompatDatabase,
} from "../test-support/memory-db.js";


/**
 * Concurrent-edit ordering for this file's tests only (Z7-22). Returns a copy
 * of `db` whose first `parties` reads of `table` each run, then hold their
 * result until all `parties` have read. Every handler has its recordVersion
 * snapshot before any of them writes, so a 409 can only come from the
 * versioned update missing the row. Later reads pass straight through.
 */
function holdFirstReadsOf(db: Db, table: string, parties: number): Db {
  // drizzle() keeps the D1 binding on `$client`; the `Db` type omits it.
  const d1 = (db as Db & { $client: D1Database }).$client;
  const reads = new RegExp(`^select\\b[\\s\\S]*\\bfrom "${table}"`, "i");
  let arrived = 0;
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  async function hold<T>(result: T): Promise<T> {
    if (arrived >= parties) return result;
    arrived += 1;
    if (arrived >= parties) open();
    await opened;
    return result;
  }
  function wrap(statement: D1PreparedStatement): D1PreparedStatement {
    return {
      bind: (...values: unknown[]) => wrap(statement.bind(...values)),
      all: async () => hold(await statement.all()),
      raw: async () => hold(await statement.raw()),
      first: async (column?: string) => hold(await statement.first(column as string)),
      run: () => statement.run(),
    } as unknown as D1PreparedStatement;
  }
  const gated = {
    prepare: (query: string) => {
      const statement = d1.prepare(query);
      return reads.test(query) ? wrap(statement) : statement;
    },
    batch: (statements: D1PreparedStatement[]) => d1.batch(statements),
    exec: (query: string) => d1.exec(query),
    dump: () => d1.dump(),
  } as unknown as D1Database;
  return drizzle(gated, { schema });
}

async function createMemoryDb(): Promise<{
  db: Db;
  close: () => void;
  sqlite: SqlJsCompatDatabase;
}> {
  const handle = await createSharedMemoryDb();
  return { db: handle.db, close: handle.close, sqlite: handle.sqlite };
}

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

function sampleMealContent(photoRequired = false) {
  return {
    workoutDays: [],
    mealPrescriptions: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        order: 1,
        name: "Breakfast",
        mealType: "breakfast",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        localTime: "08:00",
        scheduleHint: "Morning",
        instructions: "Oats and eggs",
        photoRequired,
      },
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        order: 2,
        name: "Lunch",
        mealType: "lunch",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        localTime: "13:00",
        scheduleHint: "Midday",
        instructions: "Rice and dal",
        photoRequired: false,
      },
    ],
  };
}

/** Breakfast, lunch and dinner, so one day can hold confirm, skip and deviate. */
function threeMealContent() {
  const base = sampleMealContent();
  return {
    ...base,
    mealPrescriptions: [
      ...base.mealPrescriptions,
      {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        order: 3,
        name: "Dinner",
        mealType: "dinner",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        localTime: "20:00",
        scheduleHint: "Evening",
        instructions: "Roti and sabzi",
        photoRequired: false,
      },
    ],
  };
}

async function reachEffectiveMealPlan(
  suffix: string,
  options: {
    photoRequirement?: "none" | "selected_meals" | "all_meals";
    prescriptionPhotoRequired?: boolean;
    confirmationWindowHours?: number;
    content?: ReturnType<typeof sampleMealContent>;
  } = {},
) {
  const photoRequirement = options.photoRequirement ?? "none";
  const prescriptionPhotoRequired = options.prescriptionPhotoRequired ?? false;
  const confirmationWindowHours = options.confirmationWindowHours ?? 24;

  const trainer = await createTrainerSession(`meal-coach-${suffix}@example.com`);
  const created = await app.request(
    "/invitations",
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `inv-meal-${suffix}`,
      },
      body: JSON.stringify({
        recipientEmail: `meal-trainee-${suffix}@example.com`,
      }),
    },
    testEnv(),
  );
  const createdBody = (await created.json()) as { data: { token: string } };
  const traineeToken = createTestIdToken(
    `meal-trainee-${suffix}`,
    `meal-trainee-${suffix}@example.com`,
  );
  const accept = await app.request(
    "/invitations/accept",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${traineeToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        token: createdBody.data.token,
        timezone: "Asia/Kolkata",
      }),
    },
    testEnv(),
  );
  const acceptBody = (await accept.json()) as {
    data: { relationship: { id: string } };
  };
  const relationshipId = acceptBody.data.relationship.id;

  await app.request(
    `/onboarding/relationships/${relationshipId}/draft`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${traineeToken}`,
        "x-fitbud-role": "trainee",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        expectedVersion: 0,
        answers: {
          goals: "Recomp",
          relevant_history: "None",
          preferences: "Home food",
          schedule: "Evenings",
          limitations: "None",
        },
      }),
    },
    testEnv(),
  );
  await app.request(
    `/onboarding/relationships/${relationshipId}/submit`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${traineeToken}`,
        "x-fitbud-role": "trainee",
        "Content-Type": "application/json",
        "Idempotency-Key": `submit-meal-${suffix}`,
      },
      body: JSON.stringify({ expectedVersion: 1 }),
    },
    testEnv(),
  );
  await app.request(
    `/onboarding/relationships/${relationshipId}/review`,
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `review-meal-${suffix}`,
      },
      body: JSON.stringify({ outcome: "coaching_ready" }),
    },
    testEnv(),
  );

  await app.request(
    `/configurations/relationships/${relationshipId}/draft`,
    {
      method: "PUT",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        expectedVersion: 0,
        goalShort: "Nutrition adherence",
        workout: { sessionsPerWeek: 3, completionWindowHours: 24 },
        nutrition: {
          mealsPerDay: 2,
          confirmationWindowHours,
          photoRequirement,
        },
        checkin: { cadence: "weekly", dueWindowHours: 48 },
        tracking: {
          requireBodyWeight: false,
          requireProgressPhotos: false,
          requireSessionRpe: false,
        },
      }),
    },
    testEnv(),
  );
  await app.request(
    `/configurations/relationships/${relationshipId}/configure`,
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `cfg-meal-${suffix}`,
      },
      body: JSON.stringify({ expectedVersion: 1 }),
    },
    testEnv(),
  );
  await app.request(
    `/configurations/relationships/${relationshipId}/activate`,
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `act-meal-${suffix}`,
      },
      body: JSON.stringify({ expectedVersion: 1 }),
    },
    testEnv(),
  );

  const plan = await app.request(
    `/plans/relationships/${relationshipId}`,
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `plan-meal-${suffix}`,
      },
      body: JSON.stringify({
        title: "Nutrition foundation",
        content: options.content ?? sampleMealContent(prescriptionPhotoRequired),
      }),
    },
    testEnv(),
  );
  const planBody = (await plan.json()) as {
    data: {
      plan: { id: string };
      version: { id: string; recordVersion: number };
    };
  };
  await app.request(
    `/plans/${planBody.data.plan.id}/versions/${planBody.data.version.id}/publish`,
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `pub-meal-${suffix}`,
      },
      body: JSON.stringify({
        expectedRecordVersion: planBody.data.version.recordVersion,
        mode: "immediate",
      }),
    },
    testEnv(),
  );

  const today = formatLocalDate(new Date(), "Asia/Kolkata");
  const toDate = addDaysToLocalDate(today, 1);
  const generated = await app.request(
    `/meals/relationships/${relationshipId}/assignments/generate`,
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `gen-meal-${suffix}`,
      },
      body: JSON.stringify({ fromDate: today, toDate }),
    },
    testEnv(),
  );
  expect(generated.status).toBe(200);

  return {
    trainerCookie: trainer.cookie,
    traineeToken,
    relationshipId,
    planId: planBody.data.plan.id,
    versionId: planBody.data.version.id,
    today,
    toDate,
  };
}

describe("meal assignment and compliance", () => {
  let closeDb: () => void;
  let db: Db;
  let sqlite: SqlJsCompatDatabase;

  beforeEach(async () => {
    const memory = await createMemoryDb();
    closeDb = memory.close;
    db = memory.db;
    sqlite = memory.sqlite;
    setTestDbOverride(memory.db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    closeDb();
  });

  it("returns 401 for unauthenticated assignment list", async () => {
    const response = await app.request(
      "/meals/relationships/00000000-0000-4000-8000-000000000099/assignments",
      {},
      testEnv(),
    );
    expect(response.status).toBe(401);
  });

  it("rejects trainer confirming a trainee meal", async () => {
    const { trainerCookie, relationshipId, today, toDate } =
      await reachEffectiveMealPlan("auth");
    const listed = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${toDate}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as {
      data: { items: Array<{ id: string }> };
    };
    expect(listBody.data.items.length).toBeGreaterThan(0);

    const confirm = await app.request(
      `/meals/assignments/${listBody.data.items[0]!.id}/confirm`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "trainer-confirm",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(confirm.status).toBe(403);
  });

  it("runs confirm → deviate → skip; trainer compliance matches", async () => {
    const { trainerCookie, traineeToken, relationshipId, today, toDate } =
      await reachEffectiveMealPlan("loop", { content: threeMealContent() });

    const listed = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as {
      data: {
        items: Array<{ id: string; status: string; mealName: string }>;
      };
    };
    expect(listBody.data.items.length).toBe(3);
    expect(listBody.data.items.every((item) => item.status === "pending")).toBe(
      true,
    );

    const breakfast = listBody.data.items.find(
      (item) => item.mealName === "Breakfast",
    )!;
    const lunch = listBody.data.items.find((item) => item.mealName === "Lunch")!;

    const confirmed = await app.request(
      `/meals/assignments/${breakfast.id}/confirm`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "confirm-1",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(confirmed.status).toBe(200);
    const confirmedBody = (await confirmed.json()) as {
      data: { outcome: string };
    };
    expect(confirmedBody.data.outcome).toBe("confirmed");
    const storedCompliance = await db
      .select({ localDate: schema.mealCompliance.localDate })
      .from(schema.mealCompliance)
      .where(eq(schema.mealCompliance.assignmentId, breakfast.id));
    expect(storedCompliance).toEqual([{ localDate: today }]);

    const duplicate = await app.request(
      `/meals/assignments/${breakfast.id}/confirm`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "confirm-2",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(duplicate.status).toBe(409);

    const skipped = await app.request(
      `/meals/assignments/${lunch.id}/skip`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "skip-1",
        },
        body: JSON.stringify({ notes: "Not hungry" }),
      },
      testEnv(),
    );
    expect(skipped.status).toBe(200);

    const dinner = listBody.data.items.find(
      (item) => item.mealName === "Dinner",
    )!;
    const deviate = await app.request(
      `/meals/assignments/${dinner.id}/deviate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "deviate-1",
        },
        body: JSON.stringify({
          deviationKind: "restaurant",
          notes: "Ordered grilled chicken",
        }),
      },
      testEnv(),
    );
    expect(deviate.status).toBe(200);

    const compliance = await app.request(
      `/meals/relationships/${relationshipId}/compliance?fromDate=${today}&toDate=${toDate}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(compliance.status).toBe(200);
    const complianceBody = (await compliance.json()) as {
      data: {
        totals: {
          confirmed: number;
          skipped: number;
          modified: number;
        };
        items: Array<{ status: string; mealName: string }>;
      };
    };
    expect(complianceBody.data.totals.confirmed).toBe(1);
    expect(complianceBody.data.totals.skipped).toBe(1);
    expect(complianceBody.data.totals.modified).toBe(1);
  });

  describe("log-time bounds (EC1 rule 2)", () => {
    async function setup(suffix: string) {
      // D-MFX2-3: the window closes N hours after the planned time. 16 h after
      // the 08:00 breakfast is the next local midnight, which these cases need.
      const plan = await reachEffectiveMealPlan(suffix, {
        content: threeMealContent(),
        confirmationWindowHours: 16,
      });
      const listed = await app.request(
        `/meals/relationships/${plan.relationshipId}/assignments?fromDate=${plan.today}&toDate=${plan.toDate}`,
        {
          headers: {
            Authorization: `Bearer ${plan.traineeToken}`,
            "x-fitbud-role": "trainee",
          },
        },
        testEnv(),
      );
      const items = (
        (await listed.json()) as {
          data: {
            items: Array<{
              id: string;
              mealName: string;
              localDate: string;
              windowStartsAt: string;
            }>;
          };
        }
      ).data.items;
      const meal = (name: string, localDate = plan.today) =>
        items.find((i) => i.mealName === name && i.localDate === localDate)!;
      const deviate = (
        assignmentId: string,
        key: string,
        clientLoggedAt?: string,
      ) =>
        app.request(
          `/meals/assignments/${assignmentId}/deviate`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify({
              deviationKind: "restaurant",
              notes: "Ordered grilled chicken",
              ...(clientLoggedAt ? { clientLoggedAt } : {}),
            }),
          },
          testEnv(),
        );
      const confirm = (assignmentId: string, key: string) =>
        app.request(
          `/meals/assignments/${assignmentId}/confirm`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify({}),
          },
          testEnv(),
        );
      return { plan, meal, deviate, confirm };
    }

    const MIN = 60 * 1000;

    it("rejects a log more than 5 minutes in the future and accepts one within drift", async () => {
      const { meal, deviate } = await setup("lt-future");
      const breakfast = meal("Breakfast");
      const tooFar = await deviate(
        breakfast.id,
        "lt-future-1",
        new Date(Date.now() + 6 * MIN).toISOString(),
      );
      expect(tooFar.status).toBe(422);
      expect(
        ((await tooFar.json()) as { error: { code: string } }).error.code,
      ).toBe("LOG_TIME_IN_FUTURE");

      const withinDrift = await deviate(
        breakfast.id,
        "lt-future-2",
        new Date(Date.now() + 4 * MIN).toISOString(),
      );
      expect(withinDrift.status).toBe(200);
    });

    it("rejects a log before the meal window starts and accepts exactly at the start", async () => {
      const { meal, deviate } = await setup("lt-before");
      const lunch = meal("Lunch");
      const early = await deviate(
        lunch.id,
        "lt-before-1",
        new Date(Date.parse(lunch.windowStartsAt) - 1000).toISOString(),
      );
      expect(early.status).toBe(422);
      expect(
        ((await early.json()) as { error: { code: string } }).error.code,
      ).toBe("LOG_TIME_BEFORE_WINDOW");

      const atStart = await deviate(lunch.id, "lt-before-2", lunch.windowStartsAt);
      expect(atStart.status).toBe(200);
    });

    it("rejects confirming tomorrow's meal: the day has not started (FUTURE_DAY)", async () => {
      const { plan, meal, confirm } = await setup("lt-tomorrow");
      const tomorrowBreakfast = meal("Breakfast", plan.toDate);
      const response = await confirm(tomorrowBreakfast.id, "lt-tomorrow-1");
      expect(response.status).toBe(422);
      // D-W12-7 (Z12-39): a later day is view only; that wins over the window bound.
      expect(
        ((await response.json()) as { error: { code: string } }).error.code,
      ).toBe("FUTURE_DAY");
      const stored = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, tomorrowBreakfast.id));
      expect(stored).toEqual([]);
    });

    it("accepts a delayed offline delivery judged on when the log was made", async () => {
      const { meal, deviate } = await setup("lt-offline");
      const dinner = meal("Dinner");
      // Made partway through today's window; the server receives it now, well
      // after it was made.
      const start = Date.parse(dinner.windowStartsAt);
      const madeAt = new Date(start + (Date.now() - start) / 2).toISOString();
      const delivered = await deviate(dinner.id, "lt-offline-1", madeAt);
      expect(delivered.status).toBe(200);
      const [row] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, dinner.id));
      expect(row?.clientLoggedAt).toBe(madeAt);
      // D-MFX1-39: like confirm and skip, it is logged when it was made.
      expect(row?.loggedAt).toBe(madeAt);
      expect(row!.createdAt > madeAt).toBe(true);
    });

    function pinServerNow(iso: string): () => void {
      const globals = globalThis as { FITBUD_NOW?: string };
      const previous = globals.FITBUD_NOW;
      globals.FITBUD_NOW = iso;
      return () => {
        if (previous === undefined) delete globals.FITBUD_NOW;
        else globals.FITBUD_NOW = previous;
      };
    }

    it("accepts confirm and skip made just before Kolkata midnight when the server receives them the next day", async () => {
      const { plan, meal } = await setup("lt-midnight");
      const zone = "Asia/Kolkata";
      const breakfast = meal("Breakfast");
      const lunch = meal("Lunch");
      const [windowRow] = await db
        .select()
        .from(schema.mealAssignments)
        .where(eq(schema.mealAssignments.id, breakfast.id));
      expect(windowRow).toBeTruthy();
      const windowEndsAt = windowRow!.windowEndsAt;
      expect(formatLocalDate(new Date(windowEndsAt), zone)).toBe(
        addDaysToLocalDate(breakfast.localDate, 1),
      );
      const clientLoggedAt = new Date(
        Date.parse(windowEndsAt) - 60_000,
      ).toISOString();
      const serverReceivedAt = new Date(
        Date.parse(windowEndsAt) + 2 * 60_000,
      ).toISOString();
      expect(formatLocalDate(new Date(clientLoggedAt), zone)).toBe(
        breakfast.localDate,
      );
      expect(formatLocalDate(new Date(serverReceivedAt), zone)).not.toBe(
        breakfast.localDate,
      );

      const send = (path: "confirm" | "skip", id: string, key: string, body: Record<string, unknown>) =>
        app.request(
          `/meals/assignments/${id}/${path}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify(body),
          },
          testEnv(),
        );

      const restore = pinServerNow(serverReceivedAt);
      try {
        const confirmed = await send("confirm", breakfast.id, "lt-midnight-confirm", {
          clientLoggedAt,
        });
        expect(confirmed.status).toBe(200);
        const skipped = await send("skip", lunch.id, "lt-midnight-skip", {
          clientLoggedAt,
        });
        expect(skipped.status).toBe(200);
      } finally {
        restore();
      }

      for (const [assignmentId, outcome] of [
        [breakfast.id, "confirmed"],
        [lunch.id, "skipped"],
      ] as const) {
        const [row] = await db
          .select()
          .from(schema.mealCompliance)
          .where(eq(schema.mealCompliance.assignmentId, assignmentId));
        expect(row?.clientLoggedAt).toBe(clientLoggedAt);
        expect(row?.loggedAt).toBe(clientLoggedAt);
        expect(row?.loggedLate).toBe(false);
        expect(row?.localDate).toBe(breakfast.localDate);
        expect(formatLocalDate(new Date(row!.loggedAt), zone)).toBe(
          breakfast.localDate,
        );
        expect(row?.outcome).toBe(outcome);

        const viewed = await app.request(
          `/meals/assignments/${assignmentId}`,
          {
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
            },
          },
          testEnv(),
        );
        expect(viewed.status).toBe(200);
        expect(
          ((await viewed.json()) as { data: { status: string } }).data.status,
        ).toBe(outcome);
      }
    });

    it("stores an offset near-midnight client time as UTC so late status stays on the client day", async () => {
      const { plan, meal } = await setup("lt-offset-status");
      const zone = "Asia/Kolkata";
      const breakfast = meal("Breakfast");
      const [windowRow] = await db
        .select()
        .from(schema.mealAssignments)
        .where(eq(schema.mealAssignments.id, breakfast.id));
      const windowEndsAt = windowRow!.windowEndsAt;
      const clientMs = Date.parse(windowEndsAt) - 60_000;
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(clientMs));
      const part = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((item) => item.type === type)!.value;
      const offset = `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}+05:30`;
      const canonical = new Date(offset).toISOString();
      const serverReceivedAt = new Date(
        Date.parse(windowEndsAt) + 2 * 60_000,
      ).toISOString();
      // The raw offset sorts after the Zulu window end even though it is earlier.
      expect(offset > windowEndsAt).toBe(true);
      expect(canonical <= windowEndsAt).toBe(true);
      expect(formatLocalDate(new Date(canonical), zone)).toBe(breakfast.localDate);

      const restore = pinServerNow(serverReceivedAt);
      let response: Response;
      try {
        response = await app.request(
          `/meals/assignments/${breakfast.id}/confirm`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": "lt-offset-1",
            },
            body: JSON.stringify({ clientLoggedAt: offset }),
          },
          testEnv(),
        );
      } finally {
        restore();
      }
      expect(response.status).toBe(200);
      const [row] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, breakfast.id));
      expect(row?.loggedAt).toBe(canonical);
      expect(row?.clientLoggedAt).toBe(canonical);
      expect(row!.loggedAt <= windowEndsAt).toBe(true);
      expect(row?.loggedLate).toBe(false);
      expect(formatLocalDate(new Date(row!.loggedAt), zone)).toBe(
        breakfast.localDate,
      );
      const viewed = await app.request(
        `/meals/assignments/${breakfast.id}`,
        {
          headers: {
            Authorization: `Bearer ${plan.traineeToken}`,
            "x-fitbud-role": "trainee",
          },
        },
        testEnv(),
      );
      expect(
        ((await viewed.json()) as { data: { status: string } }).data.status,
      ).toBe("confirmed");
    });

    it("without a client log time, a post-midnight receive is judged on the server day", async () => {
      const { plan, meal } = await setup("lt-midnight-server");
      const zone = "Asia/Kolkata";
      const dinner = meal("Dinner");
      const [windowRow] = await db
        .select()
        .from(schema.mealAssignments)
        .where(eq(schema.mealAssignments.id, dinner.id));
      const serverReceivedAt = new Date(
        Date.parse(windowRow!.windowEndsAt) + 2 * 60_000,
      ).toISOString();
      const restore = pinServerNow(serverReceivedAt);
      let response: Response;
      try {
        response = await app.request(
          `/meals/assignments/${dinner.id}/confirm`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": "lt-midnight-server-1",
            },
            body: JSON.stringify({}),
          },
          testEnv(),
        );
      } finally {
        restore();
      }
      expect(response.status).toBe(200);
      const [row] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, dinner.id));
      expect(row?.clientLoggedAt).toBeNull();
      expect(row?.loggedAt).toBe(serverReceivedAt);
      expect(row?.loggedLate).toBe(true);
      expect(formatLocalDate(new Date(row!.loggedAt), zone)).not.toBe(
        dinner.localDate,
      );
      const viewed = await app.request(
        `/meals/assignments/${dinner.id}`,
        {
          headers: {
            Authorization: `Bearer ${plan.traineeToken}`,
            "x-fitbud-role": "trainee",
          },
        },
        testEnv(),
      );
      expect(
        ((await viewed.json()) as { data: { status: string } }).data.status,
      ).toBe("logged_later");
    });

    it("rejects confirm and skip client times outside the bounds", async () => {
      const { plan, meal } = await setup("lt-client-bounds");
      const breakfast = meal("Breakfast");
      const lunch = meal("Lunch");
      const send = (
        path: "confirm" | "skip",
        id: string,
        key: string,
        clientLoggedAt: string,
      ) =>
        app.request(
          `/meals/assignments/${id}/${path}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${plan.traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify({ clientLoggedAt }),
          },
          testEnv(),
        );
      const early = await send(
        "confirm",
        breakfast.id,
        "lt-client-bounds-1",
        new Date(Date.parse(breakfast.windowStartsAt) - 1000).toISOString(),
      );
      expect(early.status).toBe(422);
      const earlyError = (
        (await early.json()) as { error: { code: string; message: string } }
      ).error;
      expect(earlyError.code).toBe("LOG_TIME_BEFORE_WINDOW");
      expect(earlyError.message).toBe(
        "The log time is before this item's window opened.",
      );
      const ahead = await send(
        "skip",
        lunch.id,
        "lt-client-bounds-2",
        new Date(Date.now() + 6 * MIN).toISOString(),
      );
      expect(ahead.status).toBe(422);
      expect(
        ((await ahead.json()) as { error: { code: string } }).error.code,
      ).toBe("LOG_TIME_IN_FUTURE");
      const stored = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, breakfast.id));
      expect(stored).toEqual([]);
    });

    it("rejects a confirm client log time that is not a timestamp", async () => {
      const { plan, meal } = await setup("lt-bad-time");
      const breakfast = meal("Breakfast");
      const response = await app.request(
        `/meals/assignments/${breakfast.id}/confirm`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${plan.traineeToken}`,
            "x-fitbud-role": "trainee",
            "Content-Type": "application/json",
            "Idempotency-Key": "lt-bad-time-1",
          },
          body: JSON.stringify({ clientLoggedAt: "not-a-time" }),
        },
        testEnv(),
      );
      expect(response.status).toBe(400);
      const error = (
        (await response.json()) as { error: { code: string; message: string } }
      ).error;
      expect(error.code).toBe("INVALID_REQUEST");
      expect(error.message).toBe("Invalid confirm request.");
      expect(error.message).not.toContain("not-a-time");
      const stored = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, breakfast.id));
      expect(stored).toEqual([]);
    });

    async function midnightTimes(assignmentId: string) {
      const [windowRow] = await db
        .select()
        .from(schema.mealAssignments)
        .where(eq(schema.mealAssignments.id, assignmentId));
      const windowEndsAt = windowRow!.windowEndsAt;
      return {
        clientLoggedAt: new Date(Date.parse(windowEndsAt) - 60_000).toISOString(),
        serverReceivedAt: new Date(
          Date.parse(windowEndsAt) + 2 * 60_000,
        ).toISOString(),
      };
    }

    function sender(traineeToken: string) {
      return (
        path: "confirm" | "skip",
        id: string,
        key: string,
        body: Record<string, unknown>,
      ) =>
        app.request(
          `/meals/assignments/${id}/${path}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${traineeToken}`,
              "x-fitbud-role": "trainee",
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify(body),
          },
          testEnv(),
        );
    }

    it("replays a confirm or skip retry with the same client time and rejects a changed one", async () => {
      const { plan, meal } = await setup("lt-idem");
      const breakfast = meal("Breakfast");
      const lunch = meal("Lunch");
      const { clientLoggedAt, serverReceivedAt } = await midnightTimes(
        breakfast.id,
      );
      const otherTime = new Date(
        Date.parse(clientLoggedAt) - 60_000,
      ).toISOString();
      const send = sender(plan.traineeToken);

      const restore = pinServerNow(serverReceivedAt);
      try {
        for (const [path, id] of [
          ["confirm", breakfast.id],
          ["skip", lunch.id],
        ] as const) {
          const key = `lt-idem-${path}`;
          const first = await send(path, id, key, { clientLoggedAt });
          expect(first.status).toBe(200);
          const firstBody = await first.json();

          const replay = await send(path, id, key, { clientLoggedAt });
          expect(replay.status).toBe(200);
          expect(await replay.json()).toEqual(firstBody);

          for (const changed of [{ clientLoggedAt: otherTime }, {}]) {
            const conflict = await send(path, id, key, changed);
            expect(conflict.status).toBe(409);
            expect(
              ((await conflict.json()) as { error: { code: string } }).error
                .code,
            ).toBe("IDEMPOTENCY_KEY_REUSE");
          }

          const rows = await db
            .select()
            .from(schema.mealCompliance)
            .where(eq(schema.mealCompliance.assignmentId, id));
          expect(rows).toHaveLength(1);
          // Stored log time follows the client; createdAt is the receive time.
          expect(rows[0]?.loggedAt).toBe(clientLoggedAt);
          expect(rows[0]?.createdAt).toBe(serverReceivedAt);
        }
      } finally {
        restore();
      }
    });

    it("stores an offset client time as the same UTC instant", async () => {
      const { plan, meal } = await setup("lt-offset");
      const breakfast = meal("Breakfast");
      const { clientLoggedAt, serverReceivedAt } = await midnightTimes(
        breakfast.id,
      );
      // The same instant written as Kolkata wall time (UTC+05:30).
      const kolkataWall = new Date(Date.parse(clientLoggedAt) + 330 * 60_000)
        .toISOString()
        .replace("Z", "+05:30");
      const restore = pinServerNow(serverReceivedAt);
      let response: Response;
      try {
        response = await sender(plan.traineeToken)(
          "confirm",
          breakfast.id,
          "lt-offset-1",
          { clientLoggedAt: kolkataWall },
        );
      } finally {
        restore();
      }
      expect(response.status).toBe(200);
      const [row] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, breakfast.id));
      expect(row?.loggedAt).toBe(clientLoggedAt);
      expect(row?.loggedLate).toBe(false);
      expect(row?.createdAt).toBe(serverReceivedAt);
    });

    it("keeps an ended relationship read-only when a client time is sent", async () => {
      const { plan, meal } = await setup("lt-ended");
      const breakfast = meal("Breakfast");
      const endedAt = new Date().toISOString();
      await db
        .update(schema.coachingRelationships)
        .set({ status: "ended", endedAt, updatedAt: endedAt })
        .where(eq(schema.coachingRelationships.id, plan.relationshipId));
      const response = await sender(plan.traineeToken)(
        "confirm",
        breakfast.id,
        "lt-ended-1",
        { clientLoggedAt: breakfast.windowStartsAt },
      );
      expect(response.status).toBe(409);
      expect(
        ((await response.json()) as { error: { code: string } }).error.code,
      ).toBe("RELATIONSHIP_ENDED");
      const stored = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, breakfast.id));
      expect(stored).toEqual([]);
    });
  });

  it("a photo the plan asks for never holds the log back; it is attached after (D-W14-19)", async () => {
    const required = await reachEffectiveMealPlan("photo-req", {
      photoRequirement: "selected_meals",
      prescriptionPhotoRequired: true,
    });
    const listed = await app.request(
      `/meals/relationships/${required.relationshipId}/assignments?fromDate=${required.today}&toDate=${required.today}`,
      {
        headers: {
          Authorization: `Bearer ${required.traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const listBody = (await listed.json()) as {
      data: {
        items: Array<{ id: string; mealName: string; photoRequired: boolean }>;
      };
    };
    const breakfast = listBody.data.items.find(
      (item) => item.mealName === "Breakfast",
    )!;
    expect(breakfast.photoRequired).toBe(true);

    const send = (path: string, key: string, payload: unknown) =>
      app.request(
        path,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${required.traineeToken}`,
            "x-fitbud-role": "trainee",
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify(payload),
        },
        testEnv(),
      );
    const uploadPhoto = async (key: string): Promise<string> => {
      const target = await app.request(
        "/files/upload-targets",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${required.traineeToken}`,
            "x-fitbud-role": "trainee",
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify({
            coachingRelationshipId: required.relationshipId,
            mediaType: "meal_photo",
            contentType: "image/png",
          }),
        },
        testEnv(),
      );
      expect(target.status).toBe(200);
      const targetBody = (await target.json()) as {
        data: { mediaAsset: { id: string }; uploadUrl: string };
      };
      const uploaded = await app.request(
        targetBody.data.uploadUrl,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${required.traineeToken}`,
            "x-fitbud-role": "trainee",
            "Content-Type": "image/png",
          },
          body: Uint8Array.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00,
            0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00,
            0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
            0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63,
            0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x00, 0x03, 0x00, 0x01, 0x00, 0x05,
            0xfe, 0xd4, 0xef, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
            0xae, 0x42, 0x60, 0x82,
          ]),
        },
        testEnv(),
      );
      expect(uploaded.status).toBe(200);
      return targetBody.data.mediaAsset.id;
    };

    // What the app sends: the log first, then the photo onto the entry.
    const logged = await send(`/meals/assignments/${breakfast.id}/confirm`, "photo-later", {
      photoIntent: null,
    });
    expect(logged.status).toBe(200);
    const loggedBody = (await logged.json()) as {
      data: { id: string; mediaAssetId: string | null };
    };
    expect(loggedBody.data.mediaAssetId).toBeNull();
    const breakfastPhoto = await uploadPhoto("breakfast-photo-target");
    const attached = await send(
      `/meals/logs/${loggedBody.data.id}/photo`,
      "breakfast-photo",
      { mediaAssetId: breakfastPhoto },
    );
    expect(attached.status).toBe(200);
    expect(((await attached.json()) as { data: { mediaAssetId: string } }).data.mediaAssetId).toBe(
      breakfastPhoto,
    );

    const lunch = listBody.data.items.find((item) => item.mealName === "Lunch")!;
    expect(lunch.photoRequired).toBe(false);
    const lunchPhoto = await uploadPhoto("lunch-photo-target");
    const withPhoto = await send(`/meals/assignments/${lunch.id}/confirm`, "lunch-ok", {
      photoIntent: {
        notedAt: new Date().toISOString(),
        mediaAssetId: lunchPhoto,
        contentType: "image/png",
        clientRef: "local-draft-1",
      },
    });
    expect(withPhoto.status).toBe(200);
  });

  it("derives overdue and logged_later from window + compliance", async () => {
    const { traineeToken, relationshipId, today } =
      await reachEffectiveMealPlan("overdue", {
        confirmationWindowHours: 1,
      });

    const listed = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const listBody = (await listed.json()) as {
      data: { items: Array<{ id: string; mealName: string }> };
    };
    const breakfast = listBody.data.items.find(
      (item) => item.mealName === "Breakfast",
    )!;
    const lunch = listBody.data.items.find((item) => item.mealName === "Lunch")!;

    await db
      .update(schema.mealAssignments)
      .set({
        windowEndsAt: "2020-01-01T00:00:00.000Z",
      })
      .where(eq(schema.mealAssignments.id, breakfast.id));
    await db
      .update(schema.mealAssignments)
      .set({
        windowEndsAt: "2020-01-01T00:00:00.000Z",
      })
      .where(eq(schema.mealAssignments.id, lunch.id));

    const overdueList = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const overdueBody = (await overdueList.json()) as {
      data: { items: Array<{ id: string; status: string }> };
    };
    expect(
      overdueBody.data.items.every((item) => item.status === "overdue"),
    ).toBe(true);

    const lateConfirm = await app.request(
      `/meals/assignments/${breakfast.id}/confirm`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "late-confirm",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(lateConfirm.status).toBe(200);

    const after = await app.request(
      `/meals/assignments/${breakfast.id}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const afterBody = (await after.json()) as {
      data: { status: string };
    };
    expect(afterBody.data.status).toBe("logged_later");
  });

  it("ignores schedule hint when a meal has no applicable weekdays", async () => {
    const hinted = sampleMealContent();
    hinted.mealPrescriptions = [
      {
        ...hinted.mealPrescriptions[0]!,
        applicableWeekdays: [],
        scheduleHint: "Every morning",
      },
      // A plan with no meal on any day can't be published (D-WEB-10).
      {
        ...hinted.mealPrescriptions[0]!,
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        order: 2,
        name: "Scheduled snack",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
      },
    ];
    const { trainerCookie, relationshipId, today, toDate } = await reachEffectiveMealPlan(
      "hint",
      { content: hinted },
    );
    const listed = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${toDate}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    const items = ((await listed.json()) as { data: { items: unknown[] } }).data.items;
    expect(items.length).toBeGreaterThan(0);
    expect(
      new Set((items as Array<{ mealName: string }>).map((item) => item.mealName)),
    ).toEqual(new Set(["Scheduled snack"]));
  });

  it("supersedes only today's unstarted meals when the diet scope is today only", async () => {
    const {
      trainerCookie,
      traineeToken,
      relationshipId,
      planId,
      versionId,
      today,
      toDate,
    } = await reachEffectiveMealPlan("diet-scope");
    const draft = await app.request(
      `/plans/${planId}/versions`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-draft-today",
        },
        body: JSON.stringify({ sourceVersionId: versionId, asAdjustment: true }),
      },
      testEnv(),
    );
    expect(draft.status).toBe(201);
    const draftBody = (await draft.json()) as {
      data: { id: string; recordVersion: number };
    };
    const changed = sampleMealContent();
    changed.mealPrescriptions[1]!.name = "Late lunch";
    const saved = await app.request(
      `/plans/${planId}/versions/${draftBody.data.id}`,
      {
        method: "PUT",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          expectedRecordVersion: draftBody.data.recordVersion,
          content: changed,
        }),
      },
      testEnv(),
    );
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as { data: { recordVersion: number } };
    const published = await app.request(
      `/plans/${planId}/versions/${draftBody.data.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-publish-today",
        },
        body: JSON.stringify({
          expectedRecordVersion: savedBody.data.recordVersion,
          mode: "immediate",
          dietScope: "today_only",
        }),
      },
      testEnv(),
    );
    expect(published.status).toBe(200);

    const tomorrow = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${toDate}&toDate=${toDate}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    const tomorrowItems = (
      (await tomorrow.json()) as {
        data: { items: Array<{ planVersionId: string; scheduleStatus: string }> };
      }
    ).data.items;
    expect(tomorrowItems.length).toBe(2);
    expect(tomorrowItems.every((item) => item.planVersionId === versionId)).toBe(true);
    expect(tomorrowItems.every((item) => item.scheduleStatus === "scheduled")).toBe(true);

    const generated = await app.request(
      `/meals/relationships/${relationshipId}/assignments/generate`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-gen-today",
        },
        body: JSON.stringify({
          fromDate: today,
          toDate,
          dietScope: "today_only",
        }),
      },
      testEnv(),
    );
    expect(generated.status).toBe(200);
    expect(((await generated.json()) as { data: { created: number } }).data.created).toBe(2);

    const todayListed = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    const todayItems = (
      (await todayListed.json()) as {
        data: {
          items: Array<{ id: string; mealName: string; planVersionId: string }>;
        };
      }
    ).data.items;
    expect(todayItems.every((item) => item.planVersionId === draftBody.data.id)).toBe(true);
    expect(todayItems.some((item) => item.mealName === "Late lunch")).toBe(true);

    const breakfast = todayItems.find((item) => item.mealName === "Breakfast")!;
    const confirmed = await app.request(
      `/meals/assignments/${breakfast.id}/confirm`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "confirm-protect",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(confirmed.status).toBe(200);

    const nextDraft = await app.request(
      `/plans/${planId}/versions`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-draft-onward",
        },
        body: JSON.stringify({ sourceVersionId: draftBody.data.id, asAdjustment: true }),
      },
      testEnv(),
    );
    const nextBody = (await nextDraft.json()) as {
      data: { id: string; recordVersion: number };
    };
    const onward = sampleMealContent();
    onward.mealPrescriptions[0]!.name = "Early breakfast";
    const onwardSaved = await app.request(
      `/plans/${planId}/versions/${nextBody.data.id}`,
      {
        method: "PUT",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          expectedRecordVersion: nextBody.data.recordVersion,
          content: onward,
        }),
      },
      testEnv(),
    );
    const onwardSavedBody = (await onwardSaved.json()) as {
      data: { recordVersion: number };
    };
    const onwardPublished = await app.request(
      `/plans/${planId}/versions/${nextBody.data.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-publish-onward",
        },
        body: JSON.stringify({
          expectedRecordVersion: onwardSavedBody.data.recordVersion,
          mode: "immediate",
          dietScope: "today_onward",
        }),
      },
      testEnv(),
    );
    expect(onwardPublished.status).toBe(200);
    const kept = await app.request(
      `/meals/assignments/${breakfast.id}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const keptBody = (await kept.json()) as {
      data: { planVersionId: string; scheduleStatus: string };
    };
    expect(keptBody.data.planVersionId).toBe(draftBody.data.id);
    expect(keptBody.data.scheduleStatus).toBe("scheduled");
  });

  it("omits a superseded meal from the trainee current list and keeps it readable for the owning trainer", async () => {
    const { trainerCookie, traineeToken, relationshipId, planId, versionId, today, toDate } =
      await reachEffectiveMealPlan("hide-superseded");
    const before = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${toDate}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const beforeItems = (
      (await before.json()) as { data: { items: Array<{ id: string }> } }
    ).data.items;
    expect(beforeItems.length).toBeGreaterThan(0);
    const supersededId = beforeItems[0]!.id;

    const draft = await app.request(
      `/plans/${planId}/versions`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-draft-hide-superseded",
        },
        body: JSON.stringify({ sourceVersionId: versionId, asAdjustment: true }),
      },
      testEnv(),
    );
    expect(draft.status).toBe(201);
    const draftBody = (await draft.json()) as {
      data: { id: string; recordVersion: number };
    };
    const changed = sampleMealContent();
    changed.mealPrescriptions[0]!.name = "Early breakfast";
    const saved = await app.request(
      `/plans/${planId}/versions/${draftBody.data.id}`,
      {
        method: "PUT",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          expectedRecordVersion: draftBody.data.recordVersion,
          content: changed,
        }),
      },
      testEnv(),
    );
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as { data: { recordVersion: number } };
    const published = await app.request(
      `/plans/${planId}/versions/${draftBody.data.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-publish-hide-superseded",
        },
        body: JSON.stringify({
          expectedRecordVersion: savedBody.data.recordVersion,
          mode: "immediate",
          dietScope: "today_onward",
        }),
      },
      testEnv(),
    );
    expect(published.status).toBe(200);

    const current = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${toDate}`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    const currentItems = (
      (await current.json()) as {
        data: { items: Array<{ id: string; scheduleStatus: string }> };
      }
    ).data.items;
    expect(currentItems.some((item) => item.id === supersededId)).toBe(false);
    expect(currentItems.every((item) => item.scheduleStatus === "scheduled")).toBe(true);

    const history = await app.request(
      `/meals/assignments/${supersededId}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(history.status).toBe(200);
    const historyBody = (await history.json()) as {
      data: { id: string; scheduleStatus: string; planVersionId: string };
    };
    expect(historyBody.data.id).toBe(supersededId);
    expect(historyBody.data.planVersionId).toBe(versionId);
    expect(historyBody.data.scheduleStatus).toBe("superseded");

    const retained = await db
      .select()
      .from(schema.mealAssignments)
      .where(eq(schema.mealAssignments.id, supersededId));
    expect(retained).toHaveLength(1);
    expect(retained[0]?.scheduleStatus).toBe("superseded");
  });

  it("rejects meal generation after the relationship ends", async () => {
    const { trainerCookie, relationshipId } = await reachEffectiveMealPlan("ended-meals");
    const now = new Date().toISOString();
    await db
      .update(schema.coachingRelationships)
      .set({ status: "ended", endedAt: now, updatedAt: now })
      .where(eq(schema.coachingRelationships.id, relationshipId));
    const generated = await app.request(
      `/meals/relationships/${relationshipId}/assignments/generate`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-gen-ended",
        },
        body: JSON.stringify({ window: "next_calendar_week" }),
      },
      testEnv(),
    );
    expect(generated.status).toBe(409);
    expect(((await generated.json()) as { error: { code: string } }).error.code).toBe(
      "RELATIONSHIP_ENDED",
    );
    const history = await app.request(
      `/meals/relationships/${relationshipId}/assignments`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(history.status).toBe(200);
  });

  it("recreates unlogged meal slots after publish when today is partially logged", async () => {
    const { trainerCookie, traineeToken, relationshipId, planId, today } =
      await reachEffectiveMealPlan("partial-today");
    const listed = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    const before = (
      (await listed.json()) as {
        data: {
          items: Array<{ id: string; mealName: string; planVersionId: string }>;
        };
      }
    ).data.items;
    expect(before.length).toBe(2);
    const breakfast = before.find((item) => item.mealName === "Breakfast")!;
    const lunchBefore = before.find((item) => item.mealName === "Lunch")!;
    const effectiveVersionId = breakfast.planVersionId;

    const confirm = await app.request(
      `/meals/assignments/${breakfast.id}/confirm`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
          "Content-Type": "application/json",
          "Idempotency-Key": "confirm-partial-today",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(confirm.status).toBe(200);

    const draftRes = await app.request(
      `/plans/${planId}/versions`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "meal-draft-partial-today",
        },
        body: JSON.stringify({
          sourceVersionId: effectiveVersionId,
          asAdjustment: true,
        }),
      },
      testEnv(),
    );
    expect(draftRes.status).toBe(201);
    const next = (await draftRes.json()) as {
      data: { id: string; recordVersion: number };
    };

    const dry = await app.request(
      `/plans/${planId}/versions/${next.data.id}/assign`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "assign-partial-dry",
        },
        body: JSON.stringify({
          window: 7,
          effectiveFrom: new Date().toISOString(),
          dietChangeScope: "today_onward",
          dryRun: true,
          notifyClient: false,
        }),
      },
      testEnv(),
    );
    expect(dry.status).toBe(200);
    const dryBody = (await dry.json()) as {
      data: {
        replaced: { workouts: number; meals: number };
        created: { workouts: number; meals: number };
      };
    };
    expect(dryBody.data.replaced.meals).toBeGreaterThan(0);
    expect(dryBody.data.created.meals).toBeGreaterThan(0);

    const assigned = await app.request(
      `/plans/${planId}/versions/${next.data.id}/assign`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "assign-partial-real",
        },
        body: JSON.stringify({
          window: 7,
          effectiveFrom: new Date().toISOString(),
          dietChangeScope: "today_onward",
          dryRun: false,
          notifyClient: false,
        }),
      },
      testEnv(),
    );
    expect(assigned.status).toBe(200);
    const assignedBody = (await assigned.json()) as {
      data: {
        replaced: { workouts: number; meals: number };
        created: { workouts: number; meals: number };
      };
    };
    // Dry-run must count today's recreated unlogged slots the same as publish.
    expect(dryBody.data.created.meals).toBe(assignedBody.data.created.meals);
    expect(dryBody.data.replaced.meals).toBe(assignedBody.data.replaced.meals);

    const after = await app.request(
      `/meals/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    const afterItems = (
      (await after.json()) as {
        data: {
          items: Array<{
            id: string;
            mealName: string;
            planVersionId: string;
            compliance: { outcome: string } | null;
          }>;
        };
      }
    ).data.items;
    expect(afterItems.length).toBe(2);
    const keptBreakfast = afterItems.find((item) => item.mealName === "Breakfast");
    const lunch = afterItems.find((item) => item.mealName === "Lunch");
    expect(keptBreakfast?.id).toBe(breakfast.id);
    expect(keptBreakfast?.compliance).not.toBeNull();
    expect(lunch).toBeTruthy();
    expect(lunch!.id).not.toBe(lunchBefore.id);
    expect(lunch!.planVersionId).toBe(next.data.id);
  });

  describe("coach log is one transaction (Z7-22)", () => {
    async function putMeal(
      assignmentId: string,
      date: string,
      cookie: string,
      key: string,
      body: Record<string, unknown>,
    ) {
      const response = await app.request(
        `/meals/compliance/${assignmentId}/${date}`,
        {
          method: "PUT",
          headers: {
            Cookie: cookie,
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify(body),
        },
        testEnv(),
      );
      const text = await response.text();
      return {
        status: response.status,
        body: (text ? JSON.parse(text) : null) as {
          data?: { id: string; recordVersion: number; outcome: string };
          error?: { code: string };
        },
      };
    }

    async function todayMeal(relationshipId: string, today: string) {
      const rows = await db
        .select()
        .from(schema.mealAssignments)
        .where(eq(schema.mealAssignments.coachingRelationshipId, relationshipId));
      const assignment = rows.find((row) => row.localDate === today);
      expect(assignment).toBeTruthy();
      return assignment!;
    }

    it("concurrent creates return a stable conflict and one audit", async () => {
      const { trainerCookie, relationshipId, today } = await reachEffectiveMealPlan("z722-race");
      const assignment = await todayMeal(relationshipId, today);
      const [first, second] = await Promise.all([
        putMeal(assignment.id, assignment.localDate, trainerCookie, "z722-meal-a", {
          outcome: "confirmed",
        }),
        putMeal(assignment.id, assignment.localDate, trainerCookie, "z722-meal-b", {
          outcome: "skipped",
        }),
      ]);
      const statuses = [first.status, second.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
      const conflict = first.status === 409 ? first : second;
      // The loser either hits the assignment unique key, or reads the winner's
      // row and is missing recordVersion. Both are stable conflicts, never 500.
      expect(["COMPLIANCE_ALREADY_RECORDED", "VERSION_CONFLICT"]).toContain(
        conflict.body.error?.code,
      );
      const rows = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.assignmentId, assignment.id));
      expect(rows).toHaveLength(1);
      const audits = await db
        .select()
        .from(schema.logEditEvents)
        .where(eq(schema.logEditEvents.entityId, rows[0]!.id));
      expect(audits).toHaveLength(1);
      const feed = await app.request(
        "/activity/feed?limit=50",
        { headers: { Cookie: trainerCookie } },
        testEnv(),
      );
      expect(feed.status).toBe(200);
      const events = (
        (await feed.json()) as { data: { events: Array<{ id: string; type: string }> } }
      ).data.events;
      expect(
        events.some((event) => event.id === `log_edit:${audits[0]!.id}` && event.type === "coach_logged"),
      ).toBe(true);
    });

    it("rolls an edit back when the audit write fails", async () => {
      const { trainerCookie, relationshipId, today } = await reachEffectiveMealPlan("z722-rollback");
      const assignment = await todayMeal(relationshipId, today);
      const created = await putMeal(
        assignment.id,
        assignment.localDate,
        trainerCookie,
        "z722-meal-create",
        { outcome: "confirmed" },
      );
      expect(created.status).toBe(201);
      sqlite.exec(
        "CREATE TRIGGER z722_fail_meal_audit BEFORE INSERT ON log_edit_events BEGIN SELECT RAISE(ABORT, 'z722 injected failure'); END",
      );
      // The injected failure is logged as an unhandled error; the Z12-35 console gate
      // (D-W12-28) needs the test to expect that log line.
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const failed = await putMeal(
        assignment.id,
        assignment.localDate,
        trainerCookie,
        "z722-meal-edit",
        { outcome: "skipped", recordVersion: 0 },
      );
      sqlite.exec("DROP TRIGGER z722_fail_meal_audit");
      expect(failed.status).toBe(500);
      expect(errors).toHaveBeenCalledWith(expect.stringContaining('"message":"Unhandled API error"'));
      errors.mockRestore();
      const [row] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.id, created.body.data!.id));
      expect(row).toMatchObject({ outcome: "confirmed", recordVersion: 0 });
      const audits = await db
        .select()
        .from(schema.logEditEvents)
        .where(eq(schema.logEditEvents.entityId, created.body.data!.id));
      expect(audits.map((audit) => audit.action)).toEqual(["create"]);

      const retried = await putMeal(
        assignment.id,
        assignment.localDate,
        trainerCookie,
        "z722-meal-edit-2",
        { outcome: "skipped", recordVersion: 0 },
      );
      expect(retried.status).toBe(200);
      const [edited] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.id, created.body.data!.id));
      expect(edited).toMatchObject({ outcome: "skipped", recordVersion: 1 });
      const after = await db
        .select()
        .from(schema.logEditEvents)
        .where(eq(schema.logEditEvents.entityId, created.body.data!.id));
      expect(after.map((audit) => audit.action).sort()).toEqual(["create", "edit"]);
    });

    it("concurrent edits with the same version return VERSION_CONFLICT and one edit audit", async () => {
      const { trainerCookie, relationshipId, today } = await reachEffectiveMealPlan("z722-edit");
      const assignment = await todayMeal(relationshipId, today);
      const created = await putMeal(
        assignment.id,
        assignment.localDate,
        trainerCookie,
        "z722-meal-edit-create",
        { outcome: "confirmed" },
      );
      expect(created.status).toBe(201);
      const [before] = await db
        .select()
        .from(schema.mealCompliance)
        .where(eq(schema.mealCompliance.id, created.body.data!.id));
      const recordVersion = before!.recordVersion;
      // Both handlers read this version before either write. The 409 comes
      // from the versioned update missing the row, not from a later read.
      setTestDbOverride(holdFirstReadsOf(db, "meal_compliance", 2));
      try {
        const [first, second] = await Promise.all([
          putMeal(assignment.id, assignment.localDate, trainerCookie, "z722-meal-edit-a", {
            outcome: "skipped",
            recordVersion,
          }),
          putMeal(assignment.id, assignment.localDate, trainerCookie, "z722-meal-edit-b", {
            outcome: "modified",
            deviationKind: "other",
            recordVersion,
          }),
        ]);
        const statuses = [first.status, second.status].sort((a, b) => a - b);
        expect(statuses).toEqual([200, 409]);
        const conflict = first.status === 409 ? first : second;
        const winner = first.status === 200 ? first : second;
        expect(conflict.body.error?.code).toBe("VERSION_CONFLICT");
        const [row] = await db
          .select()
          .from(schema.mealCompliance)
          .where(eq(schema.mealCompliance.id, created.body.data!.id));
        expect(row!.recordVersion).toBe(recordVersion + 1);
        expect(row!.outcome).toBe(winner.body.data!.outcome);
        const audits = await db
          .select()
          .from(schema.logEditEvents)
          .where(eq(schema.logEditEvents.entityId, created.body.data!.id));
        expect(audits.map((audit) => audit.action).sort()).toEqual(["create", "edit"]);
        const changes = await db
          .select()
          .from(schema.changeLog)
          .where(eq(schema.changeLog.recordId, created.body.data!.id));
        expect(changes).toHaveLength(2);
      } finally {
        setTestDbOverride(db);
      }
    });
  });
});
