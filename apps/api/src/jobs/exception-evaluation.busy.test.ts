import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setTestDbOverride } from "../db/client.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import { D1_IMPORT_BUSY_MESSAGE, isD1ImportBusyError } from "../lib/d1-busy.js";
import type { Env } from "../types.js";

const evaluateDueExceptions = vi.hoisted(() => vi.fn());

vi.mock("../domain/exceptions.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../domain/exceptions.js")>();
  return { ...actual, evaluateDueExceptions };
});

const { ExceptionSweepFailed, handleScheduledExceptionEvaluation } = await import(
  "./exception-evaluation.js"
);

const SEED = "2026-10-26T00:30:00.000Z";
const NOW = "2026-10-27T09:00:00.000Z";
const env = { DB: {} as D1Database } as Env;

describe("cron.exception_evaluation import-busy and page failures (FITBUD-API-1C)", () => {
  let handle: MemoryDbHandle;

  beforeAll(async () => {
    await prepareDemoSeededDb(SEED);
  }, 120_000);

  beforeEach(async () => {
    handle = await createDemoSeededDb(SEED);
    evaluateDueExceptions.mockReset();
  });

  afterEach(() => {
    setTestDbOverride(null);
    handle.close();
  });

  it("rethrows D1 import-busy so the scheduler can skip the tick", async () => {
    const busy = new Error("Failed query: select 1", {
      cause: new Error(`D1_ERROR: ${D1_IMPORT_BUSY_MESSAGE}`),
    });
    evaluateDueExceptions.mockRejectedValue(busy);
    setTestDbOverride(handle.db);

    await expect(handleScheduledExceptionEvaluation(env, new Date(NOW))).rejects.toSatisfy(
      (error: unknown) => isD1ImportBusyError(error) && error === busy,
    );
  });

  it("still raises ExceptionSweepFailed with the underlying cause for other page errors", async () => {
    const cause = new Error("evaluation exploded");
    evaluateDueExceptions.mockRejectedValue(cause);
    setTestDbOverride(handle.db);

    await expect(handleScheduledExceptionEvaluation(env, new Date(NOW))).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof ExceptionSweepFailed &&
        error.cause === cause &&
        error.message === "Exception evaluation failed for at least one page.",
    );
  });
});
