import { afterEach, describe, expect, it } from "vitest";
import { setTestDbOverride } from "../db/client.js";
import type { MemoryDbHandle } from "../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../test-support/seeded-db.js";
import { evaluateAndEnqueueReminders } from "../domain/reminders.js";

const SEED = "2026-10-26T00:30:00.000Z";
const RUN_AT = "2026-10-26T09:45:00.000Z";
const TRAINEE = "pooja.silent@demo.fitbud.test";

let handle: MemoryDbHandle | undefined;

afterEach(() => {
  setTestDbOverride(null);
  handle?.close();
  handle = undefined;
});

async function activeClientReminders(): Promise<number> {
  await prepareDemoSeededDb(SEED);
  handle = await createDemoSeededDb(SEED);
  setTestDbOverride(handle.db);
  const userId = String(
    handle.sqlite.exec(`select user_id from user_identities where email_norm = '${TRAINEE}'`)[0]!
      .values[0]![0],
  );
  await evaluateAndEnqueueReminders(handle.db, {
    now: RUN_AT,
    queue: null,
    pushProviderMode: "test",
    deliverInline: false,
  });
  const count = Number(
    handle.sqlite.exec(
      `select count(*) from notifications where recipient_user_id = '${userId}' and created_at = '${RUN_AT}'`,
    )[0]!.values[0]![0],
  );
  handle.close();
  handle = undefined;
  return count;
}

describe("reminders for a paused client", () => {
  it("sends the client reminders normally, and none once the trainer pauses them", async () => {
    const whenActive = await activeClientReminders();
    expect(whenActive).toBeGreaterThan(0);

    await prepareDemoSeededDb(SEED);
    handle = await createDemoSeededDb(SEED);
    setTestDbOverride(handle.db);
    const userId = String(
      handle.sqlite.exec(`select user_id from user_identities where email_norm = '${TRAINEE}'`)[0]!
        .values[0]![0],
    );
    handle.sqlite.run(
      `update coaching_relationships set paused_at = ? where trainee_user_id = ?`,
      [SEED, userId],
    );
    const result = await evaluateAndEnqueueReminders(handle.db, {
      now: RUN_AT,
      queue: null,
      pushProviderMode: "test",
      deliverInline: false,
    });
    const forTrainee = Number(
      handle.sqlite.exec(
        `select count(*) from notifications where recipient_user_id = '${userId}' and created_at = '${RUN_AT}'`,
      )[0]!.values[0]![0],
    );
    expect(forTrainee).toBe(0);
    // The sweep still ran for everyone else.
    expect(result.notificationsCreated).toBeGreaterThan(0);
  }, 180_000);
});
