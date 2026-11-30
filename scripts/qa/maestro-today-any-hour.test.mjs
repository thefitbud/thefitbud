// Launch smoke at any hour (IST day boundary).
// Run with: node --test scripts/qa/maestro-today-any-hour.test.mjs
//
// The device-gate launch flow (device/launch/1-trainee-today.yaml) failed on both
// platforms in every run after 00:00 IST on Mon 30 Nov 2026 (device runs
// 46296016601..46328093312). The local demo seed is built for the trainee's IST
// civil day, so the demo trainee (Aarav) starts Monday with
//   - a workout still to do (Upper body A, 07:00): on Android none of the old text
//     markers ("Today's workout", "Rest day", "View summary", "This week") is in the
//     tree above the fold, because Android drops the 1 px srOnly heading;
//   - his Sunday check-in reviewed with no note and no next check-in on cadence, so
//     the Today check-in card reads "Rahul reviewed your check-in." through Tuesday;
//     the flows "drained the banner" by those words and waited forever on iOS, which
//     lists the off-screen card.
// Both are valid loaded states. This test pins the flow-side contract that keeps the
// launch smoke independent of the day and hour: the required "Today loaded" text
// proofs match the summary card's Workout chip in every state, and banner drains
// target the in-app banner's testID, never words the Today screen also shows.
// Node built-ins only, so it runs in the device-harness-tests job.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const maestroRoot = join(repoRoot, "apps/mobile/.maestro");
const read = (rel) => readFileSync(join(repoRoot, rel), "utf8");

// Every loaded Today, by the summary card's Workout chip accessibility label.
const WORKOUT_CHIP_STATES = {
  "workout still to do (Mon 00:30 IST)": "Workout 0 of 1",
  "workout done": "Workout 1 of 1, done",
  "rest day": "Workout: rest day",
};
// What the Today check-in card shows while the latest check-in is reviewed.
const REVIEWED_CARD_BODY = "Rahul reviewed your check-in.";

/** Maestro text selectors are regular expressions matched against the whole label. */
function maestroMatches(pattern, label) {
  return new RegExp(`^(?:${pattern})$`, "s").test(label);
}

function unquote(raw) {
  const value = raw.trim();
  if (value.startsWith('"')) return JSON.parse(value);
  if (value.startsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  return value;
}

/**
 * The `extendedWaitUntil` / `assertVisible` / `assertNotVisible` steps of a flow, with
 * their text selector (when it is a plain string) and whether they are optional.
 * Line-based: the flows are block YAML, one key per line.
 */
function steps(source) {
  const lines = source.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const assertMatch = line.match(/^(\s*)- (assertVisible|assertNotVisible):\s*(".*"|'.*')\s*$/);
    if (assertMatch) {
      out.push({ kind: assertMatch[2], text: unquote(assertMatch[3]), optional: false, line: i + 1 });
      continue;
    }
    const waitMatch = line.match(/^(\s*)- extendedWaitUntil:\s*$/);
    if (!waitMatch) continue;
    const indent = waitMatch[1].length;
    const step = { kind: "extendedWaitUntil", optional: false, line: i + 1 };
    for (let j = i + 1; j < lines.length; j++) {
      const inner = lines[j];
      if (inner.trim() === "" || inner.trim().startsWith("#")) continue;
      if (inner.search(/\S/) <= indent + 1) break;
      const kv = inner.match(/^\s*(visible|notVisible|optional|timeout):\s*(.*)$/);
      if (!kv) continue;
      if (kv[1] === "optional") step.optional = kv[2].trim() === "true";
      else if ((kv[1] === "visible" || kv[1] === "notVisible") && kv[2].trim() !== "") {
        step.mode = kv[1];
        step.text = unquote(kv[2]);
      } else if (kv[1] === "visible" || kv[1] === "notVisible") {
        step.mode = kv[1];
      }
    }
    out.push(step);
  }
  return out;
}

const PROOF_FILES = [
  "apps/mobile/.maestro/common/sign-in-password.yaml",
  "apps/mobile/.maestro/device/z12-36/sign-in-password.yaml",
  "apps/mobile/.maestro/common/wait-trainee-today-ready.yaml",
  "apps/mobile/.maestro/common/wait-signed-in-home.yaml",
];

test("the chip labels this test relies on are the ones the app renders", () => {
  const card = read("apps/mobile/src/trainee/today/TodaySummaryCard.tsx");
  assert.ok(card.includes('"Workout: rest day"'), "rest-day chip label");
  assert.ok(
    card.includes("`Workout ${props.workoutDone} of ${props.workoutTotal}${workoutDone ? \", done\" : \"\"}`"),
    "to-do / done chip label",
  );
  assert.ok(card.includes('testID="today-summary"'), "today-summary testID");
  const checkin = read("apps/mobile/src/trainee/pickTodayCheckin.ts");
  assert.ok(checkin.includes("`${coachFirst} reviewed your check-in.`"), "reviewed check-in card body");
  const host = read("apps/mobile/src/components/notice/NoticeHost.tsx");
  assert.ok(host.includes('testID="notice-banner"'), "the in-app banner keeps its testID");
});

for (const file of PROOF_FILES) {
  test(`${relative(repoRoot, join(repoRoot, file))}: every required Today text proof matches a loaded Today at any hour`, () => {
    const required = steps(read(file)).filter(
      (s) => s.kind === "extendedWaitUntil" && s.mode === "visible" && typeof s.text === "string" && !s.optional,
    );
    const todayProofs = required.filter((s) => /Today's workout|Rest day|This week/.test(s.text));
    assert.ok(todayProofs.length > 0, `${file} has a required Today text proof`);
    for (const proof of todayProofs) {
      for (const [state, label] of Object.entries(WORKOUT_CHIP_STATES)) {
        assert.ok(
          maestroMatches(proof.text, label),
          `${file}:${proof.line} must accept "${label}" (${state}); pattern: ${proof.text}`,
        );
      }
    }
  });
}

test("the launch flow asserts the day's workout state in every seeded state, and not an unknown one", () => {
  const file = "apps/mobile/.maestro/device/launch/1-trainee-today.yaml";
  const source = read(file);
  const asserts = steps(source).filter((s) => s.kind === "assertVisible" && /Workout/.test(s.text));
  assert.equal(asserts.length, 1, "one Workout-state assertion");
  for (const [state, label] of Object.entries(WORKOUT_CHIP_STATES)) {
    assert.ok(maestroMatches(asserts[0].text, label), `accepts "${label}" (${state})`);
  }
  assert.ok(!maestroMatches(asserts[0].text, "Workout unavailable"), "an unknown workout state is not loaded");
  // Still signed in AND loaded: summary card, no failure banner, no skeleton.
  assert.match(source, /scrollUntilVisible:\s*\n\s*element:\s*\n\s*id: "today-summary"/);
  assert.match(source, /assertNotVisible: "\.\*Couldn't refresh\.\*"/);
  assert.match(source, /runFlow: \.\.\/\.\.\/common\/wait-trainee-today-ready\.yaml/);
  assert.match(read("apps/mobile/.maestro/common/wait-trainee-today-ready.yaml"), /notVisible: "\.\*Loading your day\.\*"/);
});

function flowFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...flowFiles(full));
    else if (name.endsWith(".yaml")) out.push(full);
  }
  return out;
}

test("no flow waits for the Today check-in card's words to go away", () => {
  const offenders = [];
  for (const full of flowFiles(maestroRoot)) {
    for (const s of steps(readFileSync(full, "utf8"))) {
      if (s.kind === "extendedWaitUntil" && s.mode === "notVisible" && typeof s.text === "string" && !s.optional) {
        if (maestroMatches(s.text, REVIEWED_CARD_BODY)) offenders.push(`${relative(repoRoot, full)}:${s.line} ${s.text}`);
      }
    }
  }
  assert.deepEqual(offenders, [], "drain the in-app banner by id \"notice-banner\" instead");
});

test("the shared Today subflows drain the in-app banner by its testID", () => {
  for (const file of [...PROOF_FILES, "apps/mobile/.maestro/device/z12-44/finish-session.yaml"]) {
    const source = read(file);
    assert.match(
      source,
      /when:\s*\n\s*visible:\s*\n\s*id: "notice-banner"[\s\S]*?notVisible:\s*\n\s*id: "notice-banner"/,
      `${file} drains notice-banner`,
    );
    assert.ok(!/reviewed your check-in\.\*"/.test(source), `${file} no longer matches the banner by its words`);
  }
});

test("the old markers really missed the Monday-morning state (mutation check)", () => {
  const old = "Today's workout.*|This week|Rest day|Recovery is part of the plan|View summary|Needs you|Choose mode|preparing your plan";
  assert.ok(!maestroMatches(old, WORKOUT_CHIP_STATES["workout still to do (Mon 00:30 IST)"]));
  assert.ok(maestroMatches(".*reviewed your check-in.*", REVIEWED_CARD_BODY));
});
