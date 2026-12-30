/**
 * Meals (QT6): today's assignments, the compliance summary, and one logged-meal round
 * trip as QA Aarav (D-QA1-7: the nightly run may log meals on the QA accounts; the reset
 * restores them).
 *
 * The write picks a meal that can honestly be confirmed: not logged yet, not locked, not
 * requiring a photo, and with its window already open. The seed guarantees one such meal
 * before the run day (loggableMealsOnTrack), so the hour the nightly starts at no longer
 * decides whether there is anything to confirm.
 */
import {
  mealAssignmentListResponseSchema,
  mealAssignmentSchema,
  mealComplianceSchema,
  mealComplianceSummaryResponseSchema,
  type MealAssignment,
} from "@fitbud/contracts";
import { addDaysToLocalDate } from "@fitbud/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { todaysExpectations } from "./expectations.js";
import {
  dataOf,
  errorOf,
  getData,
  localToday,
  newIdempotencyKey,
  relationshipIdOf,
  run,
  send,
  stable,
} from "./helpers.js";
import { sessionFor, smokeHttp } from "./run-context.js";

const http = smokeHttp();
const rid = relationshipIdOf("ontrack");
const dayLogsSchema = z.object({ logs: z.object({ meals: z.number().int() }) });
/** How far back the round trip looks for a meal whose window has opened. */
const LOOKBACK_DAYS = 7;

describe("meal assignments", () => {
  it("today's meals parse, match the seed, and are the same for the trainer", async (t) => {
    const trainee = sessionFor(t, "ontrack");
    const trainer = sessionFor(t, "trainer");
    const today = await localToday(http, trainee);
    const path = `/meals/relationships/${rid}/assignments?fromDate=${today}&toDate=${today}`;
    const asTrainee = await getData(http, trainee, path, mealAssignmentListResponseSchema);
    expect(asTrainee.items.length).toBeGreaterThanOrEqual(stable.guarantees.mealAssignmentsTodayMin);
    for (const item of asTrainee.items) expect(item.localDate).toBe(today);

    const expected = todaysExpectations(run, "ontrack", today);
    if (expected) {
      expect(asTrainee.items.map((item) => item.mealName).sort()).toEqual([...expected.mealNames].sort());
    }

    // Trainer and trainee surfaces show the same coaching state.
    const asTrainer = await getData(http, trainer, path, mealAssignmentListResponseSchema);
    expect(asTrainer.items.map((item) => item.id).sort()).toEqual(asTrainee.items.map((item) => item.id).sort());
  });

  it("the compliance summary parses", async (t) => {
    const trainee = sessionFor(t, "ontrack");
    const today = await localToday(http, trainee);
    const summary = await getData(
      http,
      trainee,
      `/meals/relationships/${rid}/compliance?fromDate=${today}&toDate=${today}`,
      mealComplianceSummaryResponseSchema,
    );
    expect(summary.items.length).toBeGreaterThanOrEqual(stable.guarantees.mealAssignmentsTodayMin);
  });
});

describe("logging a planned meal", () => {
  it("confirm is idempotent, shows in the day and the trainer's view, and cannot be logged twice", async (t) => {
    const trainee = sessionFor(t, "ontrack");
    const trainer = sessionFor(t, "trainer");
    const today = await localToday(http, trainee);
    // The nightly starts anywhere between about 06:00 and 10:30 IST, before any of
    // today's unlogged meals opens, so the candidates include the last week: the seed
    // guarantees one required meal before today that QA Aarav never logged
    // (guarantees.loggableMealsOnTrack): on time before its window ends, "logged late"
    // after, both ordinary product states. The log-time rule (LOG_TIME_BEFORE_WINDOW) is never sidestepped:
    // only a meal whose window has already opened is a candidate.
    const fromDate = addDaysToLocalDate(today, -LOOKBACK_DAYS);
    const listPath = `/meals/relationships/${rid}/assignments?fromDate=${fromDate}&toDate=${today}`;
    const before = await getData(http, trainee, listPath, mealAssignmentListResponseSchema);
    const now = Date.now();

    const candidates = before.items
      .filter(
        (item: MealAssignment) =>
          item.compliance === null &&
          !item.loggingLocked &&
          !item.photoRequired &&
          item.scheduleStatus === "scheduled" &&
          Date.parse(item.windowStartsAt) <= now,
      )
      .sort((a, b) => a.windowStartsAt.localeCompare(b.windowStartsAt));
    const target = candidates.at(-1);
    if (!target) {
      // An earlier run since the last reset (a re-run of this job) may have confirmed
      // the guaranteed meal. Say so, rather than fail on state this run did not set up;
      // anything else means the seed guarantee is missing, which is a failure.
      const confirmedSinceSeed = before.items.some(
        (item) => item.localDate < today && item.compliance?.loggedAt.slice(0, 10) === new Date(now).toISOString().slice(0, 10),
      );
      if (confirmedSinceSeed && (stable.guarantees.loggableMealsOnTrack ?? 0) > 0) {
        t.skip("An earlier run since the last reset already confirmed QA Aarav's open meal; the nightly reset restores it.");
      }
      throw new Error(
        `No open, unlogged, photo-free meal for QA Aarav between ${fromDate} and ${today}; the seed guarantees one (loggableMealsOnTrack).`,
      );
    }
    const dayPath = `/me/day/${target.localDate}`;
    const dayBefore = await getData(http, trainee, dayPath, dayLogsSchema);

    const key = newIdempotencyKey();
    const confirmPath = `/meals/assignments/${target.id}/confirm`;
    const first = dataOf(
      await send(http, trainee, "POST", confirmPath, { body: {}, idempotencyKey: key }),
      mealComplianceSchema,
    );
    expect(first.assignmentId).toBe(target.id);
    expect(first.outcome).toBe("confirmed");

    // The same key and request replays the stored result: same record, not a second log.
    const replay = dataOf(
      await send(http, trainee, "POST", confirmPath, { body: {}, idempotencyKey: key }),
      mealComplianceSchema,
    );
    expect(replay.id).toBe(first.id);

    // It shows in the trainee's day, and the trainer sees the same state.
    const dayAfter = await getData(http, trainee, dayPath, dayLogsSchema);
    expect(dayAfter.logs.meals).toBe(dayBefore.logs.meals + 1);
    const seenByTrainer = await getData(http, trainer, `/meals/assignments/${target.id}`, mealAssignmentSchema);
    expect(seenByTrainer.compliance?.id).toBe(first.id);

    // A new key cannot log the same meal again. On its own day the answer names the
    // log that is there; the days before are closed (`canLog`: edit_window_closed).
    const again = await send(http, trainee, "POST", confirmPath, {
      body: {},
      idempotencyKey: newIdempotencyKey(),
    });
    expect(errorOf(again)).toEqual({
      status: 409,
      code: target.localDate === today ? "COMPLIANCE_ALREADY_RECORDED" : "LOCKED",
    });
  });
});
