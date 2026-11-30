#!/usr/bin/env node
// Decides what the device gate does on a pull request (device.yml's device-scope job):
// whether the short native smoke runs at all, and which journeys run beside it.
//
//   node scripts/qa/device/pr-scope.mjs --changed <file with one path per line> [--body <PR body file>] [--event pull_request|push] [--out <scope.json>]
//   node scripts/qa/device/pr-scope.mjs --print-range --event pull_request|push [--before <sha>] [--after <sha>]
//
// --event push (a push to main, which device.yml runs only to keep main's native-build
// and AVD caches warm and to smoke what landed): the same MOBILE_RULES decide whether it
// runs, but it runs the launch flows only: no journeys, no PR body. --print-range prints
// the two revisions to diff (diffRange).
//
// Prints (and with --out writes) one JSON object:
//   run        true when a changed path can change the native app or the harness (MOBILE_RULES)
//   triggers   the changed paths that made it run (at most 20, plus a count)
//   journeys   flows to run beside `launch` because the PR changed them or a subflow/script
//              they call (journeysFor), as paths under apps/mobile/.maestro
//   optIn      the PR body's `Device flows:` items that matched a flow (optInFrom)
//   ignored    the `Device flows:` items that matched nothing or are not allowed (each
//              with a reason); device-report fails on any, so a typo is never silent
//   notes      changed flow files that are not mapped to a journey, and why
//   flows      the DEVICE_FLOWS value: launch, then journeys, then opt-in items
//
// Nothing here reads a secret or a remote: the changed-path list comes from the merge
// commit (git diff HEAD^1 HEAD) and the body from the read-only API call in device.yml.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MAESTRO_DIR, flowTags, selectFlows } from "./select-flows.mjs";
import { JOURNEYS as DEVICE_JOURNEYS } from "./journeys/manifest.mjs";

/**
 * Paths whose change can change what the native app does on a device, or how the gate
 * builds and drives it. Derived from apps/mobile/package.json: its workspace
 * dependencies are @fitbud/api-client, contracts, core, tokens and ui-mobile (and those
 * depend only on each other and @fitbud/config). @fitbud/config reaches the app only
 * through the tsconfig files the packages compile with (tsconfig.base.json via
 * packages/config/tsconfig/); its ESLint, Vitest and SLO files never reach the bundle.
 * packages/brand/app/ holds the app icon, splash and adaptive icon that apps/mobile/app.json
 * and the bundle (trainee notification surfaces) use, so it counts. apps/api and
 * apps/trainer-web do not: an API change is covered by its own contract, authorization and
 * e2e tests in ci.yml (decided for #623: the smoke would otherwise run on every API PR).
 */
export const MOBILE_RULES = [
  { re: /^apps\/mobile\//, why: "the mobile app" },
  { re: /^packages\/(api-client|contracts|core|tokens|ui-mobile)\//, why: "a workspace package the mobile app depends on" },
  { re: /^packages\/config\/tsconfig\//, why: "the tsconfig the mobile packages compile with" },
  { re: /^packages\/brand\/app\//, why: "the app icon and splash the mobile app builds with" },
  { re: /^(pnpm-lock\.yaml|pnpm-workspace\.yaml|package\.json|\.npmrc|\.nvmrc|turbo\.json|tsconfig\.base\.json)$/, why: "the root install, toolchain or package build" },
  { re: /^scripts\/qa\/device\//, why: "the device harness" },
  { re: /^\.github\/workflows\/device\.yml$/, why: "the device workflow" },
  {
    re: /^scripts\/qa\/(build-android-apk\.sh|build-ios-sim\.sh|ios-build-helpers\.sh|sign-ios-simulator-app\.sh|simulator-keychain-entitlements\.mjs|android-emulator-prep\.sh|android-system-image\.sh|summarize\.mjs)$/,
    why: "a shared build or report script the harness calls",
  },
];

/** Files that never reach the device: docs, and unit tests outside the harness. */
export function isInert(file) {
  if (/^(scripts\/qa\/device\/|\.github\/)/.test(file)) return false;
  return /\.md$/i.test(file) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
}

/** The rule a changed path matches, or null. */
export function mobileRule(file) {
  if (isInert(file)) return null;
  return MOBILE_RULES.find((r) => r.re.test(file)) ?? null;
}

const MAESTRO_PREFIX = "apps/mobile/.maestro/";
/** Journey flows live here; flows/auth|trainee|trainer are qa.yml's staging nightly flows. */
const JOURNEY_RE = /^(flows\/v3\/|device\/)/;
/** A subflow or script called by more flows than this is covered by `launch`, not mapped. */
export const FANOUT_CAP = 4;

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ya?ml|js)$/.test(name)) out.push(p);
  }
  return out;
}

/** `file:` references (runFlow / runScript, block or inline form) of a flow file. */
export function fileRefs(text) {
  const refs = [];
  for (const m of text.matchAll(/^\s*-?\s*(?:file|runFlow|runScript):\s*["']?([^\s"'#{}]+\.(?:ya?ml|js))["']?\s*$/gm)) refs.push(m[1]);
  return refs;
}

/**
 * The Maestro workspace as a graph: every .yaml/.js under root, which are runnable
 * journeys (tagged flows under flows/v3/ or device/, never the `launch` smoke itself),
 * and who calls whom.
 */
export function maestroGraph(root = MAESTRO_DIR) {
  const nodes = new Map();
  for (const file of walk(root)) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const text = fs.readFileSync(file, "utf8");
    const isYaml = /\.ya?ml$/.test(rel);
    const tags = isYaml ? flowTags(text) : [];
    const refs = isYaml
      ? fileRefs(text).map((r) => path.posix.normalize(path.posix.join(path.posix.dirname(rel), r)))
      : [];
    nodes.set(rel, { rel, tags, refs, runnable: isYaml && tags.length > 0 && JOURNEY_RE.test(rel) && !tags.includes("launch") });
  }
  const callers = new Map();
  for (const n of nodes.values()) for (const r of n.refs) callers.set(r, [...(callers.get(r) ?? []), n.rel]);
  return { nodes, callers };
}

/** Runnable flows that reach `rel` through runFlow/runScript, transitively. */
function runnableCallers(graph, rel) {
  const seen = new Set([rel]);
  const queue = [rel];
  const hits = new Set();
  while (queue.length) {
    const cur = queue.shift();
    for (const c of graph.callers.get(cur) ?? []) {
      if (seen.has(c)) continue;
      seen.add(c);
      queue.push(c);
      if (graph.nodes.get(c)?.runnable) hits.add(c);
    }
  }
  return [...hits].sort();
}

/**
 * Maps changed files under apps/mobile/.maestro to the journeys that exercise them:
 * a changed journey runs itself; a changed subflow or script runs the journeys that call
 * it, unless more than FANOUT_CAP do (shared sign-in and wait subflows: `launch` covers
 * them). Deleted files, the launch flows, config and README files, and the staging
 * nightly flows under flows/auth|trainee|trainer map to nothing and get a note.
 */
export function journeysFor(changed, root = MAESTRO_DIR) {
  const graph = maestroGraph(root);
  const journeys = new Set();
  const notes = [];
  for (const file of changed) {
    // The journeys' harness side (fixtures, verifiers, journey.mjs): every journey uses it,
    // so a change there runs all of them.
    if (/^scripts\/qa\/device\/journeys\/[^/]+\.mjs$/.test(file) && !file.endsWith(".test.mjs")) {
      for (const j of DEVICE_JOURNEYS) for (const f of j.flows) journeys.add(f);
      continue;
    }
    if (!file.startsWith(MAESTRO_PREFIX)) continue;
    const rel = file.slice(MAESTRO_PREFIX.length);
    if (!/\.(ya?ml|js)$/.test(rel) || rel === "config.yaml") continue;
    const node = graph.nodes.get(rel);
    if (!node) {
      notes.push(`${rel}: deleted or renamed, nothing to run`);
      continue;
    }
    if (node.tags.includes("launch")) continue;
    if (node.runnable) {
      journeys.add(rel);
      continue;
    }
    if (node.tags.length > 0 && !JOURNEY_RE.test(rel)) {
      notes.push(`${rel}: a staging nightly flow (qa.yml), not run against the local seed`);
      continue;
    }
    const callers = runnableCallers(graph, rel);
    if (callers.length === 0) notes.push(`${rel}: no journey calls it${node.tags.length ? "" : " (covered by launch if launch calls it)"}`);
    else if (callers.length > FANOUT_CAP) notes.push(`${rel}: called by ${callers.length} journeys; covered by the launch smoke, dispatch the gate for the rest`);
    else for (const c of callers) journeys.add(c);
  }
  // A device journey (journeys/manifest.mjs) runs whole: its fixture is made before its
  // first flow and its API check reads the server after its last, so a change to one of
  // its flows (or its subflows) runs all of them, in order.
  for (const j of DEVICE_JOURNEYS) {
    if (j.flows.some((f) => journeys.has(f))) for (const f of j.flows) journeys.add(f);
  }
  return { journeys: [...journeys].sort(), notes };
}

/** Items of a `Device flows:` line: tags or globs as the workflow's `flows` input takes them. */
const ITEM_RE = /^[A-Za-z0-9_.*?/-]+$/;

/**
 * One `Device flows:` item without the markdown around it: whitespace, a pair of
 * backticks, a pair of `**`/`__`. A lone `*` or `_` at either end stays, because it is
 * part of a glob (`device/z12-44/*.yaml`, `flows/v3/F0*`).
 */
export function unwrapMarkdown(raw) {
  let item = String(raw).trim();
  for (let changed = true; changed; ) {
    changed = false;
    for (const pair of ["`", "**", "__"]) {
      if (item.length > pair.length * 2 && item.startsWith(pair) && item.endsWith(pair)) {
        item = item.slice(pair.length, -pair.length).trim();
        changed = true;
      }
    }
  }
  return item;
}

/**
 * Reads the PR body's opt-in line, `Device flows: z12-44, flows/v3/F08*.yaml` (case and
 * surrounding markdown such as `**`, `-` or backticks are ignored; HTML comments are
 * dropped first, so the template's example line never counts). Each item must match at
 * least one flow (select-flows.mjs); `launch` is always run and needs no opt-in.
 */
export function optInFrom(body, root = MAESTRO_DIR) {
  const text = String(body ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const optIn = [];
  const ignored = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^[\s>*_`-]*device flows[*_`]*\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    // `**Device flows:** a, b`: the label's closing bold sits after the colon.
    for (const raw of m[1].replace(/^(\*\*|__)\s*/, "").split(",")) {
      const item = unwrapMarkdown(raw);
      if (!item || /^(none|-|n\/a)$/i.test(item) || item === "launch") continue;
      if (!ITEM_RE.test(item) || item.includes("..")) {
        ignored.push({ item, reason: "not a Maestro tag or a path glob under apps/mobile/.maestro" });
        continue;
      }
      try {
        const picked = selectFlows({ flows: item, root }).map((f) => path.relative(root, f).split(path.sep).join("/"));
        if (!optIn.includes(item)) optIn.push(item);
        // A device journey runs whole (fixture before its first flow, API check after its
        // last): opting in one of its flows opts in the journey by its tag.
        for (const j of DEVICE_JOURNEYS) {
          const partial = j.flows.some((f) => picked.includes(f)) && !j.flows.every((f) => picked.includes(f));
          if (partial && !optIn.includes(j.tag)) optIn.push(j.tag);
        }
      } catch (err) {
        ignored.push({ item, reason: err.message });
      }
    }
  }
  return { optIn, ignored };
}

const ZERO_SHA = /^0+$/;

/**
 * The two revisions whose difference is "what this event changed".
 *   pull_request: the merge commit against its first parent (the base tip), HEAD^1 HEAD:
 *     exactly what merging the PR would change, whatever the PR's own history.
 *   push: the push's own range, before..after. A push to main can carry more than one
 *     commit (a merge commit plus the PR's commits, or several merges if pushes queue up),
 *     and HEAD^1..HEAD would only see the last merge; before..after sees all of it. When
 *     `before` is missing or all zeros (a newly created ref) there is no range, so it
 *     falls back to HEAD^1 HEAD.
 */
export function diffRange({ event, before = "", after = "" }) {
  if (event === "push" && before && !ZERO_SHA.test(before) && after) return [before, after];
  return ["HEAD^1", "HEAD"];
}

export function prScope({ changed, body = "", event = "pull_request", root = MAESTRO_DIR }) {
  const files = changed.map((f) => f.trim()).filter(Boolean);
  const triggers = files.filter((f) => mobileRule(f));
  const run = triggers.length > 0;
  const push = event === "push";
  const { journeys, notes } = run && !push ? journeysFor(files, root) : { journeys: [], notes: [] };
  const { optIn, ignored } = run && !push ? optInFrom(body, root) : { optIn: [], ignored: [] };
  const flows = ["launch", ...journeys, ...optIn].join(",");
  return {
    event,
    run,
    triggers: triggers.slice(0, 20).map((f) => `${f} (${mobileRule(f).why})`),
    triggerCount: triggers.length,
    journeys,
    optIn,
    ignored,
    notes,
    flows,
  };
}

export function toMarkdown(s) {
  const out = ["### Device smoke scope", ""];
  if (!s.run) {
    out.push("No change to the mobile app, its workspace packages, the root install or the device harness: the device smoke is skipped.");
    return `${out.join("\n")}\n`;
  }
  out.push(`Runs the \`launch\` smoke (trainee → Today, trainer → Attention) on Android and iOS, light theme, no extras.`, "");
  if (s.event === "push") out.push("Push to main: launch flows only (it keeps main's native-build and AVD caches warm for PR runs).", "");
  out.push(`**Flows:** \`${s.flows}\``, "");
  out.push(`**Changed paths that trigger it** (${s.triggerCount}):`, "", ...s.triggers.map((t) => `- \`${t.replace(/ \(/, "` (")}`));
  if (s.triggerCount > s.triggers.length) out.push(`- … and ${s.triggerCount - s.triggers.length} more`);
  if (s.journeys.length) out.push("", "**Journeys from changed flow files:**", "", ...s.journeys.map((j) => `- \`${j}\``));
  if (s.optIn.length) out.push("", "**Journeys opted in by the PR body (`Device flows:`):**", "", ...s.optIn.map((j) => `- \`${j}\``));
  if (s.ignored.length) out.push("", "**Ignored `Device flows:` items (device-report fails on these):**", "", ...s.ignored.map((i) => `- \`${i.item}\`: ${i.reason}`));
  if (s.notes.length) out.push("", "**Changed flow files not mapped to a journey:**", "", ...s.notes.map((n) => `- ${n}`));
  return `${out.join("\n")}\n`;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (["--changed", "--body", "--out", "--root", "--summary", "--event", "--before", "--after"].includes(a)) args[a.slice(2)] = argv[++i];
    else if (a === "--print-range") args.printRange = true;
    else throw new Error(`unknown argument ${a}`);
  }
  if (args.event && !["pull_request", "push"].includes(args.event)) throw new Error("--event must be pull_request or push");
  if (!args.changed && !args.printRange) throw new Error("--changed is required");
  return args;
}

export function main(argv) {
  const args = parseArgs(argv);
  if (args.printRange) {
    process.stdout.write(`${diffRange({ event: args.event, before: args.before, after: args.after }).join(" ")}\n`);
    return 0;
  }
  const changed = fs.readFileSync(args.changed, "utf8").split("\n");
  const body = args.body && fs.existsSync(args.body) ? fs.readFileSync(args.body, "utf8") : "";
  const s = prScope({ changed, body, event: args.event || "pull_request", root: args.root ? path.resolve(args.root) : MAESTRO_DIR });
  const json = JSON.stringify(s);
  if (args.out) fs.writeFileSync(args.out, `${json}\n`);
  if (args.summary) fs.appendFileSync(args.summary, toMarkdown(s));
  process.stdout.write(`${JSON.stringify(s, null, 2)}\n`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`pr-scope: ${err.message}`);
    process.exitCode = 2;
  }
}
