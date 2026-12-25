import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../index.js";
import { getTestDbOverride, setTestDbOverride, type Db } from "../db/client.js";
import { createTestIdToken } from "../auth/firebase.js";
import type { Env } from "../types.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import * as schema from "../db/schema.js";



import { createMemoryDb as createSharedMemoryDb } from "../test-support/memory-db.js";

async function createMemoryDb(): Promise<{ db: Db; close: () => void }> {
  const handle = await createSharedMemoryDb();
  return { db: handle.db, close: handle.close };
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

async function reachCoachingReady(suffix: string) {
  const trainer = await createTrainerSession(`plan-coach-${suffix}@example.com`);
  const created = await app.request(
    "/invitations",
    {
      method: "POST",
      headers: {
        Cookie: trainer.cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `inv-plan-${suffix}`,
      },
      body: JSON.stringify({
        recipientEmail: `plan-trainee-${suffix}@example.com`,
      }),
    },
    testEnv(),
  );
  const createdBody = (await created.json()) as { data: { token: string } };
  const traineeToken = createTestIdToken(
    `plan-trainee-${suffix}`,
    `plan-trainee-${suffix}@example.com`,
  );
  const accept = await app.request(
    "/invitations/accept",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${traineeToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: createdBody.data.token }),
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
          goals: "Strength",
          relevant_history: "None",
          preferences: "Gym",
          schedule: "Evenings",
          limitations: "Knee",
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
        "Idempotency-Key": `submit-plan-${suffix}`,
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
        "Idempotency-Key": `review-plan-${suffix}`,
      },
      body: JSON.stringify({ outcome: "coaching_ready" }),
    },
    testEnv(),
  );

  return {
    trainerCookie: trainer.cookie,
    traineeToken,
    relationshipId,
  };
}

function sampleContent() {
  return {
    workoutDays: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        order: 1,
        name: "Day A",
        weekday: 1,
        exercises: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            order: 1,
            name: "Squat",
            instructions: "Depth to parallel",
            setTargets: [
              {
                id: "33333333-3333-4333-8333-333333333333",
                order: 1,
                reps: 5,
                loadLabel: "RPE 7",
                rpe: 7,
              },
            ],
          },
        ],
      },
    ],
    mealPrescriptions: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        order: 1,
        name: "Lunch",
        mealType: "lunch",
        applicableWeekdays: [0, 1, 2, 3, 4, 5, 6],
        scheduleHint: "12:30",
        instructions: "Dal + rice",
        photoRequired: false,
      },
    ],
  };
}

describe("plans and versions", () => {
  let closeDb: () => void;

  beforeEach(async () => {
    const memory = await createMemoryDb();
    closeDb = memory.close;
    setTestDbOverride(memory.db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    closeDb();
  });

  it("returns 401 for unauthenticated plan list", async () => {
    const response = await app.request(
      "/plans/relationships/00000000-0000-4000-8000-000000000099",
      {},
      testEnv(),
    );
    expect(response.status).toBe(401);
  });

  it("discards a draft but never a published version", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("c2");
    const created = await app.request(
      `/plans/relationships/${relationshipId}`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-discard-1",
        },
        body: JSON.stringify({ title: "Scratch", content: sampleContent() }),
      },
      testEnv(),
    );
    const body = (await created.json()) as {
      data: { plan: { id: string }; version: { id: string; recordVersion: number } };
    };
    const { plan, version } = body.data;
    const discard = await app.request(
      `/plans/${plan.id}/versions/${version.id}`,
      { method: "DELETE", headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(discard.status).toBe(200);
    const gone = await app.request(
      `/plans/${plan.id}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(gone.status).toBe(404);
  });

  it("creates, previews, publishes, rejects immutable edits, and supersedes", async () => {
    const { trainerCookie, traineeToken, relationshipId } =
      await reachCoachingReady("c2");

    const created = await app.request(
      `/plans/relationships/${relationshipId}`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-create-1",
        },
        body: JSON.stringify({
          title: "Foundation block",
          content: sampleContent(),
        }),
      },
      testEnv(),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: {
        plan: { id: string };
        version: { id: string; status: string; recordVersion: number };
      };
    };
    expect(createdBody.data.version.status).toBe("draft");
    const planId = createdBody.data.plan.id;
    const versionId = createdBody.data.version.id;

    const preview = await app.request(
      `/plans/${planId}/versions/${versionId}/preview`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(preview.status).toBe(200);

    const publish = await app.request(
      `/plans/${planId}/versions/${versionId}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-publish-1",
        },
        body: JSON.stringify({
          expectedRecordVersion: createdBody.data.version.recordVersion,
          mode: "immediate",
        }),
      },
      testEnv(),
    );
    expect(publish.status).toBe(200);
    const published = (await publish.json()) as {
      data: { status: string; recordVersion: number };
    };
    expect(published.data.status).toBe("effective");

    const immutableEdit = await app.request(
      `/plans/${planId}/versions/${versionId}`,
      {
        method: "PUT",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          expectedRecordVersion: published.data.recordVersion,
          content: sampleContent(),
        }),
      },
      testEnv(),
    );
    expect(immutableEdit.status).toBe(409);
    const immutableBody = (await immutableEdit.json()) as {
      error: { code: string };
    };
    expect(immutableBody.error.code).toBe("PLAN_VERSION_IMMUTABLE");

    const traineeEffective = await app.request(
      `/plans/relationships/${relationshipId}/effective`,
      {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    expect(traineeEffective.status).toBe(200);
    const effectiveBody = (await traineeEffective.json()) as {
      data: { version: { id: string; status: string } | null };
    };
    expect(effectiveBody.data.version?.id).toBe(versionId);
    expect(effectiveBody.data.version?.status).toBe("effective");

    const nextDraft = await app.request(
      `/plans/${planId}/versions`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-adjust-1",
        },
        body: JSON.stringify({ sourceVersionId: versionId }),
      },
      testEnv(),
    );
    expect(nextDraft.status).toBe(201);
    const nextDraftBody = (await nextDraft.json()) as {
      data: { id: string; status: string; recordVersion: number };
    };
    expect(nextDraftBody.data.status).toBe("draft");

    const publish2 = await app.request(
      `/plans/${planId}/versions/${nextDraftBody.data.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-publish-2",
        },
        body: JSON.stringify({
          expectedRecordVersion: nextDraftBody.data.recordVersion,
          mode: "immediate",
        }),
      },
      testEnv(),
    );
    expect(publish2.status).toBe(200);

    const oldVersion = await app.request(
      `/plans/${planId}/versions/${versionId}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(oldVersion.status).toBe(200);
    const oldBody = (await oldVersion.json()) as {
      data: { status: string };
    };
    expect(oldBody.data.status).toBe("superseded");
  });

  it("schedules a future version and promotes it when due", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("sched");
    const created = await app.request(
      `/plans/relationships/${relationshipId}`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-sched-create",
        },
        body: JSON.stringify({
          title: "Scheduled block",
          content: sampleContent(),
        }),
      },
      testEnv(),
    );
    const createdBody = (await created.json()) as {
      data: {
        plan: { id: string };
        version: { id: string; recordVersion: number };
      };
    };

    const future = new Date(Date.now() + 60_000).toISOString();
    const scheduled = await app.request(
      `/plans/${createdBody.data.plan.id}/versions/${createdBody.data.version.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "plan-sched-publish",
        },
        body: JSON.stringify({
          expectedRecordVersion: createdBody.data.version.recordVersion,
          mode: "scheduled",
          effectiveFrom: future,
        }),
      },
      testEnv(),
    );
    expect(scheduled.status).toBe(200);
    const scheduledBody = (await scheduled.json()) as {
      data: { status: string };
    };
    expect(scheduledBody.data.status).toBe("scheduled");

    const effective = await app.request(
      `/plans/relationships/${relationshipId}/effective`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(effective.status).toBe(200);
    const effectiveBody = (await effective.json()) as {
      data: { version: unknown };
    };
    expect(effectiveBody.data.version).toBeNull();
  });

  it("filters plan versions by status and effective interval and still pages", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("filter");

    async function createDraft(title: string, key: string) {
      const created = await app.request(
        `/plans/relationships/${relationshipId}`,
        {
          method: "POST",
          headers: {
            Cookie: trainerCookie,
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify({ title, content: sampleContent() }),
        },
        testEnv(),
      );
      expect(created.status).toBe(201);
      return (await created.json()) as {
        data: {
          plan: { id: string; title: string };
          version: { id: string; recordVersion: number; status: string };
        };
      };
    }

    const first = await createDraft("Foundation block", "filter-create-1");
    const published = await app.request(
      `/plans/${first.data.plan.id}/versions/${first.data.version.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "filter-publish-1",
        },
        body: JSON.stringify({
          expectedRecordVersion: first.data.version.recordVersion,
          mode: "immediate",
        }),
      },
      testEnv(),
    );
    expect(published.status).toBe(200);

    const next = await app.request(
      `/plans/${first.data.plan.id}/versions`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "filter-draft-2",
        },
        body: JSON.stringify({ sourceVersionId: first.data.version.id }),
      },
      testEnv(),
    );
    expect(next.status).toBe(201);
    const nextBody = (await next.json()) as {
      data: { id: string; recordVersion: number };
    };
    const publishedNext = await app.request(
      `/plans/${first.data.plan.id}/versions/${nextBody.data.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "filter-publish-2",
        },
        body: JSON.stringify({
          expectedRecordVersion: nextBody.data.recordVersion,
          mode: "immediate",
        }),
      },
      testEnv(),
    );
    expect(publishedNext.status).toBe(200);

    const draft = await createDraft("Unpublished block", "filter-create-draft");
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const scheduledPlan = await createDraft("Later block", "filter-create-later");
    const scheduled = await app.request(
      `/plans/${scheduledPlan.data.plan.id}/versions/${scheduledPlan.data.version.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "filter-schedule",
        },
        body: JSON.stringify({
          expectedRecordVersion: scheduledPlan.data.version.recordVersion,
          mode: "scheduled",
          effectiveFrom: future,
        }),
      },
      testEnv(),
    );
    expect(scheduled.status).toBe(200);

    async function list(query: string) {
      const response = await app.request(
        `/plans/relationships/${relationshipId}${query}`,
        { headers: { Cookie: trainerCookie } },
        testEnv(),
      );
      expect(response.status).toBe(200);
      return (await response.json()) as {
        data: {
          items: Array<{
            plan: { id: string };
            versions: Array<{ id: string; status: string; effectiveFrom: string | null }>;
          }>;
          nextCursor: string | null;
        };
      };
    }

    const unfiltered = await list("");
    const foundation = unfiltered.data.items.find(
      (item) => item.plan.id === first.data.plan.id,
    );
    expect(foundation?.versions.map((version) => version.status).sort()).toEqual([
      "effective",
      "superseded",
    ]);
    expect(
      unfiltered.data.items.some((item) => item.plan.id === draft.data.plan.id),
    ).toBe(true);

    const effectiveOnly = await list("?versionStatus=effective");
    expect(effectiveOnly.data.items).toHaveLength(1);
    expect(effectiveOnly.data.items[0]?.versions.map((version) => version.status)).toEqual([
      "effective",
    ]);
    const supersededOnly = await list("?versionStatus=superseded");
    expect(supersededOnly.data.items[0]?.versions.map((version) => version.status)).toEqual([
      "superseded",
    ]);
    expect(effectiveOnly.data.items[0]?.versions[0]?.id).not.toBe(
      supersededOnly.data.items[0]?.versions[0]?.id,
    );

    const drafts = await list("?versionStatus=draft");
    expect(drafts.data.items.map((item) => item.plan.id)).toEqual([draft.data.plan.id]);
    expect(drafts.data.items[0]?.versions[0]?.status).toBe("draft");

    const scheduledOnly = await list("?versionStatus=scheduled");
    expect(scheduledOnly.data.items.map((item) => item.plan.id)).toEqual([
      scheduledPlan.data.plan.id,
    ]);

    const beforeAny = await list("?effectiveTo=2020-01-01T00:00:00.000Z");
    expect(beforeAny.data.items).toEqual([]);

    const datedDrafts = await list(
      "?versionStatus=draft&effectiveFrom=2020-01-01T00:00:00.000Z&effectiveTo=2030-01-01T00:00:00.000Z",
    );
    expect(datedDrafts.data.items).toEqual([]);

    const overlapped = await list(
      `?effectiveFrom=${encodeURIComponent(future)}&effectiveTo=${encodeURIComponent(future)}`,
    );
    const overlappedIds = overlapped.data.items.flatMap((item) =>
      item.versions.map((version) => version.id),
    );
    expect(overlappedIds).toContain(scheduledPlan.data.version.id);
    expect(overlappedIds).not.toContain(draft.data.version.id);

    const invalid = await app.request(
      `/plans/relationships/${relationshipId}?versionStatus=archived`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(invalid.status).toBe(400);

    const seen = new Set<string>();
    let cursor: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const suffix = cursor
        ? `?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "?limit=1";
      const body = await list(suffix);
      expect(body.data.items).toHaveLength(1);
      seen.add(body.data.items[0]!.plan.id);
      cursor = body.data.nextCursor;
      if (!cursor) break;
    }
    expect(cursor).toBeNull();
    expect(seen.size).toBe(3);
  });

  it("rejects publish after the relationship ends and still returns the plan", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("ended-plan");
    const created = await app.request(
      `/plans/relationships/${relationshipId}`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "ended-plan-create",
        },
        body: JSON.stringify({ title: "Closed block", content: sampleContent() }),
      },
      testEnv(),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: { plan: { id: string }; version: { id: string; recordVersion: number } };
    };
    const now = new Date().toISOString();
    const db = getTestDbOverride();
    expect(db).toBeTruthy();
    await db!
      .update(schema.coachingRelationships)
      .set({ status: "ended", endedAt: now, updatedAt: now })
      .where(eq(schema.coachingRelationships.id, relationshipId));
    const published = await app.request(
      `/plans/${createdBody.data.plan.id}/versions/${createdBody.data.version.id}/publish`,
      {
        method: "POST",
        headers: {
          Cookie: trainerCookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "ended-plan-publish",
        },
        body: JSON.stringify({
          expectedRecordVersion: createdBody.data.version.recordVersion,
          mode: "immediate",
        }),
      },
      testEnv(),
    );
    expect(published.status).toBe(409);
    expect(((await published.json()) as { error: { code: string } }).error.code).toBe(
      "RELATIONSHIP_ENDED",
    );
    const history = await app.request(
      `/plans/${createdBody.data.plan.id}/versions/${createdBody.data.version.id}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    expect(history.status).toBe(200);
  });
});

type Content = {
  workoutDays: Array<Record<string, unknown> & { id: string; name: string }>;
  mealPrescriptions: Array<Record<string, unknown> & { id: string; name: string }>;
};

type VersionBody = {
  data: {
    plan: { id: string };
    version: { id: string; recordVersion: number; content: Content };
    updatedExistingDraft: boolean;
  };
};

async function post(
  path: string,
  cookie: string,
  body: unknown,
  key: string,
  method = "POST",
) {
  return app.request(
    path,
    {
      method,
      headers: {
        Cookie: cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
    },
    testEnv(),
  );
}

async function createTemplate(
  cookie: string,
  templateType: "workout" | "nutrition" | "combined",
  key: string,
) {
  const base = sampleContent();
  const content = {
    workoutDays:
      templateType === "nutrition"
        ? []
        : [{ ...base.workoutDays[0]!, name: `Template day ${key}`, weekday: 3 }],
    mealPrescriptions:
      templateType === "workout"
        ? []
        : [{ ...base.mealPrescriptions[0]!, name: `Template meal ${key}` }],
  };
  const response = await post(
    "/templates",
    cookie,
    { title: `Template ${key}`, templateType, content },
    key,
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: { id: string } }).data.id;
}

async function useTemplate(
  cookie: string,
  relationshipId: string,
  templateId: string,
  key: string,
) {
  const response = await post(
    `/plans/relationships/${relationshipId}/from-template`,
    cookie,
    { templateId },
    key,
  );
  expect([200, 201]).toContain(response.status);
  return ((await response.json()) as VersionBody).data;
}

async function draftPlan(
  cookie: string,
  relationshipId: string,
  content: unknown,
  key: string,
) {
  const response = await post(
    `/plans/relationships/${relationshipId}`,
    cookie,
    { title: "Current block", content },
    key,
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as VersionBody).data;
}

async function publishDraft(
  cookie: string,
  created: VersionBody["data"],
  key: string,
) {
  return post(
    `/plans/${created.plan.id}/versions/${created.version.id}/publish`,
    cookie,
    { expectedRecordVersion: created.version.recordVersion, mode: "immediate" },
    key,
  );
}

describe("using a template keeps the other half of the plan (D-WEB-9)", () => {
  let closeDb: () => void;

  beforeEach(async () => {
    const memory = await createMemoryDb();
    closeDb = memory.close;
    setTestDbOverride(memory.db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    closeDb();
  });

  it("workout template: replaces workouts, keeps the published meals, leaves the published version alone", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("half-w");
    const created = await draftPlan(trainerCookie, relationshipId, sampleContent(), "half-w-plan");
    expect((await publishDraft(trainerCookie, created, "half-w-pub")).status).toBe(200);
    const templateId = await createTemplate(trainerCookie, "workout", "half-w-t");

    const used = await useTemplate(trainerCookie, relationshipId, templateId, "half-w-use");

    expect(used.plan.id).toBe(created.plan.id);
    expect(used.version.id).not.toBe(created.version.id);
    expect(used.version.content.mealPrescriptions).toEqual(
      created.version.content.mealPrescriptions,
    );
    expect(used.version.content.workoutDays.map((day) => day.name)).toEqual([
      "Template day half-w-t",
    ]);
    expect(used.version.content.workoutDays[0]!.id).not.toBe(
      created.version.content.workoutDays[0]!.id,
    );
    const published = await app.request(
      `/plans/${created.plan.id}/versions/${created.version.id}`,
      { headers: { Cookie: trainerCookie } },
      testEnv(),
    );
    const publishedBody = (await published.json()) as { data: { content: Content } };
    expect(publishedBody.data.content).toEqual(created.version.content);
  });

  it("nutrition template: replaces meals, keeps the open draft's workouts", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("half-n");
    const content = sampleContent();
    content.workoutDays[0]!.name = "Draft only day";
    const created = await draftPlan(trainerCookie, relationshipId, content, "half-n-plan");
    const templateId = await createTemplate(trainerCookie, "nutrition", "half-n-t");

    const used = await useTemplate(trainerCookie, relationshipId, templateId, "half-n-use");

    expect(used.updatedExistingDraft).toBe(true);
    expect(used.version.id).toBe(created.version.id);
    expect(used.version.content.workoutDays).toEqual(created.version.content.workoutDays);
    expect(used.version.content.mealPrescriptions.map((meal) => meal.name)).toEqual([
      "Template meal half-n-t",
    ]);
  });

  it("full plan template replaces both; with no plan a half template brings only its half", async () => {
    const full = await reachCoachingReady("half-c");
    await draftPlan(full.trainerCookie, full.relationshipId, sampleContent(), "half-c-plan");
    const combined = await createTemplate(full.trainerCookie, "combined", "half-c-t");
    const used = await useTemplate(full.trainerCookie, full.relationshipId, combined, "half-c-use");
    expect(used.version.content.workoutDays.map((day) => day.name)).toEqual([
      "Template day half-c-t",
    ]);
    expect(used.version.content.mealPrescriptions.map((meal) => meal.name)).toEqual([
      "Template meal half-c-t",
    ]);

    const fresh = await reachCoachingReady("half-none");
    const workout = await createTemplate(fresh.trainerCookie, "workout", "half-none-t");
    const first = await useTemplate(fresh.trainerCookie, fresh.relationshipId, workout, "half-none-use");
    expect(first.version.content.workoutDays).toHaveLength(1);
    expect(first.version.content.mealPrescriptions).toEqual([]);
  });
});

describe("publishing a plan with nothing scheduled (D-WEB-10)", () => {
  let closeDb: () => void;

  beforeEach(async () => {
    const memory = await createMemoryDb();
    closeDb = memory.close;
    setTestDbOverride(memory.db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    closeDb();
  });

  async function codeOf(response: Response) {
    return ((await response.json()) as { error: { code: string; message: string } }).error;
  }

  function assignBody() {
    const from = new Date().toISOString().slice(0, 10);
    return {
      window: 7,
      effectiveFrom: `${from}T00:00:00.000Z`,
      windowFrom: from,
    };
  }

  it("rejects publish and assign when no workout has a weekday", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("unsched-w");
    const content = sampleContent();
    const created = await draftPlan(
      trainerCookie,
      relationshipId,
      { ...content, workoutDays: [{ ...content.workoutDays[0]!, weekday: null }] },
      "unsched-w-plan",
    );

    const published = await publishDraft(trainerCookie, created, "unsched-w-pub");
    expect(published.status).toBe(422);
    expect(await codeOf(published)).toMatchObject({
      code: "PLAN_WORKOUTS_UNSCHEDULED",
      message: "Pick a weekday for at least one workout.",
    });
    const assigned = await post(
      `/plans/${created.plan.id}/versions/${created.version.id}/assign`,
      trainerCookie,
      assignBody(),
      "unsched-w-assign",
    );
    expect(assigned.status).toBe(422);
    expect((await codeOf(assigned)).code).toBe("PLAN_WORKOUTS_UNSCHEDULED");
  });

  it("rejects publish when no meal is on any day", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("unsched-m");
    const content = sampleContent();
    const created = await draftPlan(
      trainerCookie,
      relationshipId,
      {
        ...content,
        mealPrescriptions: [{ ...content.mealPrescriptions[0]!, applicableWeekdays: [] }],
      },
      "unsched-m-plan",
    );

    const published = await publishDraft(trainerCookie, created, "unsched-m-pub");
    expect(published.status).toBe(422);
    expect((await codeOf(published)).code).toBe("PLAN_MEALS_UNSCHEDULED");
  });

  it("publishes when only some workouts lack a weekday", async () => {
    const { trainerCookie, relationshipId } = await reachCoachingReady("unsched-some");
    const content = sampleContent();
    const created = await draftPlan(
      trainerCookie,
      relationshipId,
      {
        ...content,
        workoutDays: [
          content.workoutDays[0]!,
          {
            ...content.workoutDays[0]!,
            id: "55555555-5555-4555-8555-555555555555",
            order: 2,
            weekday: null,
            exercises: [],
          },
        ],
      },
      "unsched-some-plan",
    );
    expect((await publishDraft(trainerCookie, created, "unsched-some-pub")).status).toBe(200);
  });
});
