/**
 * F-MFX1-7 part C (D-MFX1-28) Expo-web captures: charts in the client's Progress,
 * and the coach's client page that shares them.
 *
 * Usage (from the repo root, a freshly reset local API and `expo start --web` running
 * with EXPO_PUBLIC_API_BASE_URL pointing at it):
 *   EXPO_WEB_URL=http://127.0.0.1:8098 node docs/qa/F-MFX1-7/capture-progress.mjs client
 *   EXPO_WEB_URL=http://127.0.0.1:8098 node docs/qa/F-MFX1-7/capture-progress.mjs trainer after
 *
 * `trainer before` was run on `main`, ahead of the move. Both modes first save 30 days
 * of steps as the demo client (the seed has none). "No steps" is a second demo client,
 * who has none saved; the failed reads are blocked requests. Start Expo without CI=1,
 * which turns off file watching and serves the bundle from before your last change.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = process.env.EXPO_WEB_URL ?? "http://127.0.0.1:8098";
const OUT = dirname(fileURLToPath(import.meta.url));
const VIDEO_DIR = process.env.VIDEO_DIR;
const PASSWORD = "FitBud-demo-2026";
const CLIENT = "aarav.ontrack@demo.fitbud.test";
const NO_STEPS_CLIENT = "lakshmi.foods@demo.fitbud.test";
const ENDED_CLIENT = "kavya.ended@demo.fitbud.test";
const TRAINER = "rahul.coach@demo.fitbud.test";

/** Days before today with nothing saved; 9 days ago is saved as a real 0. */
const MISSING = new Set([3, 12, 13, 21]);
const ZERO_DAY = 9;

const VIEWPORTS = [
  { width: 393, height: 852 },
  { width: 320, height: 693 },
];

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function daysAgo(n) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - n);
  return date.toISOString().slice(0, 10);
}

/** "Wed 23 Dec" */
function civil(localDate) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(`${localDate}T00:00:00.000Z`));
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}

function stepsFor(ago) {
  if (ago === ZERO_DAY) return 0;
  if (ago === 0) return 3204;
  return 4300 + ((ago * 2657) % 6900);
}

/** A visible pointer for the recording; it never takes a click. */
function cursorOverlay() {
  addEventListener("DOMContentLoaded", () => {
    const dot = document.createElement("div");
    dot.id = "qa-cursor";
    dot.style.cssText =
      "position:fixed;z-index:2147483647;width:18px;height:18px;border-radius:50%;" +
      "background:rgba(255,80,60,.75);border:2px solid #fff;pointer-events:none;" +
      "transform:translate(-50%,-50%);left:-40px;top:-40px";
    document.body.appendChild(dot);
    addEventListener(
      "mousemove",
      (event) => {
        dot.style.left = `${event.clientX}px`;
        dot.style.top = `${event.clientY}px`;
      },
      true,
    );
    addEventListener(
      "keydown",
      (event) => {
        if (event.key.length === 1) return;
        const label = document.createElement("div");
        label.textContent = event.key;
        label.style.cssText =
          "position:fixed;z-index:2147483647;left:50%;bottom:90px;transform:translateX(-50%);" +
          "padding:6px 12px;border-radius:8px;background:#222;color:#fff;font:600 14px sans-serif;" +
          "pointer-events:none";
        document.body.appendChild(label);
        setTimeout(() => label.remove(), 1000);
      },
      true,
    );
  });
}

async function press(page, locator, at) {
  await locator.waitFor({ timeout: 120_000 });
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = at ? at.x : box.width / 2;
  const y = at ? at.y : box.height / 2;
  await page.mouse.move(box.x + x, box.y + y, { steps: 14 });
  await page.waitForTimeout(250);
  await page.mouse.click(box.x + x, box.y + y);
  await page.waitForTimeout(350);
}

/**
 * Each account signs in once and its session is carried from one browser context to the
 * next: the API takes 15 sign-ins per half hour from one address.
 */
const sessions = new Map();

async function openContext(browser, identifier, options) {
  return browser.newContext({ ...options, storageState: sessions.get(identifier) });
}

async function closeContext(context, identifier) {
  sessions.set(identifier, await context.storageState());
  await context.close();
}

async function signIn(page, identifier) {
  if (sessions.has(identifier)) {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    return;
  }
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  const email = page.getByLabel(/mobile number or email/i).first();
  await email.waitFor({ timeout: 180_000 });
  await email.fill(identifier);
  await page.getByLabel(/^password$/i).first().fill(PASSWORD);
  await press(page, page.getByRole("button", { name: /^sign in$/i }));
}

async function saveSteps() {
  const api = `${BASE}/__fitbud_api`;
  const login = await fetch(`${api}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier: CLIENT, password: PASSWORD }),
  });
  if (!login.ok) throw new Error(`Sign-in failed: ${login.status}`);
  const { data } = await login.json();
  for (let ago = 29; ago >= 0; ago -= 1) {
    if (MISSING.has(ago)) continue;
    const response = await fetch(`${api}/me/steps/days/${daysAgo(ago)}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${data.token}`,
        "x-fitbud-role": "trainee",
        "content-type": "application/json",
      },
      body: JSON.stringify({ steps: stepsFor(ago), source: "health_connect" }),
    });
    if (!response.ok) throw new Error(`Saving ${daysAgo(ago)} failed: ${response.status}`);
  }
}

/** Nothing may stick out sideways. */
async function checkWidth(page, name) {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (wide > 0) throw new Error(`${name}: ${wide}px wider than the screen`);
}

async function shot(page, name, suffix) {
  await page.waitForTimeout(700);
  await checkWidth(page, name);
  await page.screenshot({
    path: join(OUT, `${name}-${suffix}.png`),
    style: "#qa-cursor { display: none }",
  });
  console.log("wrote", `${name}-${suffix}.png`);
}

/** Puts an element's top a little under the top of the screen. */
async function scrollTo(page, locator, top = 70) {
  await locator.waitFor({ timeout: 60_000 });
  await locator.evaluate((node, offset) => {
    let box = node.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight + 4 && getComputedStyle(box).overflowY !== "visible")) {
      box = box.parentElement;
    }
    if (box) box.scrollTop += node.getBoundingClientRect().top - offset;
  }, top);
}

async function openProgress(page, identifier) {
  await signIn(page, identifier);
  await press(page, page.getByRole("tab", { name: /^Progress/ }).first());
  await page.getByText("Check-ins", { exact: true }).first().waitFor({ timeout: 120_000 });
}

async function clientRun(page, suffix) {
  await openProgress(page, CLIENT);
  const chart = page.getByTestId("steps-chart");
  await chart.waitFor({ timeout: 60_000 });
  const card = page.getByTestId("steps-chart-card");
  await scrollTo(page, page.getByText("Training consistency"));
  await shot(page, "6-progress-workouts", suffix);

  await press(page, page.getByRole("button", { name: /^Exercise progress/ }));
  await page.getByText("Last 12 weeks", { exact: true }).waitFor();
  await shot(page, "7-exercise-sheet", suffix);
  await press(page, page.getByRole("button", { name: /session/ }).first());
  await page.getByText("Best set", { exact: true }).waitFor();
  await shot(page, "8-exercise-detail", suffix);
  await page.getByRole("button", { name: /^Close/ }).first().click();
  await page.getByText("Last 12 weeks", { exact: true }).waitFor({ state: "hidden" });

  await scrollTo(page, card);
  await shot(page, "9-steps-1w", suffix);
  const slot = async (index, count) => {
    const box = await chart.boundingBox();
    return { x: (box.width * (index + 0.5)) / count, y: box.height / 2 };
  };
  await press(page, chart, await slot(4, 7));
  await page.getByText(`${civil(daysAgo(2))} · `).waitFor();
  await shot(page, "10-steps-1w-chosen-day", suffix);
  await press(page, chart, await slot(3, 7));
  await page.getByText("No steps for this day").waitFor();
  await shot(page, "11-steps-1w-missing-day", suffix);
  await press(page, card.getByRole("tab", { name: "1M" }));
  await shot(page, "12-steps-1m", suffix);
  await press(page, chart, await slot(15, 30));
  await page.getByText(`${civil(daysAgo(14))} · `).waitFor();
  await shot(page, "13-steps-1m-chosen-day", suffix);
  if (suffix !== "320x693-light") return;
  await press(page, card.getByRole("tab", { name: "1W" }));
  await press(page, chart, await slot(3, 7));
  await enlargeText(page, 1.6);
  await scrollTo(page, page.getByText("Training consistency"));
  await shot(page, "17-large-text-1", suffix);
  await scrollTo(page, card);
  await shot(page, "17-large-text-2", suffix);
}

/** Stands in for the phone's larger text setting, which a browser doesn't have. */
async function enlargeText(page, scale) {
  await page.getByTestId("trainee-pane-progress").evaluate((root, by) => {
    const texts = [...root.querySelectorAll("*")].filter((node) =>
      [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim()),
    );
    const sizes = texts.map((node) => getComputedStyle(node));
    const next = sizes.map((css) => [parseFloat(css.fontSize) * by, parseFloat(css.lineHeight) * by]);
    texts.forEach((node, i) => {
      node.style.fontSize = `${next[i][0]}px`;
      if (next[i][1]) node.style.lineHeight = `${next[i][1]}px`;
    });
  }, scale);
}

async function clientOther(browser, viewport, theme, name, identifier, block) {
  const context = await openContext(browser, identifier, {
    viewport,
    deviceScaleFactor: 2,
    colorScheme: theme,
  });
  const page = await context.newPage();
  for (const url of block ?? []) await page.route(url, (route) => route.abort("failed"));
  await openProgress(page, identifier);
  await page.waitForTimeout(2500);
  // The other tabs stay mounted, hidden: look on this one only.
  const pane = page.getByTestId("trainee-pane-progress");
  const anchor = pane.getByText(/^(Daily steps|This week|Training consistency)$/).first();
  if (await anchor.count()) await scrollTo(page, anchor, 90);
  await shot(page, name, `${viewport.width}x${viewport.height}-${theme}`);
  await closeContext(context, identifier);
}

async function trainerRun(page, when, suffix) {
  await signIn(page, TRAINER);
  await press(page, page.getByRole("tab", { name: /^Clients/ }).first());
  await press(page, page.getByRole("button", { name: /Aarav Shah/ }).first());
  await press(page, page.getByRole("tab", { name: "Progress" }).last());
  const root = page.getByTestId("client-progress");
  await root.getByText("Daily steps").waitFor({ timeout: 60_000 });
  await scrollTo(page, root.getByText("Training consistency"), 150);
  await shot(page, `trainer-${when}-1-workouts`, suffix);
  await scrollTo(page, root.getByText("Daily steps"), 200);
  await shot(page, `trainer-${when}-2-steps`, suffix);
  await press(page, root.getByRole("button", { name: /^Exercise progress/ }));
  await page.getByText("Last 12 weeks", { exact: true }).waitFor();
  await shot(page, `trainer-${when}-3-exercises`, suffix);
}

const [mode = "client", when = "after"] = process.argv.slice(2);
await saveSteps();
const browser = await chromium.launch();
for (const viewport of VIEWPORTS) {
  for (const theme of ["light", "dark"]) {
    const suffix = `${viewport.width}x${viewport.height}-${theme}`;
    const record = mode === "client" && VIDEO_DIR && viewport.width === 393 && theme === "light";
    const account = mode === "trainer" ? TRAINER : CLIENT;
    const context = await openContext(browser, account, {
      viewport,
      deviceScaleFactor: 2,
      colorScheme: theme,
      ...(record ? { recordVideo: { dir: VIDEO_DIR, size: viewport } } : {}),
    });
    if (record) await context.addInitScript(cursorOverlay);
    const page = await context.newPage();
    if (mode === "trainer") await trainerRun(page, when, suffix);
    else await clientRun(page, suffix);
    const video = page.video();
    await closeContext(context, account);
    if (record) console.log("video", await video.path());
    if (mode === "client") {
      await clientOther(browser, viewport, theme, "14-no-steps", NO_STEPS_CLIENT);
      await clientOther(browser, viewport, theme, "15-reads-failed", CLIENT, [
        "**/strength/relationships/**",
        "**/me/steps/days?*",
      ]);
      await clientOther(browser, viewport, theme, "16-coaching-ended", ENDED_CLIENT);
    }
  }
}
await browser.close();
