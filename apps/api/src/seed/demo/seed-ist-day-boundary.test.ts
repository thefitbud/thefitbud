import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDemoSeedSql } from "./build.js";
import { loadDemoLibraryIndex } from "./personas.js";
import { createMemoryDb, type MemoryDbHandle } from "../../test-support/memory-db.js";

/**
 * Launch smoke at any hour (device runs 46296016601..46328093312): the device gate
 * seeds the local API with `pnpm db:reset` at the runner's clock, which is UTC, and
 * signs in as the demo trainee, whose timezone is Asia/Kolkata. From 18:30 UTC the
 * runner's UTC date is a day behind the trainee's. The seed must build "today" from
 * the trainee's IST civil day, so Today is a real, loaded day at 23:00 IST and at
 * 00:30 IST alike. Here: Sun 29 Nov 2026 23:00 IST (17:30 UTC, same civil date in
 * UTC and IST) and Mon 30 Nov 2026 00:30 IST (19:00 UTC, still Sun 29 Nov in UTC).
 *
 * The Monday instant is also the state the launch flow has to accept: Aarav's
 * Upper body A is still to do (Android shows no "Today's workout" / "Rest day"
 * text then), which scripts/qa/maestro-today-any-hour.test.mjs pins on the
 * flow side.
 */
const AARAV = "aarav.ontrack@demo.fitbud.test";
const REL = `(SELECT cr.id FROM coaching_relationships cr JOIN user_identities ui ON ui.user_id = cr.trainee_user_id WHERE ui.email_norm = '${AARAV}')`;

const CASES = [
  { instant: "2026-11-29T17:30:00.000Z", istDay: "2026-11-29", label: "Sun 29 Nov 23:00 IST", workoutToday: false },
  { instant: "2026-11-29T19:00:00.000Z", istDay: "2026-11-30", label: "Mon 30 Nov 00:30 IST", workoutToday: true },
] as const;

describe.each(CASES)("demo seed at $label", ({ instant, istDay, workoutToday }) => {
  let handle: MemoryDbHandle;
  let sql = "";
  const q = (text: string) => handle.sqlite.exec(text)[0]?.values ?? [];

  beforeAll(async () => {
    handle = await createMemoryDb({ foreignKeys: true, librarySeed: true });
    sql = buildDemoSeedSql({ referenceInstant: instant, passwordHash: "ist-boundary-test-hash", libraryIndex: loadDemoLibraryIndex(handle.sqlite) });
    handle.sqlite.exec(sql);
  }, 120_000);

  afterAll(() => handle?.close());

  it("uses the trainee's IST civil day as the reference day, not the UTC date", () => {
    expect(sql).toContain(`reference=${istDay} `);
    expect(q(`SELECT u.timezone FROM users u JOIN user_identities ui ON ui.user_id = u.id WHERE ui.email_norm = '${AARAV}'`)).toEqual([["Asia/Kolkata"]]);
  });

  it("gives the trainee a full day of meals on his IST today, opening in the IST morning", () => {
    const meals = q(`SELECT window_starts_at FROM meal_assignments WHERE coaching_relationship_id = ${REL} AND local_date = '${istDay}' ORDER BY window_starts_at`).map((r) => String(r[0]));
    expect(meals.length).toBe(4);
    // Breakfast 08:00 IST = 02:30 UTC on the same civil date.
    expect(meals[0]).toBe(`${istDay}T02:30:00.000Z`);
    // Nothing is assigned on a day the trainee has not reached yet beyond the plan horizon.
    const latest = String(q(`SELECT max(local_date) FROM meal_assignments WHERE coaching_relationship_id = ${REL}`)[0]?.[0]);
    const horizon = new Date(Date.parse(`${istDay}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
    expect(latest).toBe(horizon);
  });

  it(workoutToday ? "has today's workout still to do (Mon: Upper body A)" : "has no workout today (Sun: rest day)", () => {
    const today = q(
      `SELECT wa.window_starts_at, (SELECT count(*) FROM workout_executions we WHERE we.assignment_id = wa.id) FROM workout_assignments wa WHERE wa.coaching_relationship_id = ${REL} AND wa.local_date = '${istDay}'`,
    );
    if (!workoutToday) {
      expect(today).toEqual([]);
      return;
    }
    expect(today.length).toBe(1);
    // 07:00 IST, after the instant: not started, so the card reads "Workout 0 of 1".
    expect(String(today[0]![0])).toBe(`${istDay}T01:30:00.000Z`);
    expect(Number(today[0]![1])).toBe(0);
  });
});
