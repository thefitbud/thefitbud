/**
 * F-MFX1-2 Expo-web screenshot check: Resolve several on the trainer's review
 * sheet and exception screen, on the local demo seed behind Metro's
 * /__fitbud_api proxy. Expo web proves copy, structure, states and values, not
 * native layout. It resolves Rohan's items, so run `pnpm db:reset` before a rerun.
 *
 * The "already resolved elsewhere" item is really resolved through the API
 * while the sheet is open, as if on the web.
 *
 * Usage (repo root): EXPO_WEB_URL=http://127.0.0.1:8081 node docs/qa/F-MFX1-2/capture.mjs
 * Optional: CHROME_PATH, VIDEO_DIR (records the light 393x852 run).
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.EXPO_WEB_URL ?? "http://127.0.0.1:8081";
const API = process.env.API_URL ?? "http://127.0.0.1:8787";
const VIDEO_DIR = process.env.VIDEO_DIR;
const EMAIL = "rahul.coach@demo.fitbud.test";
const PASSWORD = "FitBud-demo-2026";

let token;
async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(method === "GET" ? {} : { "idempotency-key": crypto.randomUUID() }),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);
  const json = await res.json();
  return json.data ?? json;
}
token = (await call("POST", "/auth/login", { identifier: EMAIL, password: PASSWORD })).token;

async function groupOf(name) {
  const { groups } = await call("GET", "/exceptions/attention?groupBy=relationship&limit=50");
  return groups.find((group) => group.traineeDisplayName === name);
}

/** Visible cursor and key labels for the recording; never blocks a click. */
const CURSOR = () => {
  const start = () => {
    const dot = document.createElement("div");
    dot.style.cssText =
      "position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,80,110,.45);border:2px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.5);pointer-events:none;left:-50px;top:-50px";
    document.body.appendChild(dot);
    window.addEventListener("mousemove", (e) => {
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
    }, true);
  };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
});

async function session({ width, height, scheme, video = false }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: scheme,
    ...(video ? { recordVideo: { dir: VIDEO_DIR, size: { width, height } } } : {}),
  });
  const page = await context.newPage();
  if (video) await page.addInitScript(CURSOR);
  const click = async (locator) => {
    await locator.waitFor({ timeout: 30_000 });
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (video && box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 });
      await page.waitForTimeout(350);
    }
    await locator.click();
    await page.waitForTimeout(video ? 900 : 450);
  };
  const snap = (name) =>
    page.screenshot({ path: join(HERE, `${name}-${width}x${height}-${scheme}.png`) });
  const id = (testID) => page.getByTestId(testID);

  await page.goto(BASE, { timeout: 240_000 });
  await page.getByLabel("Mobile number or email").waitFor({ timeout: 240_000 });
  await page.getByLabel("Mobile number or email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await click(page.getByRole("button", { name: "Sign in", exact: true }));
  const review = (name) =>
    page.getByRole("button", { name: new RegExp(`^Review ${name}`) }).first();
  await review("Rohan Mehta").waitFor({ timeout: 90_000 });
  return { context, page, click, snap, id, review };
}

/** Everything up to the confirm step; nothing is resolved. */
async function preview(size) {
  const s = await session(size);
  await s.click(s.review("Rohan Mehta"));
  await s.id("review-sheet-resolve-several").waitFor();
  await s.page.waitForTimeout(1200);
  await s.snap("1-entry");
  await s.click(s.id("review-sheet-resolve-several"));
  await s.snap("2-select-one");
  await s.click(s.id("bulk-select-all"));
  await s.snap("3-select-all");
  await s.click(s.id("bulk-next"));
  await s.snap("4-confirm");
  await s.click(s.id("bulk-cancel"));
  await s.click(s.page.getByLabel("Close").last());
  await s.click(s.page.getByRole("button", { name: /Rohan Mehta/ }).last());
  await s.click(s.id("client-review-exception"));
  await s.id("exception-resolve-several").waitFor({ timeout: 30_000 });
  await s.page.waitForTimeout(1500);
  await s.id("exception-resolve-several").scrollIntoViewIfNeeded();
  await s.snap("10-exception-screen");
  await s.click(s.id("exception-resolve-several"));
  await s.click(s.id("bulk-select-all"));
  await s.snap("11-exception-select");
  await s.context.close();
}

/** Partial result, Undo, then the final result and the next open item. */
async function resolveRun(size) {
  const s = await session(size);
  await s.click(s.review("Rohan Mehta"));
  await s.click(s.id("review-sheet-resolve-several"));
  await s.click(s.id("bulk-select-all"));
  await s.click(s.id("bulk-next"));
  await s.click(s.id("resolve-outcome-plan_adjusted"));
  await s.page.getByLabel("Note (only you)").fill("Moved leg day to Sat");
  await s.click(s.id("bulk-confirm"));
  await s.id("bulk-undo").waitFor();
  await s.snap("5-result-undo");
  await s.click(s.id("bulk-undo"));
  await s.id("bulk-select-list").waitFor();
  await s.page.waitForTimeout(1500);
  await s.snap("6-after-undo");

  await s.click(s.id("bulk-next"));
  const rohan = await groupOf("Rohan Mehta");
  const elsewhere = rohan.items.find((item) => item.type === "skipped_meal");
  if (elsewhere.status !== "acknowledged") {
    await call("POST", `/exceptions/${elsewhere.id}/acknowledge`, {});
  }
  await call("POST", `/exceptions/${elsewhere.id}/resolve`, {
    note: null,
    interventionKind: "resolve",
  });
  await s.click(s.id("bulk-confirm"));
  await s.id("bulk-summary").waitFor();
  await s.snap("7-result-partial");
  await s.id("bulk-undo").waitFor({ state: "detached", timeout: 8000 });
  await s.snap("8-result-after-5s");
  await s.click(s.id("bulk-after"));
  await s.page.waitForTimeout(1200);
  await s.snap("9-next-open-item");
  const video = s.page.video();
  await s.context.close();
  if (video) console.log("video", await video.path());
}

for (const size of [
  { width: 393, height: 852, scheme: "light" },
  { width: 393, height: 852, scheme: "dark" },
  { width: 412, height: 915, scheme: "light" },
]) {
  await preview(size);
  console.log("preview", size.width, size.scheme);
}
await resolveRun({ width: 393, height: 852, scheme: "light", video: Boolean(VIDEO_DIR) });
await browser.close();
