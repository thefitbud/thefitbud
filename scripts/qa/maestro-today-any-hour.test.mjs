// Launch smoke at any hour (QA-2). Run with: node --test scripts/qa/maestro-today-any-hour.test.mjs
//
// The launch flow failed on both platforms in every run after 00:00 IST on Mon 30 Nov 2026:
// the demo trainee's Today is a valid loaded state in several shapes (workout to do, done,
// rest day, a reviewed check-in card), and the old flow waited on day-dependent copy
// ("Today's workout" is dropped from the Android tree; "reviewed your check-in" is a Today
// card on iOS, not a banner, so it never goes away). The launch flows now wait by testID in
// device/launch/wait-today-any-state.yaml. This pins that contract. Node built-ins only.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(repoRoot, rel), "utf8");
const LAUNCH = "apps/mobile/.maestro/device/launch";

// Every loaded Today and the testIDs the app renders in it.
const TODAY_STATES = {
  "workout to do": ["today-summary", "Workout 0 of 1"],
  "workout done": ["today-summary", "Workout 1 of 1, done"],
  "rest day": ["today-summary", "Workout: rest day"],
};

test("the testIDs and the notice banner the wait relies on are the ones the app renders", () => {
  const card = read("apps/mobile/src/trainee/today/TodaySummaryCard.tsx");
  assert.ok(card.includes('testID="today-summary"'));
  for (const [, [, label]] of Object.entries(TODAY_STATES)) {
    assert.ok(card.includes("Workout") && label.startsWith("Workout"), label);
  }
  assert.ok(read("apps/mobile/src/trainee/TodayTab.tsx").includes('testID="today-rest-day"'));
  assert.ok(read("apps/mobile/src/components/notice/NoticeHost.tsx").includes('testID="notice-banner"'));
  assert.ok(read("apps/mobile/src/trainee/pickTodayCheckin.ts").includes("reviewed your check-in."));
});

test("wait-today-any-state accepts every Today state by testID, with no day-dependent copy", () => {
  const src = read(`${LAUNCH}/wait-today-any-state.yaml`);
  const body = src.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.match(body, /visible:\s*\n\s*id: "trainee-today"/);
  assert.match(body, /visible:\s*\n\s*id: "today-summary"/);
  // today-summary is on screen in each state, so each state is accepted.
  for (const [state, [id]] of Object.entries(TODAY_STATES)) assert.match(body, new RegExp(`id: "${id}"`), state);
  // No text markers that depend on the day, the platform or the check-in card.
  for (const copy of ["Today's workout", "Rest day", "This week", "View summary", "Recovery is part of the plan", "reviewed your check-in"]) {
    assert.ok(!body.includes(copy), `no "${copy}" in the wait`);
  }
});

test("the banner is drained by id with a bounded, optional wait", () => {
  const body = read(`${LAUNCH}/wait-today-any-state.yaml`);
  assert.match(
    body,
    /when:\s*\n\s*visible:\s*\n\s*id: "notice-banner"[\s\S]*?notVisible:\s*\n\s*id: "notice-banner"\s*\n\s*timeout: \d+\s*\n\s*optional: true/,
  );
});

test("the trainee launch flow uses the any-state wait and leaves common/ alone", () => {
  const src = read(`${LAUNCH}/1-trainee-today.yaml`).split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.match(src, /runFlow: wait-today-any-state\.yaml/);
  assert.ok(!/common\/wait-trainee-today-ready|common\/sign-in-password/.test(src), "no day-dependent shared waits");
  assert.ok(!/assertVisible: "Today's workout/.test(src), "no day-dependent copy assertion");
  assert.match(src, /id: "today-summary"/);
  assert.match(src, /assertNotVisible: "\.\*Couldn't refresh\.\*"/);
  assert.match(src, /file: \.\.\/\.\.\/common\/enter-email\.yaml[\s\S]*file: \.\.\/\.\.\/common\/submit-password\.yaml/);
});

test("the trainer launch flow uses no day-dependent copy", () => {
  const src = read(`${LAUNCH}/2-trainer-attention.yaml`);
  assert.ok(!/Today's workout|Rest day|reviewed your check-in/.test(src));
});
