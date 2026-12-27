/**
 * F-MFX1-7 part A (D-MFX1-26) Expo-web captures: the Today Steps tile on past days.
 *
 * Usage (from the repo root, a freshly reset local API and `expo start --web` running
 * with EXPO_PUBLIC_API_BASE_URL pointing at it):
 *   EXPO_WEB_URL=http://127.0.0.1:8097 node docs/qa/F-MFX1-7/capture.mjs
 *
 * Saves steps as the demo client (the seed has none), then writes the PNGs next to
 * this file. The failed read is made with a Playwright route.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = process.env.EXPO_WEB_URL ?? "http://127.0.0.1:8097";
const OUT = dirname(fileURLToPath(import.meta.url));
const VIDEO_DIR = process.env.VIDEO_DIR;
const EMAIL = "aarav.ontrack@demo.fitbud.test";
const PASSWORD = "FitBud-demo-2026";

/** Days before the client's today, and the total saved for each. 3 days ago stays empty. */
const SAVED = [
  [0, 3204],
  [1, 7006],
  [2, 9412],
  [4, 5130],
];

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

/** "Thu 24 Dec", the start of a day button's label. */
function dayButton(localDate) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(`${localDate}T00:00:00.000Z`));
  const get = (type) => parts.find((part) => part.type === type).value;
  return new RegExp(`^${get("weekday")} ${get("day")} ${get("month")},`);
}

const weekday = (localDate) => new Date(`${localDate}T00:00:00.000Z`).getUTCDay();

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
  });
}

async function press(page, locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 });
  await page.waitForTimeout(250);
  await locator.click();
}

async function signIn(page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  const email = page.getByLabel(/mobile number or email/i).first();
  await email.waitFor({ timeout: 180_000 });
  await email.fill(EMAIL);
  await page.getByLabel(/^password$/i).first().fill(PASSWORD);
  const request = page.waitForRequest(
    (req) => req.url().includes("/me/steps/today") && Boolean(req.headers().authorization),
    { timeout: 120_000 },
  );
  await press(page, page.getByRole("button", { name: /^sign in$/i }));
  const headers = (await request).headers();
  await page.getByTestId("today-summary").waitFor({ timeout: 120_000 });
  return { authorization: headers.authorization, "x-fitbud-role": "trainee" };
}

async function saveSteps(page, headers) {
  for (const [ago, steps] of SAVED) {
    const response = await page.request.put(`${BASE}/__fitbud_api/me/steps/days/${daysAgo(ago)}`, {
      headers,
      data: { steps, source: "health_connect" },
    });
    if (!response.ok()) throw new Error(`Saving ${daysAgo(ago)} failed: ${response.status()}`);
  }
}

async function goTo(page, localDate) {
  const day = page.getByRole("button", { name: dayButton(localDate) });
  // The strip shows one Monday-to-Sunday week.
  for (let i = 0; i < 3 && (await day.count()) === 0; i += 1) {
    await press(page, page.getByRole("button", { name: "Previous week" }));
    await page.waitForTimeout(500);
  }
  await press(page, day.first());
}

async function shot(page, name, label, suffix) {
  await page.getByLabel(label).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(900);
  await page.screenshot({
    path: join(OUT, `${name}-${suffix}.png`),
    style: "#qa-cursor { display: none }",
  });
  console.log("wrote", `${name}-${suffix}.png`);
}

const browser = await chromium.launch();
let seeded = false;
for (const viewport of VIEWPORTS) {
  for (const theme of ["light", "dark"]) {
    const record = VIDEO_DIR && viewport.width === 393 && theme === "light";
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 2,
      colorScheme: theme,
      ...(record ? { recordVideo: { dir: VIDEO_DIR, size: viewport } } : {}),
    });
    if (record) await context.addInitScript(cursorOverlay);
    const page = await context.newPage();
    const headers = await signIn(page);
    if (!seeded) {
      await saveSteps(page, headers);
      seeded = true;
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByTestId("today-summary").waitFor({ timeout: 120_000 });
    }
    const suffix = `${viewport.width}x${viewport.height}-${theme}`;
    await shot(page, "1-today", "Steps 3,204 of 8,000", suffix);
    await goTo(page, daysAgo(1));
    await shot(page, "2-past-day", "Steps 7,006 of 8,000", suffix);
    await goTo(page, daysAgo(2));
    await shot(page, "3-past-day-target-met", "Steps 9,412 of 8,000, done", suffix);
    await goTo(page, daysAgo(3));
    await shot(page, "4-past-day-nothing-saved", "No steps for this day", suffix);
    // A week not read yet, with the read failing.
    await page.route("**/me/steps/days?*", (route) => route.abort("failed"));
    await goTo(page, daysAgo(7 + ((weekday(today) + 6) % 7)));
    await shot(page, "5-past-day-read-failed", "Steps unavailable", suffix);
    const video = page.video();
    await context.close();
    if (record) console.log("video", await video.path());
  }
}
await browser.close();
