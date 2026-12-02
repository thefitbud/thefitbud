// Guard: Maestro flows wait out the in-app notice banner by its testID
// ("notice-banner", NoticeHost.tsx), never by the banner's words.
// Run with: node --test scripts/qa/maestro-banner-drain.test.mjs
//
// Why: the check-in review banner says "<Coach> reviewed your check-in", and the
// Today check-in card (TodayCheckinCard in CheckinScreen.tsx) says
// "<Coach> reviewed your check-in." for as long as the latest check-in is
// reviewed without a note. On iOS Maestro matches that card below the fold, so
// `extendedWaitUntil: notVisible: ".*reviewed your check-in.*"` never ended and
// 4 of 13 iOS flows failed after 15 s with the banner long gone (device run
// 46296789641, screenshots on refs/device-gate/46296789641). Node built-ins only,
// so the qa-scripts job (which installs nothing) runs it.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const maestroRoot = join(repoRoot, "apps/mobile/.maestro");

/** Words the banner shares with on-screen content, so they never identify the banner. */
const BANNER_WORDS = /reviewed your check-in/i;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.ya?ml$/.test(name)) out.push(path);
  }
  return out;
}

/**
 * Problems in one flow: a wait or gate on the banner's words, i.e. `notVisible:` /
 * `assertNotVisible:` (draining it) or a bare `visible:` (a `when:` gate or an
 * `extendedWaitUntil`). `assertVisible:` stays allowed, so a flow can still check
 * the check-in card's own line ("Rahul reviewed your check-in.").
 */
export function bannerDrainProblems(text) {
  const problems = [];
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (line.trimStart().startsWith("#")) return;
    const m = line.match(/^\s*(?:-\s*)?(visible|notVisible|assertNotVisible):\s*(.+)$/);
    if (m && BANNER_WORDS.test(m[2])) {
      problems.push(`line ${i + 1}: ${m[1]} on the banner's words; use id: "notice-banner"`);
    }
  });
  return problems;
}

test("a wait on the banner's words is rejected (self-test)", () => {
  const bad = [
    "- runFlow:",
    "    when:",
    '      visible: ".*reviewed your check-in.*"',
    "    commands:",
    "      - extendedWaitUntil:",
    '          notVisible: ".*reviewed your check-in.*"',
  ].join("\n");
  assert.equal(bannerDrainProblems(bad).length, 2);
  assert.equal(bannerDrainProblems('- assertNotVisible: ".*reviewed your check-in.*"').length, 1);
  // The card's own line may still be asserted.
  assert.deepEqual(bannerDrainProblems('- assertVisible: "Rahul reviewed your check-in\\."'), []);
  const good = [
    "# the card reads \"Rahul reviewed your check-in.\"",
    "- runFlow:",
    "    when:",
    "      visible:",
    '        id: "notice-banner"',
  ].join("\n");
  assert.deepEqual(bannerDrainProblems(good), []);
});

test("the shared waits drain the notice banner by testID, not its words", () => {
  const failures = [];
  const shared = ["wait-signed-in-home.yaml", "wait-trainee-today-ready.yaml"];
  for (const file of walk(maestroRoot).filter((f) => shared.some((n) => f.endsWith(`/common/${n}`)))) {
    for (const problem of bannerDrainProblems(readFileSync(file, "utf8"))) {
      failures.push(`${relative(repoRoot, file)}: ${problem}`);
    }
  }
  assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
});
