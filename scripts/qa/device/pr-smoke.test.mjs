// The device gate's pull-request smoke: which PRs run it (pr-scope.mjs), which journeys
// run beside `launch`, and the per-platform/role outcome table (pr-report.mjs).
// Run with: node --test scripts/qa/device/pr-smoke.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FANOUT_CAP, diffRange, fileRefs, journeysFor, main as prScopeMain, mobileRule, optInFrom, prScope, toMarkdown, unwrapMarkdown } from "./pr-scope.mjs";
import { combine, flowName, platformReport } from "./pr-report.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "pr-smoke-"));
}

function write(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

const flow = (name, tags, body = "") => `appId: com.thefitbud.mobile.staging\nname: ${name}\ntags:\n${tags.map((t) => `  - ${t}`).join("\n")}\n---\n- launchApp\n${body}`;

/** A small Maestro workspace shaped like apps/mobile/.maestro. */
function workspace() {
  const root = tmp();
  write(path.join(root, "config.yaml"), "flows:\n  - \"flows/**\"\n");
  write(path.join(root, "common/sign-in-password.yaml"), "appId: x\n---\n- tapOn: Sign in\n");
  write(path.join(root, "device/launch/1-trainee-today.yaml"), flow("Launch smoke, trainee Today loads", ["device", "launch", "trainee"], "- runFlow:\n    file: ../../common/sign-in-password.yaml\n"));
  write(path.join(root, "device/launch/2-trainer-attention.yaml"), flow("Launch smoke, trainer Attention loads", ["device", "launch", "trainer"], "- runFlow:\n    file: ../../common/sign-in-password.yaml\n"));
  write(path.join(root, "device/z12-50/nudge-client.yaml"), "appId: x\n---\n- runScript: share.js\n");
  write(path.join(root, "device/z12-50/share.js"), "output.x = 1;\n");
  write(path.join(root, "device/z12-44/1-workout-tab.yaml"), flow("Workout tab", ["device", "trainee", "z12-44"], "- runFlow:\n    file: select-day.yaml\n"));
  write(path.join(root, "device/z12-44/select-day.yaml"), "appId: x\n---\n- tapOn: Mon\n");
  write(path.join(root, "flows/v3/F20-triage-nudge.yaml"), flow("F20 Trainer nudges", ["device", "trainer", "z12-50"], "- runFlow:\n    file: ../../device/z12-50/nudge-client.yaml\n- runFlow: ../../common/sign-in-password.yaml\n"));
  write(path.join(root, "flows/v3/F08-log-it-myself.yaml"), flow("F08 Log it myself", ["device", "trainee"], "- runFlow: ../../common/sign-in-password.yaml\n"));
  write(path.join(root, "flows/v3/F09-diet.yaml"), flow("F09 Diet", ["device", "trainee"], "- runFlow: ../../common/sign-in-password.yaml\n"));
  write(path.join(root, "flows/trainee/today.yaml"), flow("Trainee Today", ["full", "smoke", "trainee"]));
  return root;
}

// ---------- which PRs run the smoke ----------

test("the mobile app, its workspace packages, the root install and the harness trigger the smoke", () => {
  for (const f of [
    "apps/mobile/src/screens/Today.tsx",
    "apps/mobile/app.config.js",
    "apps/mobile/.maestro/flows/v3/F08-log-it-myself.yaml",
    "packages/ui-mobile/src/Button.tsx",
    "packages/contracts/src/today.ts",
    "packages/core/src/dates.ts",
    "packages/api-client/src/client.ts",
    "packages/tokens/src/colors.ts",
    "packages/config/tsconfig/library.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "package.json",
    ".npmrc",
    ".nvmrc",
    "turbo.json",
    "tsconfig.base.json",
    "scripts/qa/device/run-gate.sh",
    "scripts/qa/device/pr-smoke.test.mjs",
    "scripts/qa/device/README.md",
    ".github/workflows/device.yml",
    "scripts/qa/build-ios-sim.sh",
    "scripts/qa/summarize.mjs",
  ]) {
    assert.ok(mobileRule(f), `${f} should trigger the device smoke`);
  }
});

test("other apps, unrelated packages, docs and unit tests do not trigger it", () => {
  for (const f of [
    "apps/api/src/routes/today.ts",
    "apps/trainer-web/src/App.tsx",
    "packages/brand/src/logo.ts",
    "packages/brand/web/favicon.svg",
    "packages/config/eslint/base.js",
    "packages/config/slo-guardrails.js",
    "packages/config/vitest/base.ts",
    "docs/runbooks/device-gate.md",
    "apps/mobile/README.md",
    "apps/mobile/.maestro/README.md",
    "apps/mobile/src/lib/dates.test.ts",
    "packages/core/src/rules.spec.ts",
    "scripts/qa/run-maestro.sh",
    ".github/workflows/qa.yml",
    "apps/api/package.json",
  ]) {
    assert.equal(mobileRule(f), null, `${f} should not trigger the device smoke`);
  }
});

test("a PR with no mobile change does not run, and maps no journeys or opt-ins", () => {
  const s = prScope({ changed: ["apps/api/src/x.ts", "docs/a.md"], body: "Device flows: z12-44", root: workspace() });
  assert.equal(s.run, false);
  assert.deepEqual(s.journeys, []);
  assert.deepEqual(s.optIn, []);
  assert.equal(s.flows, "launch");
  assert.match(toMarkdown(s), /skipped/);
});

// ---------- journeys from changed flow files ----------

test("fileRefs reads block and inline runFlow / runScript references", () => {
  assert.deepEqual(fileRefs("- runFlow:\n    file: ../../common/a.yaml\n- runFlow: b.yaml\n- runScript: c.js\n- runScript:\n    file: \"d.js\"\n"), [
    "../../common/a.yaml",
    "b.yaml",
    "c.js",
    "d.js",
  ]);
});

test("a changed journey runs itself; a changed subflow or script runs the journeys that call it", () => {
  const root = workspace();
  const p = (rel) => `apps/mobile/.maestro/${rel}`;
  assert.deepEqual(journeysFor([p("flows/v3/F08-log-it-myself.yaml")], root).journeys, ["flows/v3/F08-log-it-myself.yaml"]);
  assert.deepEqual(journeysFor([p("device/z12-44/select-day.yaml")], root).journeys, ["device/z12-44/1-workout-tab.yaml"]);
  // Transitive: share.js <- nudge-client.yaml <- F20.
  assert.deepEqual(journeysFor([p("device/z12-50/share.js")], root).journeys, ["flows/v3/F20-triage-nudge.yaml"]);
});

test("launch flows, config, staging nightly flows, deleted files and widely shared subflows map to no journey", () => {
  const root = workspace();
  const p = (rel) => `apps/mobile/.maestro/${rel}`;
  // Five journeys/launch flows call the sign-in subflow; only the three journeys count, so
  // it is mapped while under the cap...
  assert.ok(FANOUT_CAP >= 3);
  const shared = journeysFor([p("common/sign-in-password.yaml")], root);
  assert.deepEqual(shared.journeys, ["flows/v3/F08-log-it-myself.yaml", "flows/v3/F09-diet.yaml", "flows/v3/F20-triage-nudge.yaml"]);
  // ...and left to `launch` once more journeys call it than the cap.
  for (let i = 0; i < FANOUT_CAP; i++) write(path.join(root, `flows/v3/F4${i}-x.yaml`), flow(`F4${i}`, ["device"], "- runFlow: ../../common/sign-in-password.yaml\n"));
  const capped = journeysFor([p("common/sign-in-password.yaml")], root);
  assert.deepEqual(capped.journeys, []);
  assert.match(capped.notes[0], /covered by the launch smoke/);

  const r = journeysFor(
    [p("device/launch/1-trainee-today.yaml"), p("config.yaml"), p("README.md"), p("flows/trainee/today.yaml"), p("flows/v3/F99-gone.yaml"), "apps/mobile/src/x.ts"],
    root,
  );
  assert.deepEqual(r.journeys, []);
  assert.deepEqual(r.notes, [
    "flows/trainee/today.yaml: a staging nightly flow (qa.yml), not run against the local seed",
    "flows/v3/F99-gone.yaml: deleted or renamed, nothing to run",
  ]);
});

test("the real workspace: the Z12-50 nudge subflow maps to F20, and the shared sign-in subflow to launch", () => {
  const changed = ["apps/mobile/.maestro/device/z12-50/nudge-client.yaml", "apps/mobile/.maestro/common/sign-in-password.yaml"];
  const r = journeysFor(changed);
  assert.deepEqual(r.journeys, ["flows/v3/F20-triage-nudge.yaml"]);
  assert.match(r.notes.join("\n"), /common\/sign-in-password\.yaml: called by \d+ journeys; covered by the launch smoke/);
  // Every selected journey resolves through select-flows (what run-gate.sh does).
  const s = prScope({ changed });
  assert.equal(s.flows, "launch,flows/v3/F20-triage-nudge.yaml");
  assert.ok(fs.existsSync(path.join(repo, "apps/mobile/.maestro", s.journeys[0])));
});

// ---------- opt-in from the PR body ----------

test("`Device flows:` opts journeys in; comments, `launch` and `none` are skipped; bad items are reported", () => {
  const root = workspace();
  const body = [
    "## What changed",
    "<!-- Device flows: z12-50 -->",
    "- **Device flows:** `z12-44`, flows/v3/F08*.yaml, launch",
    "device flows: nope-tag, ../etc, flows/v3/F7*.yaml, z12-44",
    "Device flows: none",
  ].join("\n");
  const { optIn, ignored } = optInFrom(body, root);
  assert.deepEqual(optIn, ["z12-44", "flows/v3/F08*.yaml"]);
  assert.deepEqual(ignored.map((i) => i.item), ["nope-tag", "../etc", "flows/v3/F7*.yaml"]);
  assert.match(ignored[0].reason, /matches no flow/);
  assert.match(ignored[1].reason, /not a Maestro tag or a path glob/);
});

test("a mobile PR's flows: launch, then changed journeys, then opt-ins, each once", () => {
  const root = workspace();
  const s = prScope({
    changed: ["apps/mobile/src/Today.tsx", "apps/mobile/.maestro/flows/v3/F08-log-it-myself.yaml"],
    body: "Device flows: z12-44",
    root,
  });
  assert.equal(s.run, true);
  assert.equal(s.flows, "launch,flows/v3/F08-log-it-myself.yaml,z12-44");
  assert.equal(s.triggerCount, 2);
  assert.match(toMarkdown(s), /Journeys from changed flow files/);
});

// ---------- push to main ----------

test("diffRange: a PR diffs its merge commit against the base tip; a push diffs before..after", () => {
  assert.deepEqual(diffRange({ event: "pull_request", before: "aaa", after: "bbb" }), ["HEAD^1", "HEAD"]);
  assert.deepEqual(diffRange({ event: "push", before: "1111111", after: "2222222" }), ["1111111", "2222222"]);
  // A newly created ref has no `before`: fall back to the last commit's own change.
  assert.deepEqual(diffRange({ event: "push", before: "0000000000000000000000000000000000000000", after: "2222222" }), ["HEAD^1", "HEAD"]);
  assert.deepEqual(diffRange({ event: "push", before: "", after: "" }), ["HEAD^1", "HEAD"]);
});

test("a push to main uses the same path rules but runs the launch flows only, never journeys or the body", () => {
  const root = workspace();
  const changed = ["apps/mobile/src/Today.tsx", "apps/mobile/.maestro/flows/v3/F08-log-it-myself.yaml"];
  const s = prScope({ changed, body: "Device flows: z12-44", event: "push", root });
  assert.equal(s.run, true);
  assert.equal(s.event, "push");
  assert.equal(s.flows, "launch");
  assert.deepEqual([s.journeys, s.optIn, s.ignored], [[], [], []]);
  assert.match(toMarkdown(s), /Push to main: launch flows only/);
  // The same changes on a pull request would add the changed journey.
  assert.equal(prScope({ changed, event: "pull_request", root }).flows, "launch,flows/v3/F08-log-it-myself.yaml");
  // Nothing device-relevant landed: the push runs nothing.
  const none = prScope({ changed: ["apps/api/src/x.ts", "docs/qa/README.md", "packages/brand/a.ts"], event: "push", root });
  assert.equal(none.run, false);
  assert.match(toMarkdown(none), /skipped/);
});

test("pr-scope CLI: --event push writes a launch-only scope, --print-range prints the range", () => {
  const dir = tmp();
  write(path.join(dir, "changed.txt"), "packages/ui-mobile/src/Button.tsx\napps/mobile/.maestro/flows/v3/F20-triage-nudge.yaml\n");
  const out = path.join(dir, "scope.json");
  const writes = [];
  const orig = process.stdout.write;
  process.stdout.write = (chunk) => (writes.push(String(chunk)), true);
  try {
    assert.equal(prScopeMain(["--event", "push", "--changed", path.join(dir, "changed.txt"), "--out", out]), 0);
    assert.equal(prScopeMain(["--print-range", "--event", "push", "--before", "abc123", "--after", "def456"]), 0);
  } finally {
    process.stdout.write = orig;
  }
  const s = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(s.run, true);
  assert.equal(s.flows, "launch");
  assert.equal(writes.at(-1), "abc123 def456\n");
  assert.throws(() => prScopeMain(["--event", "schedule", "--changed", path.join(dir, "changed.txt")]), /--event must be/);
});

test("device.yml caches the AVD pristine: restore, create, save — never a post-job save after the gate", () => {
  const yml = fs.readFileSync(path.join(repo, ".github/workflows/device.yml"), "utf8");
  const restore = yml.indexOf("- name: Restore the AVD");
  const create = yml.indexOf("- name: Create the AVD snapshot");
  const save = yml.indexOf("- name: Save the pristine AVD");
  const gate = yml.indexOf("- name: Device gate (Android emulator)");
  assert.ok(restore > 0 && restore < create && create < save && save < gate, "restore → create → save → gate");
  assert.match(yml.slice(restore, create), /uses: actions\/cache\/restore@/);
  assert.match(yml.slice(save, gate), /uses: actions\/cache\/save@[\s\S]*key: avd-device-gate-v2-/);
  assert.doesNotMatch(yml, /uses: actions\/cache@\S+\n\s+id: avd-cache/, "no restore-and-save-at-job-end cache for the AVD");
});

// ---------- outcome table ----------

const JUNIT = (cases) =>
  `<?xml version="1.0"?><testsuites><testsuite name="s" tests="${cases.length}">${cases
    .map(([name, fail]) => (fail ? `<testcase name="${name}" time="5"><failure message="${fail}"/></testcase>` : `<testcase name="${name}" time="5"/>`))
    .join("")}</testsuite></testsuites>`;

function platformDir({ cases, status = "pass", scan = "pass", root = workspace() }) {
  const dir = tmp();
  const files = ["device/launch/1-trainee-today.yaml", "device/launch/2-trainer-attention.yaml", "flows/v3/F08-log-it-myself.yaml"];
  write(path.join(dir, "flows.txt"), `${files.map((f) => path.join(root, f).replace(root, `${root}/apps/mobile/.maestro`)).join("\n")}\n`);
  // flows.txt holds absolute paths under apps/mobile/.maestro; mirror the workspace there.
  for (const f of files) write(path.join(root, "apps/mobile/.maestro", f), fs.readFileSync(path.join(root, f), "utf8"));
  write(path.join(dir, "light/junit.xml"), JUNIT(cases));
  write(path.join(dir, "light/maestro-exit"), cases.some((c) => c[1]) ? "1" : "0");
  write(path.join(dir, "summary.json"), JSON.stringify({ status, reasons: status === "pass" ? [] : ["light: 1 of 3 flows failed"], scan: { status: scan } }));
  return dir;
}

test("flowName reads the config header's name", () => {
  assert.equal(flowName(flow("F08 Log it myself", ["device"])), "F08 Log it myself");
  assert.equal(flowName("appId: x\n---\n- name: not this\n"), null);
});

test("a platform report lists every selected flow with its role, kind and result", () => {
  const dir = platformDir({
    cases: [["Launch smoke, trainee Today loads"], ["Launch smoke, trainer Attention loads"], ["F08 Log it myself", "Assertion is false"]],
    status: "fail",
  });
  const r = platformReport({ dir, platform: "android", appCommit: "abc123" });
  assert.equal(r.status, "fail");
  assert.deepEqual(
    r.rows.map((x) => [x.flow, x.role, x.kind, x.theme, x.result]),
    [
      ["device/launch/1-trainee-today.yaml", "trainee", "launch", "light", "PASS"],
      ["device/launch/2-trainer-attention.yaml", "trainer", "launch", "light", "PASS"],
      ["flows/v3/F08-log-it-myself.yaml", "trainee", "journey", "light", "FAIL"],
    ],
  );
});

test("a job that died before selecting flows reports not-run, and combine shows the four launch outcomes as NOT RUN", () => {
  const dead = platformReport({ dir: tmp(), platform: "ios", appCommit: "abc", jobStatus: "failure" });
  assert.equal(dead.status, "not-run");
  assert.match(dead.reasons[0], /job failure/);
  const c = combine({ platforms: ["android", "ios"], reports: { android: null, ios: dead }, appCommit: "abcdef1234567" });
  assert.equal(c.status, "fail");
  const launch = c.rows.filter((x) => x.kind === "launch").map((x) => `${x.platform}/${x.role}/${x.result}`);
  assert.deepEqual(launch, ["android/trainee/NOT RUN", "android/trainer/NOT RUN", "ios/trainee/NOT RUN", "ios/trainer/NOT RUN"]);
  assert.match(c.markdown, /\| `abcdef1234` \| ios \| trainer \| trainer signs in → loaded Attention \| — \| \*\*NOT RUN\*\* \|/);
  assert.match(c.markdown, /android: no report/);
});

test("combine passes only when both platforms and every row passed and no opt-in was ignored", () => {
  const pass = [["Launch smoke, trainee Today loads"], ["Launch smoke, trainer Attention loads"], ["F08 Log it myself"]];
  const android = platformReport({ dir: platformDir({ cases: pass }), platform: "android", appCommit: "head" });
  const ios = platformReport({ dir: platformDir({ cases: pass }), platform: "ios", appCommit: "head" });
  const ok = combine({ platforms: ["android", "ios"], reports: { android, ios }, appCommit: "head", built: "merge" });
  assert.equal(ok.status, "pass", ok.problems.join("\n"));
  assert.equal(ok.rows.length, 6);
  assert.match(ok.markdown, /Device smoke · PASS/);
  assert.match(ok.markdown, /built as merge commit `merge`/);
  assert.match(ok.markdown, /\| `head` \| android \| `flows\/v3\/F08-log-it-myself\.yaml` \(F08 Log it myself\) \| trainee \| light \| \*\*PASS\*\* \|/);

  const typo = combine({ platforms: ["android", "ios"], reports: { android, ios }, scope: { ignored: [{ item: "z12-99", reason: "tag \"z12-99\" matches no flow" }] } });
  assert.equal(typo.status, "fail");
  assert.match(typo.markdown, /Device flows: "z12-99" ignored/);

  // A dirty device log fails the platform even when every flow passed.
  const dirty = platformReport({ dir: platformDir({ cases: pass, status: "fail", scan: "fail" }), platform: "ios", appCommit: "head" });
  assert.equal(combine({ platforms: ["android", "ios"], reports: { android, ios: dirty } }).status, "fail");

  // A one-platform dispatch does not expect the other platform.
  assert.equal(combine({ platforms: ["android"], reports: { android, ios: null } }).status, "pass");
});

// ---------- review of #623 ----------

test("the app icon and splash in packages/brand/app trigger the smoke (app.json and the bundle use them)", () => {
  for (const f of ["packages/brand/app/icon.png", "packages/brand/app/splash.png", "packages/brand/app/adaptive-foreground.png"]) {
    assert.ok(mobileRule(f), `${f} should trigger the device smoke`);
  }
});

test("a glob that ends in * keeps its *; only paired markdown is unwrapped", () => {
  assert.equal(unwrapMarkdown(" `device/z12-*` "), "device/z12-*");
  assert.equal(unwrapMarkdown("flows/v3/F0*"), "flows/v3/F0*");
  assert.equal(unwrapMarkdown("**z12-44**"), "z12-44");
  assert.equal(unwrapMarkdown("__z12-44__"), "z12-44");
  assert.equal(unwrapMarkdown("device/z12_"), "device/z12_");
  const root = workspace();
  const { optIn, ignored } = optInFrom("**Device flows:** flows/v3/F0*, `flows/v3/F08*`", root);
  assert.deepEqual(ignored, []);
  assert.deepEqual(optIn, ["flows/v3/F0*", "flows/v3/F08*"]);
});

test("device.yml: device-report judges PR and push runs only; a failed scope fails device-harness-tests", () => {
  const yml = fs.readFileSync(new URL("../../../.github/workflows/device.yml", import.meta.url), "utf8");
  const job = (name) => {
    const start = yml.indexOf(`\n  ${name}:\n`);
    const next = yml.slice(start + 1).search(/\n  [a-z][a-z0-9-]*:\n/);
    return yml.slice(start, next < 0 ? undefined : start + 1 + next);
  };
  assert.match(job("device-report"), /github\.event_name != 'workflow_dispatch'/);
  const harness = job("device-harness-tests");
  assert.match(harness, /needs\.device-scope\.result != 'success' \|\| needs\.device-scope\.outputs\.run == 'true'/);
  assert.match(harness, /- name: Check the scope\n\s+if: \$\{\{ needs\.device-scope\.result != 'success' \}\}/);
  assert.match(yml, /could not fetch the push's before commit/);
});
