#!/usr/bin/env node
// The device journeys' harness side (owner's milestone 3), called by run-gate.sh.
//
//   journey.mjs plan    --flows <spec> --selected <flows.txt> --out <plan.json> --tsv <plan.tsv>
//   journey.mjs setup   --journey F10 --dir <theme dir> --platform android --theme light --env-out <file>
//   journey.mjs record  --journey F10 --dir <theme dir> --flow <rel> --exit <n> [--skipped <why>]
//   journey.mjs probe   --journey F10 --dir <theme dir> --phase before|offline-start|offline-end|after --result '<network.sh probe json>'
//   journey.mjs online  --journey F10 --dir <theme dir>          (stamps the moment the device is back online)
//   journey.mjs verify  --journey F10 --dir <theme dir> --platform android --theme light
//
// plan     which journeys the selection makes EXPECTED (the `journeys` tag, a journey's own
//          tag, or any of its flows selected), and for each selected journey flow its journey
//          and whether it is the last selected flow of that journey (TSV for bash).
// setup    a fresh trainee for one run of one journey (fixtures.mjs), saved as
//          <dir>/journey-<id>.fixture.json; the Maestro env as KEY=VALUE lines in --env-out.
// record   one journey flow's exit, or why it was skipped.
// probe    the device's reachability of the local API at one phase of the offline step.
// verify   reads the server's state through the API as the trainer and as the client
//          (verify.mjs), and writes <dir>/journey-<id>.json: the journey's verdict for this
//          platform and theme, read by gate-summary.mjs. Exit 1 when it failed.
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
import { verifyCheckin, verifyFlows, verifyIntake, verifyOfflineLogging } from "./verify.mjs";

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
  result: path.join(dir, `journey-${id}.json`),
});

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
export function journeyChecks({ journey, fixture, ran, offline, server }) {
  const checks = verifyFlows({ journeyFlows: journey.flows, ran });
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
    try {
      const { fixture, env } = await setupJourney(apiFromEnv(), journey.id, {
        platform: args.platform,
        theme: args.theme,
        trainerPassword: demoPassword(),
        key: process.env.JOURNEY_KEY,
      });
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
    const checks = [...(previous?.checks?.filter((c) => !c.ok) ?? []), ...journeyChecks({ journey, fixture, ran, offline, server })];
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
    };
    writeJson(f.result, result);
    console.log(`journey ${journey.id} (${args.platform}, ${args.theme}): ${result.status.toUpperCase()}`);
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
