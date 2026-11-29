#!/usr/bin/env node
// Per-flow outcome table of a device-gate run: app commit, platform, role, flow, result.
// The PR smoke's record of "which journeys ran on which platform, on which commit, and
// how they ended" (device.yml's device jobs and device-report job).
//
//   node scripts/qa/device/pr-report.mjs platform --dir <$DEVICE_RESULTS/<platform>> --platform ios|android \
//        --app-commit <sha> [--job-status <job.status>] [--out <report.json>]
//   node scripts/qa/device/pr-report.mjs combine --platforms "android ios" [--android <json>] [--ios <json>] \
//        [--scope <scope.json>] [--app-commit <sha>] [--built <sha>]
//
// platform: reads what run-gate.sh wrote (flows.txt, <theme>/junit*.xml with the infra
//   retries folded in by gate-summary.mjs's themeResult, summary.json) and prints one
//   compact JSON line: { platform, appCommit, status, reasons, rows: [{ platform, theme,
//   flow, name, role, kind, result }] }. A job that died before run-gate.sh wrote
//   anything still gets a report (status "not-run", no rows).
// combine: merges the platforms' reports into one markdown table (stdout) and exits 1
//   unless every row passed, every expected platform reported "pass", and the scope's
//   `Device flows:` line had no ignored items. The launch smoke's four outcomes (trainee
//   → Today and trainer → Attention, on each platform) always get a row, NOT RUN when
//   missing, so a broken build can never read as a pass.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseJUnit } from "../summarize.mjs";
import { flowTags } from "./select-flows.mjs";
import { themeResult } from "./gate-summary.mjs";

const ROLES = ["trainee", "trainer", "dual", "auth"];
export const LAUNCH = [
  { role: "trainee", what: "trainee signs in → loaded Today", file: "device/launch/1-trainee-today.yaml" },
  { role: "trainer", what: "trainer signs in → loaded Attention", file: "device/launch/2-trainer-attention.yaml" },
];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** The `name:` of a flow's config header, or null. */
export function flowName(text) {
  const header = text.split(/^---\s*$/m)[0] ?? "";
  const m = /^name:\s*["']?(.+?)["']?\s*$/m.exec(header);
  return m ? m[1] : null;
}

/** Maestro names a JUnit testcase after the flow's `name:`, else its file name without extension. */
function caseKeys(file, text) {
  const keys = [path.basename(file).replace(/\.ya?ml$/, "")];
  const n = flowName(text);
  if (n) keys.unshift(n);
  return keys;
}

export function platformReport({ dir, platform, appCommit = "", jobStatus = "" }) {
  const base = { platform, appCommit, status: "not-run", reasons: [], rows: [] };
  const flowsFile = path.join(dir, "flows.txt");
  if (!fs.existsSync(flowsFile)) {
    base.reasons.push(`the run stopped before any flow was selected${jobStatus ? ` (job ${jobStatus})` : ""}; see the job log`);
    return base;
  }
  const flows = fs.readFileSync(flowsFile, "utf8").split("\n").filter(Boolean).map((abs) => {
    const rel = abs.replace(/^.*apps\/mobile\/\.maestro\//, "");
    const text = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : "";
    const tags = flowTags(text);
    return {
      rel,
      name: flowName(text) ?? path.basename(rel),
      keys: caseKeys(rel, text),
      role: tags.find((t) => ROLES.includes(t)) ?? "—",
      kind: tags.includes("launch") ? "launch" : "journey",
    };
  });
  const themes = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((d) => ["light", "dark"].includes(d) && fs.statSync(path.join(dir, d)).isDirectory())
        .sort((a, b) => (a === "light" ? -1 : b === "light" ? 1 : 0))
    : [];
  const rows = [];
  for (const theme of themes) {
    const tr = themeResult(dir, theme, flows.length);
    const failed = new Set(tr.failures.map((f) => f.flow));
    const seen = new Map();
    const themeDir = path.join(dir, theme);
    for (const f of fs.readdirSync(themeDir).filter((n) => /^junit(-\d+)?\.xml$/.test(n)).sort()) {
      try {
        for (const c of parseJUnit(fs.readFileSync(path.join(themeDir, f), "utf8"), f).cases) seen.set(c.name, c.status);
      } catch {
        // themeResult already reports the malformed file as the theme's error.
      }
    }
    for (const fl of flows) {
      const key = fl.keys.find((k) => seen.has(k));
      let result;
      if (!key) result = "NOT RUN";
      else if (failed.has(key)) result = "FAIL";
      else if (seen.get(key) === "pass" || seen.get(key) === "fail") result = "PASS"; // a failed case absent from failures passed its infra retry
      else result = "SKIPPED";
      rows.push({ platform, theme, flow: fl.rel, name: fl.name, role: fl.role, kind: fl.kind, result });
    }
  }
  const summary = readJson(path.join(dir, "summary.json"));
  base.rows = rows;
  if (summary) {
    base.status = summary.status;
    base.reasons = summary.reasons ?? [];
    base.deviceLog = summary.scan ? summary.scan.status : "missing";
  } else {
    base.status = "fail";
    base.reasons.push("no summary.json (gate-summary.mjs did not run)");
  }
  return base;
}

const short = (sha) => (sha ? String(sha).slice(0, 10) : "—");

export function combine({ platforms, reports, scope = null, appCommit = "", built = "" }) {
  const rows = [];
  const problems = [];
  for (const p of platforms) {
    const r = reports[p];
    if (!r) {
      problems.push(`${p}: no report (the job did not run or did not finish)`);
    } else {
      if (r.status !== "pass") problems.push(`${p}: ${r.status.toUpperCase()}${r.reasons?.length ? ` — ${r.reasons.join("; ")}` : ""}`);
    }
    const prow = r?.rows ?? [];
    // The four launch outcomes always appear, per platform and role, even when missing.
    for (const l of LAUNCH) {
      const hits = prow.filter((x) => x.flow === l.file);
      if (hits.length === 0) rows.push({ platform: p, theme: "—", flow: l.file, name: l.what, role: l.role, kind: "launch", result: "NOT RUN" });
      else for (const h of hits) rows.push({ ...h, name: l.what });
    }
    for (const x of prow) if (!LAUNCH.some((l) => l.file === x.flow)) rows.push(x);
  }
  for (const i of scope?.ignored ?? []) problems.push(`Device flows: "${i.item}" ignored — ${i.reason}`);
  const commit = appCommit || reports[platforms[0]]?.appCommit || "";
  for (const x of rows) if (x.result !== "PASS") problems.push(`${x.platform} · ${x.role} · ${x.flow}: ${x.result}`);
  const status = problems.length ? "fail" : "pass";

  const out = [`## Device smoke · ${status === "pass" ? "PASS" : "FAIL"}`, ""];
  out.push(`App commit \`${short(commit)}\`${built && built !== commit ? ` (built as merge commit \`${short(built)}\` onto the base branch)` : ""}. Local seeded API on the runner, never staging.`, "");
  out.push("### Launch smoke (sign-in and first screen, per platform and role)", "");
  out.push("| app commit | platform | role | outcome | theme | result |", "|---|---|---|---|---|---|");
  for (const x of rows.filter((r) => r.kind === "launch" && LAUNCH.some((l) => l.file === r.flow))) {
    out.push(`| \`${short(commit)}\` | ${x.platform} | ${x.role} | ${x.name} | ${x.theme} | **${x.result}** |`);
  }
  const journeys = rows.filter((r) => !(r.kind === "launch" && LAUNCH.some((l) => l.file === r.flow)));
  out.push("", "### Journeys", "");
  if (journeys.length) {
    out.push("| app commit | platform | flow | role | theme | result |", "|---|---|---|---|---|---|");
    for (const x of journeys) out.push(`| \`${short(commit)}\` | ${x.platform} | \`${x.flow}\` (${x.name}) | ${x.role} | ${x.theme} | **${x.result}** |`);
  } else {
    out.push("None: no changed journey flow and no `Device flows:` line in the PR body.");
  }
  out.push("", "### Platforms", "");
  for (const p of platforms) {
    const r = reports[p];
    out.push(`- **${p}**: ${r ? r.status.toUpperCase() : "NO REPORT"}${r?.deviceLog ? ` · device log ${r.deviceLog === "pass" ? "clean" : r.deviceLog}` : ""}${r?.reasons?.length ? ` · ${r.reasons.join("; ")}` : ""}`);
  }
  if (scope?.notes?.length) out.push("", "### Changed flow files not run", "", ...scope.notes.map((n) => `- ${n}`));
  if (problems.length) out.push("", "### Why it failed", "", ...problems.map((p) => `- ${p}`));
  return { status, rows, problems, markdown: `${out.join("\n")}\n` };
}

function parseArgs(argv) {
  const [mode, ...rest] = argv;
  const args = { mode };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith("--")) throw new Error(`unknown argument ${a}`);
    args[a.slice(2)] = rest[++i] ?? "";
  }
  return args;
}

/** A report passed through a job output: compact JSON, possibly empty. */
function parseReport(text) {
  if (!text || !String(text).trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function main(argv) {
  const args = parseArgs(argv);
  if (args.mode === "platform") {
    if (!args.dir || !["ios", "android"].includes(args.platform)) throw new Error("platform needs --dir and --platform ios|android");
    const r = platformReport({ dir: args.dir, platform: args.platform, appCommit: args["app-commit"], jobStatus: args["job-status"] });
    const json = JSON.stringify(r);
    if (args.out) fs.writeFileSync(args.out, `${json}\n`);
    process.stdout.write(`${json}\n`);
    return 0;
  }
  if (args.mode === "combine") {
    const platforms = String(args.platforms ?? "").split(/[\s,]+/).filter((p) => ["android", "ios"].includes(p));
    if (platforms.length === 0) throw new Error("combine needs --platforms");
    const reports = { android: parseReport(args.android), ios: parseReport(args.ios) };
    const scope = args.scope && fs.existsSync(args.scope) ? readJson(args.scope) : parseReport(args["scope-json"]);
    const c = combine({ platforms, reports, scope, appCommit: args["app-commit"], built: args.built });
    process.stdout.write(c.markdown);
    return c.status === "pass" ? 0 : 1;
  }
  throw new Error("mode must be platform or combine");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`pr-report: ${err.message}`);
    process.exitCode = 2;
  }
}
