/**
 * Opening a workout that is already running, and starting one the server turns
 * away (D-MFX1-42, D-MFX1-46), through the real engine and outbox.
 */
import { describe, expect, it } from "vitest";
import { ApiClientError, type FitBudApiClient } from "@fitbud/api-client";
import {
  workoutAssignmentSchema,
  workoutExecutionSummarySchema,
  type SyncMutationRequest,
  type SyncMutationResult,
  type WorkoutAssignment,
  type WorkoutExecution,
  type WorkoutExecutionSummary,
} from "@fitbud/contracts";
import { enqueueAndPush } from "../sync/actions";
import { createMemorySyncStore, createSyncEngine } from "../sync/engine";
import {
  discardLocally,
  finishLocally,
  isWorkoutEndedOnPhone,
  keepWorkoutOnPhone,
  logSetLocally,
  openActiveWorkout,
  synthesizeExecutionFromAssignment,
  workoutStartError,
} from "./workoutSession";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DAY = "2026-12-30";
const START = `${DAY}T12:30:00.000Z`;
const LOGGED = `${DAY}T12:41:00.000Z`;

/** Lower body B: Romanian deadlift 2 × 10 at 40 kg. */
function assignment(over: Partial<WorkoutAssignment> = {}): WorkoutAssignment {
  return workoutAssignmentSchema.parse({
    id: uuid(2),
    coachingRelationshipId: uuid(3),
    planId: uuid(5),
    planVersionId: uuid(4),
    localDate: DAY,
    windowStartsAt: `${DAY}T00:00:00.000Z`,
    windowEndsAt: `${DAY}T18:29:59.000Z`,
    status: "assigned",
    workoutDayId: uuid(6),
    workoutDayName: "Lower body B",
    workoutDay: {
      id: uuid(6),
      name: "Lower body B",
      order: 1,
      exercises: [
        {
          id: uuid(100),
          name: "Romanian deadlift",
          order: 1,
          instructions: "",
          setTargets: [1, 2].map((order) => ({
            id: uuid(200 + order),
            order,
            reps: 10,
            loadLabel: "40 kg",
            rpe: null,
          })),
        },
      ],
    },
    execution: null,
    createdAt: START,
    updatedAt: START,
    ...over,
  });
}

const summaryOf = (execution: WorkoutExecution): WorkoutExecutionSummary =>
  workoutExecutionSummarySchema.parse(execution);

/** A workout the server holds for this assignment. */
const onServer = (): WorkoutExecution => ({
  ...synthesizeExecutionFromAssignment(assignment()),
  traineeUserId: uuid(7),
});

function phone() {
  const store = createMemorySyncStore();
  const server = {
    online: true,
    execution: null as WorkoutExecution | null,
    refusal: null as SyncMutationResult["error"] | null,
  };
  const orFail = <T,>(value: () => T): T => {
    if (!server.online) throw new TypeError("Network request failed");
    return value();
  };
  const api = {
    getWorkoutExecution: async () => orFail(() => server.execution!),
    getWorkoutAssignment: async () =>
      orFail(() =>
        assignment(server.execution ? { execution: summaryOf(server.execution) } : {}),
      ),
  } as unknown as FitBudApiClient;
  const sync = createSyncEngine(store, {
    pushSync: async ({ mutations }: { mutations: SyncMutationRequest[] }) =>
      orFail(() => ({
        results: mutations.map((mutation) => ({
          mutationId: mutation.mutationId,
          status: server.refusal ? ("rejected" as const) : ("applied" as const),
          recordId: mutation.recordId,
          serverVersion: 1,
          entityType: mutation.entityType,
          error: server.refusal,
        })),
      })),
    pullSync: async () => ({ changes: [], nextCursor: null, hasMore: false }),
  });
  const logSet = async (execution: WorkoutExecution, order: number, kg: number) => {
    const set = execution.exercises[0]!.sets[order - 1]!;
    await enqueueAndPush(sync, {
      recordId: execution.id,
      operation: "workout.complete_set",
      payload: {
        executionId: execution.id,
        assignmentId: execution.assignmentId,
        setExecutionId: set.id,
        setTargetId: set.setTargetId,
        body: { actualReps: 9, actualLoadKg: kg },
      },
    });
  };
  return { store, server, api, sync, logSet };
}

const setsOf = (execution: WorkoutExecution) =>
  execution.exercises[0]!.sets.map((set) => [set.status, set.actualReps, set.actualLoadLabel]);

describe("reopening a running workout", () => {
  it("with no connection it shows what was logged, sent or not (D-MFX1-46)", async () => {
    const { store, server, api, sync, logSet } = phone();
    server.execution = onServer();
    const running = assignment({ status: "in_progress", execution: summaryOf(server.execution) });
    const opened = await openActiveWorkout(api, sync, running);
    // Set 1 was logged in the log and reached the server; set 2 (from the lock
    // screen) is still in the outbox and nowhere else.
    keepWorkoutOnPhone(
      store,
      logSetLocally(opened, opened.exercises[0]!.sets[0]!.id, { actualReps: null, actualLoadLabel: null }, LOGGED),
    );
    server.online = false;
    await logSet(opened, 2, 42.5);

    const again = await openActiveWorkout(api, sync, running);
    expect(again.id).toBe(opened.id);
    expect(setsOf(again)).toEqual([
      ["completed", 10, "40 kg"],
      ["modified", 9, "42.5 kg"],
    ]);
  });

  it("a workout started with no connection keeps its logged sets too", async () => {
    const { store, server, api, sync, logSet } = phone();
    server.online = false;
    const opened = await openActiveWorkout(api, sync, assignment());
    keepWorkoutOnPhone(store, opened);
    await logSet(opened, 1, 40);
    const again = await openActiveWorkout(api, sync, assignment());
    expect(again.id).toBe(opened.id);
    expect(setsOf(again)).toEqual([
      ["modified", 9, "40 kg"],
      ["pending", null, null],
    ]);
  });

  it("the server's copy wins, with what it has not been sent yet on top", async () => {
    const { store, server, api, sync, logSet } = phone();
    const stored = onServer();
    keepWorkoutOnPhone(store, stored);
    server.online = false;
    await logSet(stored, 2, 45);
    server.online = true;
    server.execution = logSetLocally(
      stored,
      stored.exercises[0]!.sets[0]!.id,
      { actualReps: 12, actualLoadLabel: "40 kg" },
      LOGGED,
    );
    const opened = await openActiveWorkout(
      api,
      sync,
      assignment({ status: "in_progress", execution: summaryOf(server.execution) }),
    );
    expect(setsOf(opened)).toEqual([
      ["modified", 12, "40 kg"],
      ["modified", 9, "45 kg"],
    ]);
  });

  const wordsFor = (opening: Promise<WorkoutExecution>) =>
    opening.then(
      () => null,
      (err: unknown) => workoutStartError(err),
    );

  it("a workout discarded on this phone is not brought back", async () => {
    const { store, server, api, sync } = phone();
    server.online = false;
    const opened = await openActiveWorkout(api, sync, assignment());
    keepWorkoutOnPhone(store, opened);
    keepWorkoutOnPhone(store, discardLocally(opened));
    expect(await isWorkoutEndedOnPhone(store, { assignmentId: opened.assignmentId })).toBe(true);
    expect(await wordsFor(openActiveWorkout(api, sync, assignment()))).toBe(
      "This workout was already finished.",
    );
  });

  it("nor is one whose finish waits to be sent, though its open copy is still there", async () => {
    const { server, api, sync, logSet } = phone();
    server.execution = onServer();
    const running = assignment({ status: "in_progress", execution: summaryOf(server.execution) });
    const opened = await openActiveWorkout(api, sync, running);
    server.online = false;
    await logSet(opened, 1, 40);
    await enqueueAndPush(sync, {
      recordId: opened.id,
      operation: "workout.complete",
      payload: { executionId: opened.id, assignmentId: opened.assignmentId, body: {} },
    });
    expect(await wordsFor(openActiveWorkout(api, sync, running))).toBe(
      "This workout was already finished.",
    );
    // The server decides once it can be asked.
    server.online = true;
    expect((await openActiveWorkout(api, sync, running)).id).toBe(opened.id);
  });

  it("nor is one started offline, under the id it had before the server gave it one", async () => {
    const { store, server, api, sync } = phone();
    server.online = false;
    keepWorkoutOnPhone(store, await openActiveWorkout(api, sync, assignment()));
    server.online = true;
    server.execution = { ...onServer(), id: uuid(900) };
    const opened = await openActiveWorkout(api, sync, assignment());
    expect(opened.id).toBe(uuid(900));
    keepWorkoutOnPhone(store, finishLocally(opened, null));
    server.online = false;
    expect(await wordsFor(openActiveWorkout(api, sync, assignment()))).toBe(
      "This workout was already finished.",
    );
  });
});

describe("starting a workout", () => {
  it.each([true, false])("asks for the effort rating when the coach does: %s (D-MFX1-42)", async (asks) => {
    const { server, api, sync } = phone();
    server.online = false;
    const opened = await openActiveWorkout(api, sync, assignment({ requireSessionRpe: asks }));
    expect(opened.requireSessionRpe).toBe(asks);
  });

  it("a start the server turns away opens nothing and leaves nothing to send", async () => {
    const { store, server, api, sync } = phone();
    server.refusal = { code: "LOG_TIME_BEFORE_WINDOW", message: "The log time is before this item's window opened." };
    const failed = await openActiveWorkout(api, sync, assignment()).then(
      () => null,
      (err: unknown) => err,
    );
    expect(failed).toBeInstanceOf(ApiClientError);
    expect(workoutStartError(failed)).toBe(
      "This was logged before its day. Log it again on the day.",
    );
    expect(await store.listOutbox()).toEqual([]);
  });

  it("a refused start opens the workout the server already has", async () => {
    const { server, api, sync } = phone();
    server.refusal = { code: "INVALID_TRANSITION", message: "Workout cannot be started in the current state." };
    server.execution = onServer();
    expect((await openActiveWorkout(api, sync, assignment())).id).toBe(server.execution.id);
  });
});
