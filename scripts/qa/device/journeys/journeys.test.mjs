// Unit tests for the device journeys (owner's milestone 3): the verifiers fail on a
// missing, duplicated or misfiled record; the plan makes every selected journey EXPECTED;
// the gate summary fails a journey that was expected but not executed; the flows and the
// run-gate hooks are wired the way journey.mjs and gate-summary.mjs read them.
// Run with: node --test "scripts/qa/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildGateSummary, toMarkdown } from "../gate-summary.mjs";
import { flowTags, selectFlows } from "../select-flows.mjs";
import { civilLabel, clientPassword, oneDecimal, runCode } from "./fixtures.mjs";
import { journeyChecks, planJourneys } from "./journey.mjs";
import { JOURNEYS, JOURNEY_TAG } from "./manifest.mjs";
import { verifyCheckin, verifyFlows, verifyIntake, verifyIntakeDraft, verifyOfflineLogging } from "./verify.mjs";
import { apiFailureLines, productRetriesTaken } from "./journey.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../../..");
const maestro = path.join(repo, "apps/mobile/.maestro");

const failed = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);
const allOk = (checks) => assert.deepEqual(failed(checks), []);

// ---------- F10: offline logging ----------

const REL = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const OTHER_REL = "33333333-3333-4333-8333-333333333333";
const OTHER_ME = "44444444-4444-4444-8444-444444444444";
const ONLINE_AT = "2026-11-29T10:00:00.000Z";

const f10Fixture = {
  journey: "F10",
  platform: "android",
  displayName: "Asha Kqmprt",
  relationshipId: REL,
  traineeUserId: ME,
  expected: { weightKg: 73.4, waistCm: 86.2 },
};

function measurement(id, type, value, over = {}) {
  return {
    id,
    coachingRelationshipId: REL,
    traineeUserId: ME,
    type,
    value,
    unit: type === "body_weight_kg" ? "kg" : "cm",
    source: "trainee_entry",
    observedAt: "2026-11-29T09:58:00.000Z",
    createdAt: "2026-11-29T10:00:20.000Z",
    ...over,
  };
}

const goodOffline = {
  onlineAt: ONLINE_AT,
  probes: {
    before: { reachable: true, method: "adb shell nc", detail: "HTTP/1.1 200 OK" },
    "offline-start": { reachable: false, method: "adb shell nc", detail: "no answer", airplaneMode: "1" },
    "offline-end": { reachable: false, method: "adb shell nc", detail: "no answer", airplaneMode: "1" },
    after: { reachable: true, method: "adb shell nc", detail: "HTTP/1.1 200 OK" },
  },
};

const weight = measurement("m-w", "body_weight_kg", 73.4);
const waist = measurement("m-c", "waist_cm", 86.2);

test("F10 verifier: the exact weight and waist, once each, on this client, after reconnect, pass", () => {
  allOk(verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [weight, waist], asTrainee: [weight, waist], offline: goodOffline }));
});

test("F10 verifier: a missing weight fails", () => {
  const checks = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [waist], asTrainee: [waist], offline: goodOffline });
  assert.deepEqual(failed(checks), [
    "weight 73.4 kg saved exactly once on Asha Kqmprt",
    "the client's own read shows the same weight once",
  ]);
  assert.equal(checks.find((c) => c.name.startsWith("weight 73.4")).detail, "not on the server");
});

test("F10 verifier: a duplicated weight (sent twice on reconnect) fails", () => {
  const dup = measurement("m-w2", "body_weight_kg", 73.4);
  const checks = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [weight, dup, waist], asTrainee: [weight, dup, waist], offline: goodOffline });
  assert.ok(failed(checks).includes("weight 73.4 kg saved exactly once on Asha Kqmprt"));
  assert.equal(checks.find((c) => c.name.startsWith("weight 73.4")).detail, "saved 2 times");
});

test("F10 verifier: the value saved on the wrong trainee fails", () => {
  const misfiled = measurement("m-w", "body_weight_kg", 73.4, { coachingRelationshipId: OTHER_REL, traineeUserId: OTHER_ME });
  const checks = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [misfiled, waist], asTrainee: [waist], offline: goodOffline });
  assert.ok(failed(checks).includes("weight 73.4 kg saved exactly once on Asha Kqmprt"));
  assert.match(checks.find((c) => c.name.startsWith("weight 73.4")).detail, /another trainee/);
});

test("F10 verifier: a near value (rounded, or the stepper's old value) is not the exact value", () => {
  const off = measurement("m-w", "body_weight_kg", 73.5);
  const checks = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [off, waist], asTrainee: [off, waist], offline: goodOffline });
  assert.ok(failed(checks).includes("weight 73.4 kg saved exactly once on Asha Kqmprt"));
  assert.ok(failed(checks).includes("nothing else was saved on this fresh relationship"));
});

test("F10 verifier: no proof the device was offline, or a log that reached the server before reconnect, fails", () => {
  const noProbe = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [weight, waist], asTrainee: [weight, waist], offline: null });
  assert.ok(failed(noProbe).includes("API unreachable from the device offline start"));
  assert.ok(failed(noProbe).includes("weight reached the server only after the device was back online"));

  const stillOnline = structuredClone(goodOffline);
  stillOnline.probes["offline-start"] = { reachable: true, method: "adb shell nc", detail: "HTTP/1.1 200 OK", airplaneMode: "0" };
  const online = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [weight, waist], asTrainee: [weight, waist], offline: stillOnline });
  assert.deepEqual(failed(online), ["API unreachable from the device offline start", "Android airplane mode was on while offline"]);

  const early = measurement("m-w", "body_weight_kg", 73.4, { createdAt: "2026-11-29T09:59:00.000Z" });
  const sentEarly = verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [early, waist], asTrainee: [early, waist], offline: goodOffline });
  assert.deepEqual(failed(sentEarly), ["weight reached the server only after the device was back online"]);

  // A broken probe (the tool is missing on the image) cannot pass as "unreachable":
  // the before probe must have reached the API.
  const broken = structuredClone(goodOffline);
  broken.probes.before = { reachable: false, method: "adb shell nc", detail: "nc: not found" };
  assert.ok(failed(verifyOfflineLogging({ fixture: f10Fixture, asTrainer: [weight, waist], asTrainee: [weight, waist], offline: broken })).includes("API reachable from the device before"));
});

test("F10 verifier: iOS has no airplane-mode check (the API is stopped instead)", () => {
  const ios = { ...f10Fixture, platform: "ios" };
  const offline = structuredClone(goodOffline);
  for (const p of Object.values(offline.probes)) delete p.airplaneMode;
  const checks = verifyOfflineLogging({ fixture: ios, asTrainer: [weight, waist], asTrainee: [weight, waist], offline });
  allOk(checks);
  assert.ok(!checks.some((c) => /airplane/.test(c.name)));
});

// ---------- F01: intake ----------

const f01Fixture = {
  journey: "F01",
  relationshipId: REL,
  traineeUserId: ME,
  expected: { whatChanged: "Back after a break K7Q2MX", weightKg: 72.6, newInjuries: "Left knee twinge K7Q2MX", daysPerWeek: 4, goalNow: "strength" },
};
const intake = {
  coachingRelationshipId: REL,
  traineeUserId: ME,
  status: "submitted",
  submittedAt: "2026-11-29T10:02:00.000Z",
  version: 5,
  answers: { what_changed: "Back after a break K7Q2MX", weight_kg: 72.6, new_injuries: "Left knee twinge K7Q2MX", days_per_week: 4, goal_now: "strength" },
};
const clients = [{ id: REL, onboardingStatus: "onboarding_submitted" }];

test("F01 verifier: submitted with every answer as typed, seen by the trainer as waiting, passes", () => {
  allOk(verifyIntake({ fixture: f01Fixture, response: intake, relationships: clients, ownResponse: intake }));
});

test("F01 verifier: a draft that was never submitted, a lost answer or one save only fails", () => {
  const draft = { ...intake, status: "draft", submittedAt: null };
  assert.ok(failed(verifyIntake({ fixture: f01Fixture, response: draft, relationships: [{ id: REL, onboardingStatus: "onboarding_pending" }], ownResponse: draft })).includes("the trainer sees the intake as submitted"));
  const lost = { ...intake, answers: { ...intake.answers, days_per_week: undefined } };
  assert.deepEqual(failed(verifyIntake({ fixture: f01Fixture, response: lost, relationships: clients, ownResponse: lost })), ["training days is exactly what was typed"]);
  assert.ok(failed(verifyIntake({ fixture: f01Fixture, response: intake, relationships: [], ownResponse: intake })).includes("the trainer's client list shows the client waiting for review"));
});

// ---------- F11: weekly check-in ----------

const f11Fixture = {
  journey: "F11",
  code: "K7Q2MX",
  relationshipId: REL,
  checkinId: "55555555-5555-4555-8555-555555555555",
  expected: { wellbeing: "Steady week, walked daily K7Q2MX", reply: "Great work, keep the walks going K7Q2MX" },
};
const reviewed = {
  id: f11Fixture.checkinId,
  coachingRelationshipId: REL,
  status: "reviewed",
  answers: { wellbeing: "Steady week, walked daily K7Q2MX" },
  review: { outcome: "acknowledged", notes: "Great work, keep the walks going K7Q2MX" },
};

test("F11 verifier: this run's check-in, reviewed, with the marker and the reply, passes", () => {
  allOk(verifyCheckin({ fixture: f11Fixture, checkin: reviewed, list: [reviewed], own: reviewed }));
});

test("F11 verifier: not reviewed, no marker, a duplicate or another run's check-in fails", () => {
  const submitted = { ...reviewed, status: "submitted", review: null };
  assert.deepEqual(failed(verifyCheckin({ fixture: f11Fixture, checkin: submitted, list: [submitted], own: submitted })), [
    "its status is reviewed",
    "the coach's review holds the reply",
    "the client's own read shows it reviewed, with the reply",
  ]);
  const old = { ...reviewed, answers: { wellbeing: "Steady week, walked daily AAAAAA" } };
  assert.ok(failed(verifyCheckin({ fixture: f11Fixture, checkin: old, list: [old], own: old })).includes("the client's answer carries this run's marker"));
  const twice = { ...reviewed, id: "66666666-6666-4666-8666-666666666666" };
  assert.deepEqual(failed(verifyCheckin({ fixture: f11Fixture, checkin: reviewed, list: [reviewed, twice], own: reviewed })), ["exactly one check-in on the relationship carries the marker"]);
});

// ---------- flows part of a journey ----------

test("a journey whose flow was skipped, dropped or failed fails, whatever the server holds", () => {
  const flows = JOURNEYS.find((j) => j.id === "F10").flows;
  const ran = [
    { flow: flows[0], exit: 0 },
    { flow: flows[1], exit: 1 },
    { flow: flows[2], exit: 1, skipped: "an earlier step of journey F10 failed" },
  ];
  assert.deepEqual(failed(verifyFlows({ journeyFlows: flows, ran })), ["flow F10-2-offline.yaml", "flow F10-3-reconnect.yaml"]);
  const dropped = verifyFlows({ journeyFlows: flows, ran: ran.slice(0, 1) });
  assert.match(dropped[1].detail, /^did not run/);
  const checks = journeyChecks({ journey: JOURNEYS.find((j) => j.id === "F10"), fixture: null, ran: [] });
  assert.ok(failed(checks).includes("fixture created"));
});

// ---------- plan: which journeys are EXPECTED ----------

const abs = (rel) => path.join(maestro, rel);

test("the journeys tag expects every journey; a journey tag or one of its flows expects that journey", () => {
  const all = selectFlows({ flows: `launch,${JOURNEY_TAG}` });
  const plan = planJourneys({ flowsSpec: `launch,${JOURNEY_TAG}`, selected: all });
  assert.deepEqual(plan.expected.map((j) => j.id), ["F01", "F10", "F11"]);
  assert.deepEqual(plan.flows.filter((r) => r.last).map((r) => r.flow), JOURNEYS.map((j) => j.flows.at(-1)));

  const one = planJourneys({ flowsSpec: "journey-f10", selected: selectFlows({ flows: "journey-f10" }) });
  assert.deepEqual(one.expected.map((j) => j.id), ["F10"]);

  const glob = planJourneys({ flowsSpec: "launch,device/journeys/F11-2*.yaml", selected: [abs("device/journeys/F11-2-trainer-reviews.yaml")] });
  assert.deepEqual(glob.expected.map((j) => j.id), ["F11"]);

  const none = planJourneys({ flowsSpec: "launch", selected: selectFlows({ flows: "launch" }) });
  assert.deepEqual(none.expected, []);
});

test("a journey whose flows a roles filter dropped is still expected (and its last selected flow verifies)", () => {
  const selected = selectFlows({ flows: JOURNEY_TAG, roles: "trainee" });
  assert.ok(!selected.some((f) => f.endsWith("F11-2-trainer-reviews.yaml")));
  const plan = planJourneys({ flowsSpec: JOURNEY_TAG, selected });
  assert.deepEqual(plan.expected.map((j) => j.id), ["F01", "F10", "F11"]);
  assert.deepEqual(plan.flows.filter((r) => r.journey === "F11").map((r) => [r.flow, r.last]), [
    ["device/journeys/F11-1-trainee-sends.yaml", false],
    ["device/journeys/F11-3-trainee-sees-review.yaml", true],
  ]);
});

// ---------- gate summary: expected vs executed ----------

const JUNIT_PASS = '<testsuites><testsuite name="s" tests="1" failures="0"><testcase id="a" name="A" time="1"/></testsuite></testsuites>';

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function journeyGateDir({ themes = ["light", "dark"], results = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "journeys-gate-"));
  write(path.join(dir, "flows.txt"), "/r/apps/mobile/.maestro/device/launch/1-trainee-today.yaml\n");
  write(path.join(dir, "scan.json"), JSON.stringify({ status: "pass", counts: {}, findings: [], allowed: [] }));
  const plan = planJourneys({ flowsSpec: JOURNEY_TAG, selected: selectFlows({ flows: JOURNEY_TAG }) });
  write(path.join(dir, "journeys-plan.json"), JSON.stringify(plan));
  for (const t of themes) {
    write(path.join(dir, t, "junit.xml"), JUNIT_PASS);
    write(path.join(dir, t, "maestro-exit"), "0\n");
    for (const [id, status] of Object.entries(results[t] ?? {})) {
      const checks = status === "pass" ? [{ name: "c", ok: true, detail: "" }] : [{ name: "weight 73.4 kg saved exactly once on Asha Kqmprt", ok: false, detail: "saved 2 times" }];
      write(path.join(dir, t, `journey-${id}.json`), JSON.stringify({ id, status, fixture: { client: "Asha Kqmprt" }, checks }));
    }
  }
  return dir;
}

const allPass = { F01: "pass", F10: "pass", F11: "pass" };

test("gate summary: every expected journey executed and passed in every theme passes, and lists expected vs executed", () => {
  const s = buildGateSummary({ dir: journeyGateDir({ results: { light: allPass, dark: allPass } }), platform: "android" });
  assert.equal(s.status, "pass");
  assert.deepEqual(s.journeys.themes.map((t) => [t.theme, t.expected, t.executed]), [
    ["light", ["F01", "F10", "F11"], ["F01", "F10", "F11"]],
    ["dark", ["F01", "F10", "F11"], ["F01", "F10", "F11"]],
  ]);
  const md = toMarkdown(s);
  assert.match(md, /\*\*Journeys\*\* · expected 3: F01, F10, F11/);
  assert.match(md, /- light: expected F01, F10, F11 · executed F01, F10, F11/);
});

test("gate summary: a journey expected but not executed FAILS the platform, and says which", () => {
  const s = buildGateSummary({ dir: journeyGateDir({ results: { light: allPass, dark: { F01: "pass", F10: "pass" } } }), platform: "ios" });
  assert.equal(s.status, "fail");
  assert.deepEqual(s.reasons, ["dark: journey F11 expected but not executed"]);
  const md = toMarkdown(s);
  assert.match(md, /Device gate · ios · FAIL/);
  assert.match(md, /- dark: expected F01, F10, F11 · executed F01, F10\n/);
  assert.match(md, /\| F11 weekly check-in[^\n]*\| PASS \| \*\*NOT EXECUTED\*\* \|/);
});

test("gate summary: no journey executed at all fails for each one; a failed journey fails with its first failing check", () => {
  const none = buildGateSummary({ dir: journeyGateDir({ themes: ["light"] }), platform: "android" });
  assert.deepEqual(none.reasons, [
    "light: journey F01 expected but not executed",
    "light: journey F10 expected but not executed",
    "light: journey F11 expected but not executed",
  ]);
  const bad = buildGateSummary({ dir: journeyGateDir({ themes: ["light"], results: { light: { ...allPass, F10: "fail" } } }), platform: "android" });
  assert.deepEqual(bad.reasons, ["light: journey F10 failed: weight 73.4 kg saved exactly once on Asha Kqmprt (saved 2 times)"]);
  assert.match(toMarkdown(bad), /Failed journey checks/);
});

test("gate summary: a run that expects no journey has no journeys section", () => {
  const dir = journeyGateDir({ themes: ["light"] });
  fs.rmSync(path.join(dir, "journeys-plan.json"));
  const s = buildGateSummary({ dir, platform: "android" });
  assert.equal(s.journeys, null);
  assert.equal(s.status, "pass");
  assert.doesNotMatch(toMarkdown(s), /Journeys/);
});

// ---------- flows and harness wiring ----------

test("every journey flow exists, is tagged for its journey, and each journey's flows run together in order", () => {
  for (const j of JOURNEYS) {
    for (const rel of j.flows) {
      const text = fs.readFileSync(abs(rel), "utf8");
      const tags = flowTags(text);
      assert.ok(tags.includes(JOURNEY_TAG) && tags.includes(j.tag) && tags.includes("device"), `${rel}: tags ${tags}`);
    }
    // The selection is path order: a journey's flows must be adjacent there.
    const order = selectFlows({ flows: `launch,${JOURNEY_TAG}` }).map((f) => path.relative(maestro, f));
    const at = j.flows.map((f) => order.indexOf(f));
    assert.deepEqual(at, at.map((_, i) => at[0] + i), `${j.id} flows adjacent and ordered`);
  }
  assert.deepEqual(
    selectFlows({ flows: JOURNEY_TAG }).map((f) => path.relative(maestro, f)),
    JOURNEYS.flatMap((j) => j.flows),
    "the journeys tag selects exactly the manifest's flows",
  );
  // F10: online, offline (the harness takes the device offline), reconnect; parts 2 and 3
  // continue part 1's app.
  const f10 = JOURNEYS.find((j) => j.id === "F10").flows.map((f) => fs.readFileSync(abs(f), "utf8"));
  assert.deepEqual(f10.map((t) => flowTags(t).includes("device-offline")), [false, true, false]);
  assert.match(f10[0], /clearState: true/);
  for (const t of f10.slice(1)) assert.match(t, /- launchApp:\n {4}stopApp: false\n/);
  assert.match(f10[1], /- stopApp\n- launchApp:\n {4}stopApp: false\n/, "F10 kills and reopens the app while offline");
  assert.match(f10[1], /inputText: \$\{J_WEIGHT\}/);
  assert.match(f10[1], /inputText: \$\{J_WAIST\}/);
  assert.doesNotMatch(f10[1], /tapOn: "Increase"/, "an exact value is typed, never nudged from whatever was there");
});

test("F01 exercises Android back and the in-progress save, and F11's trainer opens this run's check-in by name", () => {
  const f01a = fs.readFileSync(abs("device/journeys/F01-1-intake-progress.yaml"), "utf8");
  const f01b = fs.readFileSync(abs("device/journeys/F01-2-intake-submit.yaml"), "utf8");
  assert.match(f01a, /platform: Android\n {4}commands:\n {6}- pressKey: back/);
  assert.match(f01a, /clearState: true/);
  assert.doesNotMatch(f01a, /- stopApp/, "part 1 ends with the app left mid-way: the checkpoint reads the server then");
  assert.match(f01b, /^- stopApp\n- launchApp:\n {4}stopApp: false\n/m);
  assert.doesNotMatch(f01b, /clearState/);
  assert.match(f01b, /assertVisible: "\$\{J_WHAT_CHANGED\}"/);
  assert.match(f01b, /is building your plan/);
  const f11 = fs.readFileSync(abs("device/journeys/F11-2-trainer-reviews.yaml"), "utf8");
  assert.match(f11, /Review \$\{J_NAME\}'s check-in/);
  assert.match(f11, /\$\{J_WELLBEING\}/);
});

test("run-gate makes a fixture before, verifies after and probes around a journey's offline flow", () => {
  const gate = fs.readFileSync(path.join(here, "..", "run-gate.sh"), "utf8");
  assert.match(gate, /journey\.mjs"?\n?/);
  assert.match(gate, /"\$JOURNEY_JS" plan --flows "\$FLOWS" --selected "\$OUT\/flows\.txt"/);
  assert.match(gate, /"\$JOURNEY_JS" setup --journey "\$jid"/);
  assert.match(gate, /"\$JOURNEY_JS" verify --journey "\$jid"/);
  assert.match(gate, /\$\{JOURNEY_ENV\[@\]\+"\$\{JOURNEY_ENV\[@\]\}"\}/, "run_maestro passes the fixture env (bash 3.2-safe)");
  for (const phase of ["before", "offline-start", "offline-end", "after"]) {
    assert.match(gate, new RegExp(`journey_probe "\\$jid" ${phase}`));
  }
  // onlineAt is stamped before the network comes back.
  assert.ok(gate.indexOf('"$JOURNEY_JS" online') < gate.indexOf('network.sh" "$PLATFORM" online >>'));
  assert.match(gate, /\[ -n "\$JOURNEYS" \] && SEQUENTIAL=1/);
  const net = fs.readFileSync(path.join(here, "..", "network.sh"), "utf8");
  assert.match(net, /offline \| online \| probe\)/);
});

// ---------- fixture helpers ----------

test("fixture values: one decimal that is never .0, a six-character code, the app's date label, a derived password", () => {
  for (let i = 0; i < 200; i++) {
    const v = oneDecimal(55, 95);
    assert.match(String(v), /^\d+\.[1-9]$/);
    assert.ok(v >= 55 && v < 95);
  }
  assert.match(runCode(), /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(civilLabel("2026-11-29"), "Sun 29 Nov");
  assert.equal(civilLabel("2026-11-08"), "Sun 8 Nov");
  assert.equal(clientPassword("a@demo.fitbud.test", "k1"), clientPassword("a@demo.fitbud.test", "k1"));
  assert.notEqual(clientPassword("a@demo.fitbud.test", "k1"), clientPassword("a@demo.fitbud.test", "k2"));
  assert.match(clientPassword("a@demo.fitbud.test", "k1"), /^Jr-[0-9a-f]{20}$/);
  assert.throws(() => clientPassword("a@demo.fitbud.test", ""), /JOURNEY_KEY/);
});

test("a PR that changes one journey flow or a journey subflow runs that whole journey (pr-scope)", async () => {
  const { journeysFor } = await import("../pr-scope.mjs");
  const f10 = JOURNEYS.find((j) => j.id === "F10").flows;
  const one = journeysFor(["apps/mobile/.maestro/device/journeys/F10-2-offline.yaml"]);
  for (const f of f10) assert.ok(one.journeys.includes(f), f);
  assert.ok(!one.journeys.some((f) => f.includes("F01") || f.includes("F11")));
  const sub = journeysFor(["apps/mobile/.maestro/device/journeys/type-answer.yaml"]);
  assert.deepEqual(sub.journeys, JOURNEYS.find((j) => j.id === "F01").flows);
});

test("pr-scope: a change to the journeys' harness scripts runs every journey; a test file does not", async () => {
  const { journeysFor } = await import("../pr-scope.mjs");
  const all = JOURNEYS.flatMap((j) => j.flows).sort();
  assert.deepEqual(journeysFor(["scripts/qa/device/journeys/verify.mjs"]).journeys, all);
  assert.deepEqual(journeysFor(["scripts/qa/device/journeys/journeys.test.mjs"]).journeys, []);
});

test("pr-scope: a `Device flows:` opt-in naming one journey flow opts in its whole journey", async () => {
  const { optInFrom } = await import("../pr-scope.mjs");
  const { optIn, ignored } = optInFrom("Device flows: device/journeys/F11-2-trainer-reviews.yaml");
  assert.deepEqual(ignored, []);
  assert.deepEqual(optIn, ["device/journeys/F11-2-trainer-reviews.yaml", "journey-f11"]);
  assert.deepEqual(optInFrom("Device flows: journey-f10").optIn, ["journey-f10"]);
});

// ---------- F01 checkpoint: the leave-the-step save itself ----------

const draft = {
  status: "draft",
  version: 2,
  answers: { what_changed: "Back after a break K7Q2MX", weight_kg: 72.6, new_injuries: "Left knee twinge K7Q2MX", days_per_week: 4 },
};

test("F01 checkpoint: a draft holding step 2's answer passes; without it (back / ✕ did not save) it fails", () => {
  allOk(verifyIntakeDraft({ fixture: f01Fixture, response: draft }));
  // Only Continue saved (step 1): the leave-the-step save never happened.
  const onlyContinue = { ...draft, version: 1, answers: { ...draft.answers, days_per_week: undefined } };
  assert.deepEqual(failed(verifyIntakeDraft({ fixture: f01Fixture, response: onlyContinue })), [
    "checkpoint: step 2's training days, typed before back / ✕, were saved by leaving the step",
  ]);
  // Already submitted at the checkpoint, or a goal sneaked in: not the mid-way state.
  assert.ok(failed(verifyIntakeDraft({ fixture: f01Fixture, response: { ...draft, status: "submitted" } })).includes("checkpoint: the intake is still a draft after leaving it mid-way"));
  assert.ok(failed(verifyIntakeDraft({ fixture: f01Fixture, response: { ...draft, answers: { ...draft.answers, goal_now: "strength" } } })).includes("checkpoint: the unanswered goal is not there yet"));
});

test("F01: the journey fails when its checkpoint was not read after part 1 passed, and carries its checks when it was", () => {
  const j = JOURNEYS.find((x) => x.id === "F01");
  const ran = j.flows.map((flow) => ({ flow, exit: 0 }));
  const server = { response: intake, relationships: clients, ownResponse: intake };
  const fixture = { ...f01Fixture, journey: "F01" };
  assert.ok(failed(journeyChecks({ journey: j, fixture, ran, server })).some((n) => /^checkpoint intake-draft after F01-1/.test(n)));
  const rec = [{ flow: j.flows[0], name: "intake-draft", checks: verifyIntakeDraft({ fixture, response: draft }) }];
  allOk(journeyChecks({ journey: j, fixture, ran, server, checkpoints: rec }));
  const bad = [{ flow: j.flows[0], name: "intake-draft", checks: verifyIntakeDraft({ fixture, response: { ...draft, answers: { ...draft.answers, days_per_week: undefined } } }) }];
  assert.ok(failed(journeyChecks({ journey: j, fixture, ran, server, checkpoints: bad })).length === 1);
});

// ---------- product retries are never silent ----------

test("a product retry is detected from its screenshot; local API failures from the log slice", () => {
  assert.deepEqual(productRetriesTaken("F01", ["step-01.png", "journey-F01-reopened.png"]), []);
  assert.deepEqual(productRetriesTaken("F01", ["journey-F01-submit-retry.png"]).map((r) => r.evidence), ["screenshot journey-F01-submit-retry"]);
  assert.equal(productRetriesTaken("F11", ["journey-F11-checkin-card-error.png"]).length, 1);
  assert.equal(productRetriesTaken("F10", ["journey-F01-submit-retry.png"]).length, 0);
  assert.deepEqual(
    apiFailureLines("[wrangler:inf] GET /health 200 OK\n\u001b[31m✘ [ERROR] Error inside ProxyWorker: POST http://127.0.0.1:8787/x/submit: Network connection lost.\n[wrangler:inf] POST /checkins/x/ensure-due 503 Service Unavailable"),
    ["✘ [ERROR] Error inside ProxyWorker: POST http://127.0.0.1:8787/x/submit: Network connection lost.", "[wrangler:inf] POST /checkins/x/ensure-due 503 Service Unavailable"],
  );
});

function recoveredGateDir(recoveredBy) {
  const dir = journeyGateDir({ themes: ["light", "dark"], results: { light: allPass, dark: allPass } });
  for (const [theme, id] of recoveredBy) {
    const file = path.join(dir, theme, `journey-${id}.json`);
    const r = JSON.parse(fs.readFileSync(file, "utf8"));
    r.recovered = [{ which: "intake Submit again", evidence: "screenshot" }];
    r.apiFailures = ["Error inside ProxyWorker: Network connection lost"];
    fs.writeFileSync(file, JSON.stringify(r));
  }
  return dir;
}

test("gate summary: a pass that needed a product retry is labelled recovered and warned about, not a plain PASS", () => {
  const s = buildGateSummary({ dir: recoveredGateDir([["light", "F01"]]), platform: "ios" });
  assert.equal(s.status, "pass");
  const r = s.journeys.themes[0].results.find((x) => x.id === "F01");
  assert.equal(r.label, "PASS (recovered by product retry: intake Submit again)");
  const md = toMarkdown(s);
  assert.match(md, /\| F01 intake[^\n]*\| PASS \(recovered by product retry: intake Submit again\) \| PASS \|/);
  assert.match(md, /Journey warnings/);
  assert.match(md, /light: journey F01 passed only after a product retry/);
});

test("gate summary: product retries needed by two journeys in a row FAIL the platform", () => {
  const s = buildGateSummary({ dir: recoveredGateDir([["light", "F11"], ["dark", "F01"]]), platform: "ios" });
  assert.equal(s.status, "fail");
  assert.deepEqual(s.reasons, ["journeys light F11 and dark F01 both needed a product retry in a row"]);
  const apart = buildGateSummary({ dir: recoveredGateDir([["light", "F01"], ["dark", "F01"]]), platform: "ios" });
  assert.equal(apart.status, "pass");
});

test("run-gate reads F01's checkpoint between flows and closes only the launcher's or System UI's ANR", () => {
  const gate = fs.readFileSync(path.join(here, "..", "run-gate.sh"), "utf8");
  assert.match(gate, /"\$JOURNEY_JS" checkpoint --journey "\$jid" --dir "\$dir" --flow "\$rel"/);
  assert.match(gate, /Application Not Responding: \(com\\\.google\\\.android\\\.apps\\\.nexuslauncher\|com\\\.android\\\.systemui\)/);
  assert.doesNotMatch(gate, /grep -F "Application Not Responding"/);
  assert.doesNotMatch(gate, /force-stop com\.thefitbud/);
});

test("pr-scope: the PR's flows list carries every journey when the journeys' harness changes", async () => {
  const { prScope } = await import("../pr-scope.mjs");
  const s = prScope({ changed: ["scripts/qa/device/journeys/fixtures.mjs"] });
  for (const f of JOURNEYS.flatMap((j) => j.flows)) assert.ok(s.flows.split(",").includes(f), f);
});
