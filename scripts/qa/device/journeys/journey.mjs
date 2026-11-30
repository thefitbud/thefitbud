#!/usr/bin/env node
// The device journeys' harness side (owner's milestone 3), called by run-gate.sh.
//
//   journey.mjs plan    --flows <spec> --selected <flows.txt> --out <plan.json> --tsv <plan.tsv>
//   journey.mjs setup   --journey F10 --dir <theme dir> --platform android --theme light --env-out <file>
//   journey.mjs record  --journey F10 --dir <theme dir> --flow <rel> --exit <n> [--skipped <why>]
//   journey.mjs probe   --journey F10 --dir <theme dir> --phase before|offline-start|offline-end|after --result '<network.sh probe json>'
//   journey.mjs online  --journey F10 --dir <theme dir>          (stamps the moment the device is back online)
//   journey.mjs checkpoint --journey F01 --dir <theme dir> --flow <rel>  (after a passed flow)
//   journey.mjs verify  --journey F10 --dir <theme dir> --platform android --theme light
//
// plan     which journeys the selection makes EXPECTED (the `journeys` tag, a journey's own
//          tag, or any of its flows selected), and for each selected journey flow its journey
//          and whether it is the last selected flow of that journey (TSV for bash).
// setup    a fresh trainee for one run of one journey (fixtures.mjs), saved as
//          <dir>/journey-<id>.fixture.json; the Maestro env as KEY=VALUE lines in --env-out.
// record   one journey flow's exit, or why it was skipped.
// probe    the device's reachability of the local API at one phase of the offline step.
// checkpoint  for a flow the manifest gives a checkpoint (F01's first flow): reads the
//          server between that flow and the next (verify.mjs verifyIntakeDraft) and records
//          the checks; exit 1 when one failed (the journey then stops). No-op otherwise.
// verify   reads the server's state through the API as the trainer and as the client
//          (verify.mjs), and writes <dir>/journey-<id>.json: the journey's verdict for this
//          platform and theme, read by gate-summary.mjs. Exit 1 when it failed. It also
//          lists any product retry a flow took (its screenshot) and the local API's 5xx or
//          dropped-connection lines during the journey (DEVICE_API_LOG): a pass with either
//          is shown as recovered, never as a plain pass.
//
// Environment: DEVICE_API_URL (the local API as the runner reaches it, default
// http://127.0.0.1:8787) and JOURNEY_KEY (made by run-gate.sh per job; the fresh clients'
// passwords are derived from it and never written down).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi, demoPassword } from "./api.mjs";
import { TRAINER_EMAIL, clientPassword, setupJourney } from "./fixtures.mjs";
import { JOURNEYS, JOURNEY_TAG, journeyById } from "./manifest.mjs";
import { verifyCheckin, verifyFlows, verifyIntake, verifyIntakeDraft, verifyOfflineLogging } from "./verify.mjs";

export const relOf = (file) => file.replace(/^.*apps\/mobile\/\.maestro\//, "");

/** The journeys a run is expected to execute, and the journey of each selected flow. */
export function planJourneys({ flowsSpec, selected }) {
  const items = String(flowsSpec ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const rels = selected.map(relOf);
  const expected = JOURNEYS.filter(
    (j) => items.includes(JOURNEY_TAG) || items.includes(j.tag) || j.flows.some((f) => rels.includes(f)),
  );
  const rows = [];
  for (const j of expected) {
    const inRun = j.flows.filter((f) => rels.includes(f));
    for (const f of inRun) rows.push({ flow: f, journey: j.id, last: f === inRun[inRun.length - 1] });
  }
  return {
    expected: expected.map((j) => ({ id: j.id, title: j.title, flows: j.flows })),
    flows: rows,
  };
}

const files = (dir, id) => ({
  fixture: path.join(dir, `journey-${id}.fixture.json`),
  flows: path.join(dir, `journey-${id}.flows.json`),
  offline: path.join(dir, `journey-${id}.offline.json`),
  checkpoints: path.join(dir, `journey-${id}.checkpoints.json`),
  result: path.join(dir, `journey-${id}.json`),
});

/**
 * The one-time product retries the journey flows may take, by the screenshot each takes
 * just before it (the flows' comments say why each exists).
 */
export const PRODUCT_RETRIES = {
  F01: [{ shot: "journey-F01-submit-retry", which: 'intake "Submit intake" again after "Something went wrong on our side"' }],
  F11: [{ shot: "journey-F11-checkin-card-error", which: "Today check-in card's Try again after its load error" }],
};

function walkPngs(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) out.push(...walkPngs(p));
    else if (/\.png$/i.test(name)) out.push(name);
  }
  return out;
}

/** The product retries taken in this journey run, from the screenshots under its theme dir. */
export function productRetriesTaken(journeyId, pngNames) {
  return (PRODUCT_RETRIES[journeyId] ?? [])
    .filter((r) => pngNames.some((n) => n.startsWith(r.shot)))
    .map((r) => ({ which: r.which, evidence: `screenshot ${r.shot}` }));
}

/** The local API's failures (5xx answers, dropped connections) in a slice of api.log. */
export function apiFailureLines(text) {
  return String(text ?? "")
    .split("\n")
    .filter((l) => /\b(GET|POST|PUT|PATCH|DELETE) \S+ 5\d\d\b|Network connection lost|Error inside ProxyWorker/.test(l))
    .map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").trim().slice(0, 300));
}

function apiLogSize() {
  const file = process.env.DEVICE_API_LOG;
  try {
    return file ? fs.statSync(file).size : null;
  } catch {
    return null;
  }
}

function apiLogSince(offset) {
  const file = process.env.DEVICE_API_LOG;
  if (!file || offset == null) return "";
  try {
    const buf = fs.readFileSync(file);
    return buf.subarray(Math.min(offset, buf.length)).toString("utf8");
  } catch {
    return "";
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function apiFromEnv() {
  return createApi({ baseUrl: process.env.DEVICE_API_URL || "http://127.0.0.1:8787" });
}

async function allClients(api, token) {
  const out = [];
  let cursor = null;
  for (let page = 0; page < 20; page++) {
    const q = `?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const data = await api.call("GET", `/relationships${q}`, { token, role: "trainer" });
    out.push(...(data?.items ?? []));
    cursor = data?.nextCursor;
    if (!cursor) break;
  }
  return out;
}

/** The API reads each journey's verifier needs, as the trainer and as the client. */
export async function readServerState(api, fixture, { trainerPassword, key }) {
  const trainer = { token: await api.login(TRAINER_EMAIL, trainerPassword), role: "trainer" };
  const client = { token: await api.login(fixture.email, clientPassword(fixture.email, key)), role: "trainee" };
  const rid = fixture.relationshipId;
  if (fixture.journey === "F10") {
    const asTrainer = await api.call("GET", `/progress/relationships/${rid}/measurements`, trainer);
    const asTrainee = await api.call("GET", `/progress/relationships/${rid}/measurements`, client);
    return { asTrainer: asTrainer?.items ?? [], asTrainee: asTrainee?.items ?? [] };
  }
  if (fixture.journey === "F01") {
    const response = await api.call("GET", `/onboarding/relationships/${rid}`, trainer);
    const relationships = await allClients(api, trainer.token);
    const ownResponse = await api.call("GET", `/onboarding/relationships/${rid}`, client);
    return { response, relationships, ownResponse };
  }
  if (fixture.journey === "F11") {
    const checkin = await api.call("GET", `/checkins/${fixture.checkinId}`, trainer);
    const list = await api.call("GET", `/checkins/relationships/${rid}`, trainer);
    const own = await api.call("GET", `/checkins/${fixture.checkinId}`, client);
    return { checkin: checkin?.checkin ?? checkin, list: list?.items ?? [], own: own?.checkin ?? own };
  }
  throw new Error(`unknown journey ${fixture.journey}`);
}

/** All of a journey's checks for one platform and theme: flows, then server state. */
export function journeyChecks({ journey, fixture, ran, offline, server, checkpoints = [] }) {
  const checks = verifyFlows({ journeyFlows: journey.flows, ran });
  // A checkpoint whose flow passed must have been recorded (the harness reads the server
  // between the flows); its checks count like any other.
  for (const [flow, name] of Object.entries(journey.checkpoints ?? {})) {
    const passed = (ran ?? []).some((r) => r.flow === flow && r.exit === 0);
    const rec = checkpoints.find((c) => c.flow === flow);
    if (rec) checks.push(...rec.checks);
    else if (passed) checks.push({ name: `checkpoint ${name} after ${flow.replace(/^.*\//, "")} recorded`, ok: false, detail: "no checkpoint read" });
  }
  if (!fixture) return [...checks, { name: "fixture created", ok: false, detail: "no fixture" }];
  if (server?.error) return [...checks, { name: "server state read through the API", ok: false, detail: server.error }];
  if (journey.id === "F10") checks.push(...verifyOfflineLogging({ fixture, ...server, offline }));
  else if (journey.id === "F01") checks.push(...verifyIntake({ fixture, ...server }));
  else if (journey.id === "F11") checks.push(...verifyCheckin({ fixture, ...server }));
  return checks;
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const args = { command };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith("--")) throw new Error(`unexpected argument ${a}`);
    args[a.slice(2)] = rest[++i];
  }
  return args;
}

function need(args, ...names) {
  for (const n of names) if (args[n] === undefined) throw new Error(`--${n} is required for ${args.command}`);
}

export async function main(argv) {
  const args = parseArgs(argv);
  if (args.command === "plan") {
    need(args, "flows", "selected", "out", "tsv");
    const selected = fs.readFileSync(args.selected, "utf8").split("\n").filter(Boolean);
    const plan = planJourneys({ flowsSpec: args.flows, selected });
    writeJson(args.out, plan);
    fs.writeFileSync(args.tsv, plan.flows.map((r) => `${r.flow}\t${r.journey}\t${r.last ? 1 : 0}\n`).join(""));
    process.stdout.write(`${plan.expected.map((j) => j.id).join(" ")}\n`);
    return 0;
  }

  need(args, "journey", "dir");
  const journey = journeyById(args.journey);
  if (!journey) throw new Error(`unknown journey ${args.journey}`);
  const f = files(args.dir, journey.id);

  if (args.command === "setup") {
    need(args, "platform", "theme", "env-out");
    for (const file of Object.values(f)) fs.rmSync(file, { force: true });
    const apiLogFrom = apiLogSize();
    try {
      const { fixture, env } = await setupJourney(apiFromEnv(), journey.id, {
        platform: args.platform,
        theme: args.theme,
        trainerPassword: demoPassword(),
        key: process.env.JOURNEY_KEY,
      });
      // Where this journey's part of the local API log starts (verify reads from here).
      fixture.apiLogFrom = apiLogFrom;
      writeJson(f.fixture, fixture);
      fs.writeFileSync(args["env-out"], Object.entries(env).map(([k, v]) => `${k}=${String(v).replace(/\n/g, " ")}\n`).join(""));
      console.log(`journey ${journey.id}: fixture ${fixture.displayName} (${fixture.email}), relationship ${fixture.relationshipId}`);
      return 0;
    } catch (err) {
      writeJson(f.result, {
        id: journey.id,
        title: journey.title,
        platform: args.platform,
        theme: args.theme,
        status: "fail",
        checks: [{ name: "fixture created through the API", ok: false, detail: err.message }],
      });
      console.error(`journey ${journey.id}: fixture setup failed: ${err.message}`);
      return 1;
    }
  }

  if (args.command === "record") {
    need(args, "flow", "exit");
    const ran = readJson(f.flows, []);
    ran.push({ flow: args.flow, exit: Number(args.exit), ...(args.skipped ? { skipped: args.skipped } : {}) });
    writeJson(f.flows, ran);
    return 0;
  }

  if (args.command === "probe" || args.command === "online") {
    const offline = readJson(f.offline, { probes: {} });
    if (args.command === "online") offline.onlineAt = new Date().toISOString();
    else {
      need(args, "phase", "result");
      let result;
      try {
        result = JSON.parse(args.result);
      } catch {
        result = { reachable: null, method: "probe output unreadable", detail: String(args.result).slice(0, 200) };
      }
      offline.probes[args.phase] = { ...result, at: new Date().toISOString() };
    }
    writeJson(f.offline, offline);
    return 0;
  }

  if (args.command === "checkpoint") {
    need(args, "flow");
    const name = journey.checkpoints?.[args.flow];
    if (!name) return 0;
    const fixture = readJson(f.fixture, null);
    let checks;
    try {
      if (!fixture) throw new Error("no fixture");
      const api = apiFromEnv();
      const trainer = { token: await api.login(TRAINER_EMAIL, demoPassword()), role: "trainer" };
      if (name === "intake-draft") {
        const response = await api.call("GET", `/onboarding/relationships/${fixture.relationshipId}`, trainer);
        checks = verifyIntakeDraft({ fixture, response });
      } else throw new Error(`unknown checkpoint ${name}`);
    } catch (err) {
      checks = [{ name: `checkpoint ${name}: server read through the API`, ok: false, detail: err.message }];
    }
    const all = readJson(f.checkpoints, []);
    all.push({ flow: args.flow, name, checks });
    writeJson(f.checkpoints, all);
    console.log(`journey ${journey.id} checkpoint ${name}: ${checks.every((c) => c.ok) ? "ok" : "FAIL"}`);
    for (const c of checks) console.log(`  ${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    return checks.every((c) => c.ok) ? 0 : 1;
  }

  if (args.command === "verify") {
    need(args, "platform", "theme");
    const fixture = readJson(f.fixture, null);
    const ran = readJson(f.flows, []);
    const offline = readJson(f.offline, null);
    let server = null;
    if (fixture) {
      try {
        server = await readServerState(apiFromEnv(), fixture, {
          trainerPassword: demoPassword(),
          key: process.env.JOURNEY_KEY,
        });
      } catch (err) {
        server = { error: err.message };
      }
    }
    const previous = readJson(f.result, null);
    const checkpoints = readJson(f.checkpoints, []);
    const checks = [...(previous?.checks?.filter((c) => !c.ok) ?? []), ...journeyChecks({ journey, fixture, ran, offline, server, checkpoints })];
    const recovered = productRetriesTaken(journey.id, walkPngs(args.dir));
    const apiFailures = apiFailureLines(apiLogSince(fixture?.apiLogFrom));
    const result = {
      id: journey.id,
      title: journey.title,
      platform: args.platform,
      theme: args.theme,
      status: checks.every((c) => c.ok) ? "pass" : "fail",
      fixture: fixture
        ? { client: fixture.displayName, email: fixture.email, relationshipId: fixture.relationshipId, code: fixture.code, expected: fixture.expected }
        : null,
      flows: ran,
      offline: offline ?? undefined,
      checks,
      // A pass that needed the product's own retry, or saw the local API fail, is shown as
      // recovered (gate-summary.mjs), never as a plain pass.
      recovered,
      apiFailures,
    };
    writeJson(f.result, result);
    console.log(`journey ${journey.id} (${args.platform}, ${args.theme}): ${result.status.toUpperCase()}${recovered.length ? ` (recovered by product retry: ${recovered.map((r) => r.which).join("; ")})` : ""}`);
    for (const l of apiFailures) console.log(`  local API failure during the journey: ${l}`);
    for (const c of checks) console.log(`  ${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    return result.status === "pass" ? 0 : 1;
  }

  throw new Error(`unknown command ${args.command}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(`journey: ${err.message}`);
      process.exitCode = 2;
    },
  );
}
