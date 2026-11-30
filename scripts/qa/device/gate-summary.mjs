#!/usr/bin/env node
// Builds one platform's device-gate verdict from what run-gate.sh wrote (Z12-35).
//
//   node scripts/qa/device/gate-summary.mjs --dir <$DEVICE_RESULTS/<platform>> --platform ios|android
//
// Reads, under --dir:
//   <theme>/junit.xml          Maestro's report per theme (missing = the run died)
//   <theme>/maestro-exit       Maestro's exit code per theme
//   scan.json                  scan-logs.mjs
//   extras/*.json              push, lock-screen and offline evidence (optional)
//   flows.txt                  the flow files that were selected
//   <theme>/retry.json         infra-retry.mjs decisions for the theme's failed flows
//   <theme>/junit-retry*.xml   the one retry of the flows it allowed, and
//   <theme>/maestro-exit-retry its exit code
//   journeys-plan.json         the device journeys the selection expects (run-gate.sh)
//   <theme>/journey-<id>.json  each executed journey's verdict (journeys/journey.mjs)
// Writes summary.json and summary.md next to them and exits 1 when the gate fails:
//   * a journey was expected but not executed in a theme, or it failed (a flow, or a
//     check of the state it left on the server);
//   * any Maestro flow failed or was skipped, a theme has no report, the reports hold a
//     different number of flows than were selected, or Maestro exited non-zero;
//   * the device-log scan failed (crash, red box, LogBox, JS console.error/warn, React
//     warning, or a log that never showed the app starting).
// A flow that failed on the emulator's adb link (infra-retry.mjs) and passed its one
// retry counts as passed, and the summary says so; a retry that failed keeps the flow
// failed. Every retry decision, taken or refused, is listed.
// Extras are evidence, reported but not part of the verdict: each task names the push,
// lock-screen or offline outcome it needs (prompt §3 item 5).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseJUnit } from "../summarize.mjs";

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * One theme's Maestro result: junit.xml, or junit-01.xml, junit-02.xml ... when the
 * flows ran one at a time (a device-offline flow was selected). With one report per
 * flow, `expectedReports` (the number of selected flows) catches a flow whose run
 * died before it wrote one.
 */
export function themeResult(dir, theme, expectedReports = null) {
  const themeDir = path.join(dir, theme);
  const exitFile = path.join(themeDir, "maestro-exit");
  const exit = fs.existsSync(exitFile) ? Number(fs.readFileSync(exitFile, "utf8").trim()) : null;
  const r = { theme, maestroExit: exit, total: 0, passed: 0, failed: 0, skipped: 0, failures: [], error: null };
  const reports = fs.existsSync(themeDir)
    ? fs.readdirSync(themeDir).filter((f) => /^junit(-\d+)?\.xml$/.test(f)).sort()
    : [];
  if (reports.length === 0) {
    r.error = "no JUnit report (Maestro did not finish)";
    return r;
  }
  const perFlow = reports.some((f) => f !== "junit.xml");
  if (perFlow && expectedReports !== null && reports.length < expectedReports) {
    r.error = `${expectedReports - reports.length} of ${expectedReports} flows wrote no JUnit report`;
  }
  for (const report of reports) {
    try {
      const { cases } = parseJUnit(fs.readFileSync(path.join(themeDir, report), "utf8"), `${theme}/${report}`);
      r.total += cases.length;
      for (const c of cases) {
        if (c.status === "fail") {
          r.failed++;
          r.failures.push({ flow: c.name, message: c.message.split("\n")[0].slice(0, 300) });
        } else if (c.status === "pass") r.passed++;
        else r.skipped++;
      }
    } catch (err) {
      r.error = r.error ? `${r.error}; ${err.message}` : err.message;
    }
  }
  applyRetries(r, themeDir);
  return r;
}

/**
 * Folds the theme's infra retries into its result. A failure the retry passed becomes a
 * pass; one it failed stays a failure with both messages. `r.retries` lists the flows
 * retried, `r.notRetried` the failures infra-retry.mjs refused, with the reason.
 */
function applyRetries(r, themeDir) {
  r.retries = [];
  r.notRetried = [];
  const decisions = readJson(path.join(themeDir, "retry.json"));
  if (!Array.isArray(decisions) || decisions.length === 0) return;
  const retryCases = new Map();
  for (const f of fs.readdirSync(themeDir).filter((n) => /^junit-retry(-\d+)?\.xml$/.test(n)).sort()) {
    try {
      for (const c of parseJUnit(fs.readFileSync(path.join(themeDir, f), "utf8"), `${r.theme}/${f}`).cases) retryCases.set(c.name, c);
    } catch (err) {
      r.error = r.error ? `${r.error}; ${err.message}` : err.message;
    }
  }
  for (const d of decisions) {
    const i = r.failures.findIndex((f) => f.flow === d.flow);
    if (!d.retry) {
      r.notRetried.push({ flow: d.flow, reason: d.reason });
      if (i >= 0) r.failures[i].notRetried = d.reason;
      continue;
    }
    const again = retryCases.get(d.flow);
    const outcome = again ? (again.status === "pass" ? "passed" : again.status === "fail" ? "failed" : "skipped") : "no report";
    r.retries.push({ flow: d.flow, firstFailure: d.message, reason: d.reason, outcome });
    if (i < 0) continue;
    if (outcome === "passed") {
      r.failures.splice(i, 1);
      r.failed--;
      r.passed++;
    } else {
      const second = again?.message ? again.message.split("\n")[0].slice(0, 200) : outcome;
      r.failures[i].message = `${r.failures[i].message} (infra retry: ${second})`;
    }
  }
  const exitFile = path.join(themeDir, "maestro-exit-retry");
  const retryExit = fs.existsSync(exitFile) ? Number(fs.readFileSync(exitFile, "utf8").trim()) : null;
  // Maestro's first exit code is non-zero because of the failures the retry recovered.
  r.recoveredByRetry = r.retries.length > 0 && r.retries.every((x) => x.outcome === "passed") && retryExit === 0;
}

/**
 * The device journeys (owner's milestone 3): which were EXPECTED on this platform
 * (journeys-plan.json, written by run-gate.sh from the selection) and which were
 * EXECUTED in each theme (<theme>/journey-<id>.json, written by journeys/journey.mjs
 * verify). An expected journey with no result in a theme was not executed: that fails the
 * gate, so a journey dropped by a filter, a crashed harness step or a missing flow file is
 * visible instead of silently passing. Null when the run expected no journey.
 */
export function journeySummary(dir, themes) {
  const plan = readJson(path.join(dir, "journeys-plan.json"));
  if (!plan || !Array.isArray(plan.expected) || plan.expected.length === 0) return null;
  const expected = plan.expected.map((j) => ({ id: j.id, title: j.title, flows: j.flows }));
  const perTheme = themes.map((theme) => {
    const results = expected.map((j) => {
      const r = readJson(path.join(dir, theme, `journey-${j.id}.json`));
      if (!r) return { id: j.id, status: "not executed", failed: [] };
      const failed = (r.checks ?? []).filter((c) => !c.ok).map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ""}`);
      const status = r.status === "pass" && failed.length === 0 ? "pass" : "fail";
      // The whole verdict goes into summary.json (published on refs/device-gate/<run id>):
      // the fixture's client and expected values, each flow's exit and every check.
      // A pass that needed the product's own retry is "recovered", shown as such; the
      // local API's failure lines during the journey are listed with it.
      const recovered = r.recovered ?? [];
      const apiFailures = r.apiFailures ?? [];
      return {
        id: j.id,
        status,
        recovered,
        apiFailures,
        label: status === "pass" && recovered.length ? `PASS (recovered by product retry: ${recovered.map((x) => x.which).join("; ")})` : status.toUpperCase(),
        failed,
        fixture: r.fixture ?? null,
        flows: r.flows ?? [],
        checks: r.checks ?? [],
      };
    });
    return {
      theme,
      expected: expected.map((j) => j.id),
      executed: results.filter((r) => r.status !== "not executed").map((r) => r.id),
      results,
    };
  });
  const reasons = [];
  if (themes.length === 0) reasons.push(`journeys expected (${expected.map((j) => j.id).join(", ")}) but no theme ran`);
  for (const t of perTheme) {
    for (const r of t.results) {
      if (r.status === "not executed") reasons.push(`${t.theme}: journey ${r.id} expected but not executed`);
      else if (r.status === "fail") reasons.push(`${t.theme}: journey ${r.id} failed: ${r.failed.slice(0, 3).join("; ") || "see its checks"}`);
    }
  }
  // Recovered journeys are warnings; the same product retry needed by two journeys in a
  // row (in run order, across themes) is no longer a blip: it fails the platform.
  const warnings = [];
  const inOrder = perTheme.flatMap((t) => t.results.map((r) => ({ theme: t.theme, ...r })));
  for (const r of inOrder) {
    if (r.recovered?.length) warnings.push(`${r.theme}: journey ${r.id} passed only after a product retry: ${r.recovered.map((x) => x.which).join("; ")}`);
    if (r.apiFailures?.length) warnings.push(`${r.theme}: journey ${r.id}: ${r.apiFailures.length} local API failure line(s): ${r.apiFailures[0]}`);
  }
  for (let i = 1; i < inOrder.length; i++) {
    if (inOrder[i - 1].recovered?.length && inOrder[i].recovered?.length) {
      reasons.push(`journeys ${inOrder[i - 1].theme} ${inOrder[i - 1].id} and ${inOrder[i].theme} ${inOrder[i].id} both needed a product retry in a row`);
    }
  }
  return { expected, themes: perTheme, reasons, warnings };
}

export function buildGateSummary({ dir, platform }) {
  const themes = fs
    .readdirSync(dir)
    .filter((d) => ["light", "dark"].includes(d) && fs.statSync(path.join(dir, d)).isDirectory())
    .sort((a, b) => (a === "light" ? -1 : b === "light" ? 1 : 0));
  const flowsFile = path.join(dir, "flows.txt");
  const flows = fs.existsSync(flowsFile)
    ? fs.readFileSync(flowsFile, "utf8").split("\n").filter(Boolean).map((f) => f.replace(/^.*apps\/mobile\/\.maestro\//, ""))
    : [];
  const results = themes.map((t) => themeResult(dir, t, flows.length || null));
  const scan = readJson(path.join(dir, "scan.json"));
  const extrasDir = path.join(dir, "extras");
  const extras = fs.existsSync(extrasDir)
    ? fs.readdirSync(extrasDir).filter((f) => f.endsWith(".json")).sort().map((f) => ({ file: f, ...readJson(path.join(extrasDir, f)) }))
    : [];

  const reasons = [];
  if (results.length === 0) reasons.push("no theme ran");
  for (const r of results) {
    if (r.error) reasons.push(`${r.theme}: ${r.error}`);
    if (r.failed) reasons.push(`${r.theme}: ${r.failed} of ${r.total} flows failed`);
    if (r.skipped) reasons.push(`${r.theme}: ${r.skipped} flow(s) skipped (a skipped flow proves nothing)`);
    if (!r.error && flows.length && r.total !== flows.length) {
      reasons.push(`${r.theme}: ${r.total} flow results for ${flows.length} selected flows`);
    }
    if (!r.error && !r.failed && r.maestroExit !== 0 && !r.recoveredByRetry) reasons.push(`${r.theme}: Maestro exited ${r.maestroExit}`);
  }
  if (!scan) reasons.push("no device-log scan");
  else if (scan.status !== "pass") {
    reasons.push(`device log: ${Object.entries(scan.counts).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  }
  const journeys = journeySummary(dir, themes);
  if (journeys) reasons.push(...journeys.reasons);
  return { platform, status: reasons.length ? "fail" : "pass", reasons, flows, themes: results, scan, extras, journeys };
}

function journeyMarkdown(j) {
  const out = ["", `**Journeys** · expected ${j.expected.length}: ${j.expected.map((e) => e.id).join(", ")}`, ""];
  out.push(`| journey | ${j.themes.map((t) => t.theme).join(" | ")} |`, `|---|${j.themes.map(() => "---").join("|")}|`);
  for (const e of j.expected) {
    const cells = j.themes.map((t) => {
      const r = t.results.find((x) => x.id === e.id);
      return r.status === "pass" ? r.label ?? "PASS" : r.status === "fail" ? "**FAIL**" : "**NOT EXECUTED**";
    });
    out.push(`| ${e.title} | ${cells.join(" | ")} |`);
  }
  out.push("");
  for (const t of j.themes) {
    out.push(`- ${t.theme}: expected ${t.expected.join(", ")} · executed ${t.executed.length ? t.executed.join(", ") : "none"}`);
  }
  if (j.warnings?.length) out.push("", "**Journey warnings:**", "", ...j.warnings.map((w) => `- Warning: ${w}`));
  const failed = j.themes.flatMap((t) => t.results.filter((r) => r.status === "fail").map((r) => `- ${t.theme} · ${r.id}: ${r.failed.join("; ")}`));
  if (failed.length) out.push("", "<details><summary>Failed journey checks</summary>", "", ...failed, "", "</details>");
  return out;
}

export function toMarkdown(s) {
  const out = [`### Device gate · ${s.platform} · ${s.status === "pass" ? "PASS" : "FAIL"}`, ""];
  if (s.reasons.length) out.push(...s.reasons.map((r) => `- ${r}`), "");
  out.push(`Flows (${s.flows.length}): ${s.flows.map((f) => `\`${f}\``).join(", ") || "none"}`, "");
  out.push("| theme | flows | passed | failed | Maestro exit |", "|---|---|---|---|---|");
  for (const t of s.themes) out.push(`| ${t.theme} | ${t.total} | ${t.passed} | ${t.failed} | ${t.maestroExit ?? "—"} |`);
  if (s.journeys) out.push(...journeyMarkdown(s.journeys));
  const retries = s.themes.flatMap((t) => (t.retries ?? []).map((x) => `- ${t.theme} · ${x.flow}: first run "${x.firstFailure}" → retried once → **${x.outcome}** (${x.reason})`));
  if (s.platform === "android" || retries.length) out.push("", `**Infra retries:** ${retries.length ? `${retries.length} (a flow that failed on the emulator's adb link, run once more; infra-retry.mjs)` : "none"}`);
  if (retries.length) out.push("", ...retries);
  const failures = s.themes.flatMap((t) =>
    t.failures.map((f) => `- ${t.theme} · ${f.flow}: ${f.message}${f.notRetried ? ` (not retried: ${f.notRetried})` : ""}`),
  );
  if (failures.length) out.push("", "<details><summary>Failed flows</summary>", "", ...failures, "", "</details>");
  if (s.scan) {
    const counts = Object.entries(s.scan.counts).map(([k, n]) => `${k}: ${n}`).join(" · ");
    out.push("", `**Device log:** ${s.scan.status === "pass" ? "clean" : `FAILED (${counts})`}${s.scan.allowed?.length ? ` · ${s.scan.allowed.length} allowed by allowlist.json` : ""}`);
    if (s.scan.findings?.length) {
      out.push("", "<details><summary>First log findings</summary>", "", "```");
      for (const f of s.scan.findings.slice(0, 20)) out.push(`[${f.kind}] ${f.file}:${f.line} ${f.text}`);
      out.push("```", "</details>");
    }
  }
  if (s.extras.length) {
    out.push("", "**Evidence (not part of the verdict):**", "");
    for (const e of s.extras) {
      const what = e.method ? `${e.method}` : e.outcome ? `${e.outcome}` : e.result ?? "";
      out.push(`- ${e.file.replace(/\.json$/, "")}: ${what}${e.note ? ` — ${e.note}` : ""}`);
    }
  }
  return `${out.join("\n")}\n`;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dir" || a === "--platform") args[a.slice(2)] = argv[++i];
    else throw new Error(`unknown argument ${a}`);
  }
  if (!args.dir || !["ios", "android"].includes(args.platform)) throw new Error("--dir and --platform ios|android are required");
  return args;
}

export function main(argv) {
  const args = parseArgs(argv);
  const s = buildGateSummary(args);
  fs.writeFileSync(path.join(args.dir, "summary.json"), `${JSON.stringify(s, null, 2)}\n`);
  const md = toMarkdown(s);
  fs.writeFileSync(path.join(args.dir, "summary.md"), md);
  process.stdout.write(md);
  return s.status === "pass" ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`gate-summary: ${err.message}`);
    process.exitCode = 2;
  }
}
