import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatLocalDate, weekdayFromLocalDate } from "@fitbud/core";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { createTestIdToken } from "../auth/firebase.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createMemoryDb, type MemoryDbHandle } from "../test-support/memory-db.js";
import type { Env } from "../types.js";

/**
 * Handoff 19 Dec 2026, first slice: a set the client logged differently from its
 * assigned target is a trainer feed item (planned next to logged); a set logged
 * as planned is not. Real routes on persisted data: invitation → intake →
 * published plan → assignment, the trainee's set logs, then the trainer's feed.
 */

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
    ENVIRONMENT: "local",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
  };
}

const SET_TARGET_1 = "33333333-3333-4333-8333-333333333333";
const SET_TARGET_2 = "33333333-3333-4333-8333-333333333334";

async function request(
  path: string,
  init: { method?: string; headers: Record<string, string>; body?: unknown },
) {
  return app.request(
    path,
    {
      method: init.method ?? "GET",
      headers: {
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv(),
  );
}

/** A coached trainee with a published plan and a workout (Squat, 2 × 5 @ 60kg) today. */
async function reachWorkoutToday(suffix: string) {
  const email = `idem-coach-${suffix}@example.com`;
  const session = await request("/auth/session", {
    method: "POST",
    headers: {},
    body: {
      idToken: createTestIdToken(`trainer-${email}`, email),
      timezone: "Asia/Kolkata",
    },
  });
  expect(session.status).toBe(200);
  const trainer = { Cookie: session.headers.get("set-cookie")!.split(";")[0]! };

  const invited = await request("/invitations", {
    method: "POST",
    headers: { ...trainer, "Idempotency-Key": `inv-idem-${suffix}` },
    body: { recipientEmail: `idem-trainee-${suffix}@example.com` },
  });
  const { data: invitation } = (await invited.json()) as { data: { token: string } };
  const traineeToken = createTestIdToken(
    `idem-trainee-${suffix}`,
    `idem-trainee-${suffix}@example.com`,
  );
  const trainee = {
    Authorization: `Bearer ${traineeToken}`,
    "x-fitbud-role": "trainee",
  };
  const accepted = await request("/invitations/accept", {
    method: "POST",
    headers: { Authorization: `Bearer ${traineeToken}` },
    body: { token: invitation.token, timezone: "Asia/Kolkata" },
  });
  const relationshipId = (
    (await accepted.json()) as { data: { relationship: { id: string } } }
  ).data.relationship.id;

  await request(`/onboarding/relationships/${relationshipId}/draft`, {
    method: "PUT",
    headers: trainee,
    body: {
      expectedVersion: 0,
      answers: {
        goals: "Strength",
        relevant_history: "None",
        preferences: "Gym",
        schedule: "Evenings",
        limitations: "None",
      },
    },
  });
  await request(`/onboarding/relationships/${relationshipId}/submit`, {
    method: "POST",
    headers: { ...trainee, "Idempotency-Key": `submit-idem-${suffix}` },
    body: { expectedVersion: 1 },
  });
  await request(`/onboarding/relationships/${relationshipId}/review`, {
    method: "POST",
    headers: { ...trainer, "Idempotency-Key": `review-idem-${suffix}` },
    body: { outcome: "coaching_ready" },
  });
  await request(`/configurations/relationships/${relationshipId}/draft`, {
    method: "PUT",
    headers: trainer,
    body: {
      expectedVersion: 0,
      goalShort: "Strength",
      workout: { sessionsPerWeek: 3, completionWindowHours: 24 },
      nutrition: { mealsPerDay: 3, confirmationWindowHours: 6, photoRequirement: "none" },
      checkin: { cadence: "weekly", dueWindowHours: 48 },
      tracking: {
        requireBodyWeight: false,
        requireProgressPhotos: false,
        requireSessionRpe: false,
      },
    },
  });
  await request(`/configurations/relationships/${relationshipId}/configure`, {
    method: "POST",
    headers: { ...trainer, "Idempotency-Key": `cfg-idem-${suffix}` },
    body: { expectedVersion: 1 },
  });
  await request(`/configurations/relationships/${relationshipId}/activate`, {
    method: "POST",
    headers: { ...trainer, "Idempotency-Key": `act-idem-${suffix}` },
    body: { expectedVersion: 1 },
  });

  const today = formatLocalDate(new Date(), "Asia/Kolkata");
  const plan = await request(`/plans/relationships/${relationshipId}`, {
    method: "POST",
    headers: { ...trainer, "Idempotency-Key": `plan-idem-${suffix}` },
    body: {
      title: "Foundation",
      content: {
        workoutDays: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            order: 1,
            name: "Lower body B",
            weekday: weekdayFromLocalDate(today),
            exercises: [
              {
                id: "22222222-2222-4222-8222-222222222222",
                order: 1,
                name: "Squat",
                instructions: "Depth to parallel",
                setTargets: [
                  { id: SET_TARGET_1, order: 1, reps: 5, loadLabel: "60kg", rpe: 7 },
                  { id: SET_TARGET_2, order: 2, reps: 5, loadLabel: "60kg", rpe: 7 },
                ],
              },
            ],
          },
        ],
        mealPrescriptions: [],
      },
    },
  });
  const planBody = (await plan.json()) as {
    data: { plan: { id: string }; version: { id: string; recordVersion: number } };
  };
  await request(
    `/plans/${planBody.data.plan.id}/versions/${planBody.data.version.id}/publish`,
    {
      method: "POST",
      headers: { ...trainer, "Idempotency-Key": `pub-idem-${suffix}` },
      body: {
        expectedRecordVersion: planBody.data.version.recordVersion,
        mode: "immediate",
      },
    },
  );
  const generated = await request(
    `/workouts/relationships/${relationshipId}/assignments/generate`,
    {
      method: "POST",
      headers: { ...trainer, "Idempotency-Key": `gen-idem-${suffix}` },
      body: { fromDate: today, toDate: today },
    },
  );
  expect(generated.status).toBe(200);
  const listed = await request(
    `/workouts/relationships/${relationshipId}/assignments?fromDate=${today}&toDate=${today}`,
    { headers: trainee },
  );
  const items = (
    (await listed.json()) as {
      data: { items: Array<{ id: string; status: string; windowStartsAt: string }> };
    }
  ).data.items;
  const assignment = items.find(
    (item) => item.status === "assigned" && Date.parse(item.windowStartsAt) <= Date.now(),
  );
  expect(assignment, "a workout that can be logged now").toBeTruthy();
  return { trainee, trainer, relationshipId, assignmentId: assignment!.id };
}

type FeedEvent = {
  id: string;
  type: string;
  relationshipId: string;
  entryId?: string | null;
  summary: string;
  occurredAt: string;
  workout?: { assignmentId: string; workoutName: string; localDate: string; note?: string | null };
  setChange?: {
    workoutExecutionId: string;
    setExecutionId: string;
    assignmentId: string;
    workoutDayId: string;
    localDate: string;
    exerciseName: string;
    setOrder: number;
    planned: { reps: number | null; load: string | null };
    logged: { reps: number | null; load: string | null };
  };
};

async function feed(headers: Record<string, string>, query = "") {
  const response = await request(`/activity/feed${query}`, { headers });
  const json = (await response.json()) as {
    data?: { events: FeedEvent[]; nextCursor: string | null };
  };
  return {
    status: response.status,
    events: json.data?.events ?? [],
    nextCursor: json.data?.nextCursor ?? null,
  };
}

async function post(headers: Record<string, string>, path: string, body: unknown, key?: string) {
  const response = await request(path, {
    method: "POST",
    headers: key ? { ...headers, "Idempotency-Key": key } : headers,
    body,
  });
  return {
    status: response.status,
    json: (await response.json()) as {
      data?: { id: string; exercises: Array<{ sets: Array<{ id: string }> }> };
    },
  };
}

describe("a changed set reaches the trainer feed", () => {
  let handle: MemoryDbHandle;

  beforeEach(async () => {
    handle = await createMemoryDb();
    setTestDbOverride(handle.db);
  });

  afterEach(() => {
    vi.useRealTimers();
    setTestDbOverride(null);
    handle.close();
  });

  it("shows planned and logged values for a changed set, and nothing for an as-planned set", async () => {
    const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("sc1");
    const started = await post(trainee, `/workouts/assignments/${assignmentId}/start`, {}, "start-sc1");
    expect(started.status).toBe(200);
    const [first, second] = started.json.data!.exercises[0]!.sets;
    const executionId = started.json.data!.id;

    // Set 1 as planned (5 × 60kg); set 2 lighter and shorter (4 × 55 kg).
    expect((await post(trainee, `/workouts/executions/${executionId}/sets/${first!.id}/complete`, {})).status).toBe(200);
    expect(
      (
        await post(trainee, `/workouts/executions/${executionId}/sets/${second!.id}/complete`, {
          actualReps: 4,
          actualLoadKg: 55,
        })
      ).status,
    ).toBe(200);

    const { status, events } = await feed(trainer, `?rid=${relationshipId}`);
    expect(status).toBe(200);
    const changed = events.filter((e) => e.type === "workout_set_changed");
    expect(changed).toHaveLength(1);
    expect(changed[0]!.setChange).toEqual({
      workoutExecutionId: executionId,
      setExecutionId: second!.id,
      assignmentId,
      workoutDayId: "11111111-1111-4111-8111-111111111111",
      localDate: formatLocalDate(new Date(), "Asia/Kolkata"),
      exerciseName: "Squat",
      setOrder: 2,
      planned: { reps: 5, load: "60kg" },
      logged: { reps: 4, load: "55 kg" },
    });
    expect(changed[0]!.entryId).toBe(executionId);
    expect(changed[0]!.summary).toBe("Squat, set 2: logged 4 × 55 kg (planned 5 × 60kg)");
  });

  it("drops the item when the open workout's set is corrected back to its target", async () => {
    const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("sc2");
    const started = await post(trainee, `/workouts/assignments/${assignmentId}/start`, {}, "start-sc2");
    const executionId = started.json.data!.id;
    const setId = started.json.data!.exercises[0]!.sets[0]!.id;
    await post(trainee, `/workouts/executions/${executionId}/sets/${setId}/complete`, { actualReps: 3 });
    expect((await feed(trainer, `?rid=${relationshipId}`)).events.filter((e) => e.type === "workout_set_changed")).toHaveLength(1);
    // The trainee corrects the log back to the target while the workout is open.
    await post(trainee, `/workouts/executions/${executionId}/sets/${setId}/complete`, {});
    expect((await feed(trainer, `?rid=${relationshipId}`)).events.filter((e) => e.type === "workout_set_changed")).toHaveLength(0);
  });

  it("is visible only to the coaching trainer, never to the trainee or another trainer", async () => {
    const { trainee, assignmentId } = await reachWorkoutToday("sc3");
    const started = await post(trainee, `/workouts/assignments/${assignmentId}/start`, {}, "start-sc3");
    const setId = started.json.data!.exercises[0]!.sets[0]!.id;
    await post(trainee, `/workouts/executions/${started.json.data!.id}/sets/${setId}/complete`, { actualReps: 3 });

    const otherSession = await request("/auth/session", {
      method: "POST",
      headers: {},
      body: {
        idToken: createTestIdToken("trainer-other-sc3", "other-sc3@example.com"),
        timezone: "Asia/Kolkata",
      },
    });
    const other = { Cookie: otherSession.headers.get("set-cookie")!.split(";")[0]! };
    expect((await feed(other)).events).toEqual([]);

    const asTrainee = await request("/activity/feed", { headers: trainee });
    expect(asTrainee.status).toBe(403);
  });

  it("sends optional feedback on a changed set to the client's updates, and keeps the entry", async () => {
    const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("sc4");
    const started = await post(trainee, `/workouts/assignments/${assignmentId}/start`, {}, "start-sc4");
    const executionId = started.json.data!.id;
    const setId = started.json.data!.exercises[0]!.sets[0]!.id;
    await post(trainee, `/workouts/executions/${executionId}/sets/${setId}/complete`, { actualReps: 3 });

    const note = (visibility: "client" | "private", body: string, key: string) =>
      post(trainer, `/checkins/relationships/${relationshipId}/notes`, {
        body,
        visibility,
        subjectType: "workout_set",
        subjectId: setId,
      }, key);
    expect((await note("private", "Keep an eye on his knee", "note-priv-sc4")).status).toBe(200);
    expect((await note("client", "Good call to stop at 3 reps", "note-client-sc4")).status).toBe(200);

    const updates = await request("/notifications", { headers: trainee });
    const inbox = (await updates.json()) as { data: { items: Array<{ type: string }> } };
    // Only the shared note is an update; the private one produced nothing.
    expect(inbox.data.items.filter((i) => i.type === "trainer_note_shared")).toHaveLength(1);

    // Neither note removes the entry from the trainer's feed.
    const { events } = await feed(trainer, `?rid=${relationshipId}`);
    expect(events.filter((e) => e.type === "workout_set_changed")).toHaveLength(1);
  });

  describe("changes only (?changes=1)", () => {
    const patch = async (headers: Record<string, string>, executionId: string, body: unknown, key: string) =>
      request(`/workouts/executions/${executionId}/feedback`, {
        method: "PATCH",
        headers: { ...headers, "Idempotency-Key": key },
        body,
      });

    it("lists a skipped session, and leaves it out of the routine feed's changes", async () => {
      const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("ch1");
      const skipped = await post(trainee, `/workouts/assignments/${assignmentId}/skip`, {}, "skip-ch1");
      expect(skipped.status).toBe(200);

      const { events } = await feed(trainer, `?rid=${relationshipId}&changes=1`);
      expect(events.map((e) => e.type)).toEqual(["workout_skipped"]);
      expect(events[0]).toMatchObject({
        summary: "Skipped Lower body B",
        workout: { assignmentId, workoutName: "Lower body B" },
      });
    });

    it("leaves a routine completion out, and shows a workout note without its text in the summary", async () => {
      const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("ch2");
      const started = await post(trainee, `/workouts/assignments/${assignmentId}/start`, {}, "start-ch2");
      const executionId = started.json.data!.id;
      for (const set of started.json.data!.exercises[0]!.sets) {
        await post(trainee, `/workouts/executions/${executionId}/sets/${set.id}/complete`, {});
      }
      const done = await post(trainee, `/workouts/executions/${executionId}/complete`, {}, "done-ch2");
      const version = (done.json.data as unknown as { recordVersion: number }).recordVersion;

      // As planned, finished, rated: routine. Nothing in the changes feed.
      await patch(trainee, executionId, { rpe: 7, recordVersion: version }, "rpe-ch2");
      expect((await feed(trainer, `?rid=${relationshipId}&changes=1`)).events).toEqual([]);
      // The same workout is still in the full feed.
      expect(
        (await feed(trainer, `?rid=${relationshipId}`)).events.some((e) => e.type === "workout"),
      ).toBe(true);

      const noted = await patch(
        trainee,
        executionId,
        { note: "Left knee felt tight on the last set", recordVersion: version + 1 },
        "note-ch2",
      );
      expect(noted.status).toBe(200);
      const { events } = await feed(trainer, `?rid=${relationshipId}&changes=1`);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: "workout_note",
        summary: "Left a note on Lower body B",
        workout: { note: "Left knee felt tight on the last set" },
      });
      expect(events[0]!.summary).not.toContain("knee");
    });

    it("lists a session as missed only after its window has ended", async () => {
      const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("ch3");
      // Inside its window: not missed.
      expect((await feed(trainer, `?rid=${relationshipId}&changes=1`)).events).toEqual([]);

      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const { events } = await feed(trainer, `?rid=${relationshipId}&changes=1`);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: "workout_missed",
        summary: "Missed Lower body B",
        workout: { assignmentId },
      });

      // Logged late: the session is no longer missed.
      vi.setSystemTime(Date.now() - 2 * 24 * 60 * 60 * 1000);
      await post(trainee, `/workouts/assignments/${assignmentId}/skip`, {}, "skip-ch3");
      vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000);
      expect((await feed(trainer, `?rid=${relationshipId}&changes=1`)).events.map((e) => e.type)).toEqual([
        "workout_skipped",
      ]);
    });

    it("pages newest first with an opaque cursor and never repeats an event", async () => {
      const { trainee, trainer, relationshipId, assignmentId } = await reachWorkoutToday("ch4");
      const started = await post(trainee, `/workouts/assignments/${assignmentId}/start`, {}, "start-ch4");
      const executionId = started.json.data!.id;
      const [first, second] = started.json.data!.exercises[0]!.sets;
      await post(trainee, `/workouts/executions/${executionId}/sets/${first!.id}/complete`, { actualReps: 4 });
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now() + 60_000);
      await post(trainee, `/workouts/executions/${executionId}/sets/${second!.id}/complete`, { actualReps: 3 });

      const page1 = await feed(trainer, `?rid=${relationshipId}&changes=1&limit=1`);
      expect(page1.events).toHaveLength(1);
      expect(page1.events[0]!.setChange!.setOrder).toBe(2);
      expect(page1.nextCursor).toBeTruthy();
      const page2 = await feed(
        trainer,
        `?rid=${relationshipId}&changes=1&limit=1&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      );
      expect(page2.events).toHaveLength(1);
      expect(page2.events[0]!.setChange!.setOrder).toBe(1);
      expect(page2.nextCursor).toBeNull();

      const bad = await request(`/activity/feed?cursor=not-a-cursor`, { headers: trainer });
      expect(bad.status).toBe(400);
    });
  });
});
