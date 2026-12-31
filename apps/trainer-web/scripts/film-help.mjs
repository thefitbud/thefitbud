/**
 * Films the demo videos in Help (D-WEB-52) and writes them to public/help, with the
 * moment each step starts in src/help/clipTimes.json. Film again when a screen in them
 * changes, so the videos never show an older FitBud:
 *
 *   pnpm db:reset            (from the repo root: the demo clients, untouched)
 *   pnpm api · pnpm web      (in two terminals)
 *   node apps/trainer-web/scripts/film-help.mjs [invite|resolve|checkin|publish|template …]
 *
 * Needs ffmpeg. Uses only the demo trainer; it creates an invite, reviews a check-in and
 * publishes a plan in the LOCAL database.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "../public/help");
const TIMES = path.join(HERE, "../src/help/clipTimes.json");
const WEB = process.env.TRAINER_WEB_URL ?? "http://127.0.0.1:5173";
const API = process.env.FITBUD_API_URL ?? "http://127.0.0.1:8787";
const EMAIL = "rahul.coach@demo.fitbud.test";
const PASSWORD = "FitBud-demo-2026";
const SIZE = { width: 1280, height: 800 };
const FPS = 30;

for (const url of [WEB, API]) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    throw new Error("The demo videos are only filmed on a local FitBud.");
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** A pointer drawn on the page: a headless browser shows none. */
function drawPointer() {
  const make = () => {
    const pointer = document.createElement("div");
    pointer.id = "film-pointer";
    pointer.setAttribute("popover", "manual");
    pointer.innerHTML =
      '<svg width="30" height="34" viewBox="0 0 24 27"><path d="M3 2v18.2l4.7-4.4 3.1 7.3 3.5-1.5-3.1-7.1H18z" fill="#17122e" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg><i></i>';
    const style = document.createElement("style");
    // A preview in a frame would swallow the pointer.
    style.textContent = `
      iframe { pointer-events: none; }
      #film-pointer { position: fixed; inset: auto; top: 0; left: 0; margin: 0; padding: 0; border: 0;
        overflow: visible; background: none; pointer-events: none; }
      #film-pointer svg { display: block; filter: drop-shadow(0 3px 5px rgba(23,18,46,.35)); transition: transform .12s; transform-origin: 4px 4px; }
      #film-pointer.is-down svg { transform: scale(.86); }
      #film-pointer i { position: absolute; top: -18px; left: -16px; width: 40px; height: 40px; border-radius: 50%;
        border: 3px solid #ff587d; opacity: 0; }
      #film-pointer.is-down i { animation: film-press .45s ease-out; }
      @keyframes film-press { from { opacity: .95; transform: scale(.35) } to { opacity: 0; transform: scale(1.15) } }`;
    document.head.append(style);
    document.body.append(pointer);
    pointer.showPopover();
    const at = JSON.parse(sessionStorage.getItem("film-at") ?? "[640,860]");
    pointer.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
    const top = () => {
      pointer.hidePopover();
      pointer.showPopover();
    };
    // Anything opened later in the browser's top layer would cover the pointer.
    document.addEventListener("toggle", (event) => event.target !== pointer && top(), true);
    addEventListener("mousemove", (event) => {
      pointer.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
      sessionStorage.setItem("film-at", JSON.stringify([event.clientX, event.clientY]));
    }, true);
    addEventListener("mousedown", () => {
      pointer.classList.remove("is-down");
      void pointer.offsetWidth;
      pointer.classList.add("is-down");
    }, true);
    addEventListener("mouseup", () => setTimeout(() => pointer.classList.remove("is-down"), 420), true);
  };
  if (document.body) make();
  else addEventListener("DOMContentLoaded", make);
}

class Film {
  constructor(page) {
    this.page = page;
    this.at = [640, 860];
    this.marks = [];
  }

  /** The next step of the topic starts now. */
  step() {
    this.marks.push((performance.now() - this.from) / 1000);
  }

  async box(target) {
    await target.waitFor({ state: "visible", timeout: 12_000 });
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error("nothing to point at");
    return box;
  }

  /** Moves like a hand: quick in the middle, slow at the end. */
  async move(x, y, ms) {
    const [fromX, fromY] = this.at;
    const far = Math.hypot(x - fromX, y - fromY);
    const time = ms ?? Math.min(900, 320 + far * 0.6);
    const start = performance.now();
    for (;;) {
      const part = Math.min(1, (performance.now() - start) / time);
      const ease = part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2;
      await this.page.mouse.move(fromX + (x - fromX) * ease, fromY + (y - fromY) * ease);
      if (part === 1) break;
      await wait(14);
    }
    this.at = [x, y];
  }

  async over(target, { dx = 0.5, dy = 0.55, pause = 350 } = {}) {
    const box = await this.box(target);
    await this.move(box.x + box.width * dx, box.y + box.height * dy);
    await wait(pause);
  }

  async press(target, options = {}) {
    await this.over(target, { pause: 220, ...options });
    await this.page.mouse.down();
    await wait(90);
    await this.page.mouse.up();
    await wait(options.after ?? 650);
  }

  async type(target, text, options = {}) {
    await this.press(target, { dx: 0.3, after: 160, ...options });
    await this.page.keyboard.type(text, { delay: options.delay ?? 48 });
    await wait(260);
  }
}

const CLIPS = {
  invite: {
    from: "/clients",
    async play(film, page) {
      film.step();
      await wait(700);
      await film.press(page.getByRole("link", { name: "Add client" }));
      film.step();
      await film.type(page.getByLabel("Client name"), "Nikhil Arora");
      await film.type(page.getByLabel("Email"), "nikhil.arora@demo.fitbud.test", { delay: 24 });
      await film.type(page.getByLabel("Mobile / WhatsApp"), "90000 00477");
      film.step();
      await film.press(page.getByRole("combobox", { name: "Intake form" }).or(page.getByRole("button", { name: /Intake form/ })).first(), { after: 900 });
      await film.press(page.getByRole("option").first(), { after: 500 });
      await film.over(page.getByText("Relevant history").last(), { pause: 1300 });
      film.step();
      await film.press(page.getByRole("button", { name: "Create invite" }), { after: 1900 });
      film.step();
      await film.over(page.getByRole("link", { name: /WhatsApp/ }).or(page.getByRole("button", { name: /WhatsApp/ })).first(), { pause: 2200 });
    },
  },
  resolve: {
    from: "/",
    async play(film, page) {
      film.step();
      await wait(800);
      await film.press(page.getByRole("row").filter({ hasText: "Fatima Khan" }), { dx: 0.12, after: 1100 });
      film.step();
      const panel = page.getByRole("dialog").first();
      await film.over(panel.getByText(/^Planned/).first(), { dx: 1.1, pause: 900 });
      await film.over(panel.getByText(/^Logged/).first(), { dx: 1.1, pause: 1100 });
      film.step();
      await film.over(panel.getByRole("button", { name: /^Remind/ }), { pause: 700 });
      await film.over(panel.getByRole("link", { name: /WhatsApp/ }).or(panel.getByRole("button", { name: /WhatsApp/ })).first(), { pause: 1000 });
      film.step();
      await film.press(panel.getByRole("button", { name: /^Resolve…?$/ }), { after: 800 });
      await film.press(panel.getByRole("button", { name: "Talked" }), { after: 500 });
      await film.type(panel.getByLabel(/^Note/), "Ate late at a cousin’s wedding. Back on plan today.", { delay: 30 });
      await film.press(panel.getByRole("button", { name: /^Resolve/ }).last(), { after: 1200 });
      film.step();
      await film.press(panel.getByRole("button", { name: /Next client/ }).or(panel.getByRole("link", { name: /Next client/ })).first(), { after: 2200 });
    },
  },
  checkin: {
    from: "/checkins",
    async play(film, page) {
      film.step();
      await wait(700);
      await film.press(page.locator(".ci-queue").getByRole("button", { name: /Neha Reddy/ }).or(page.locator(".ci-queue").getByRole("link", { name: /Neha Reddy/ })).first(), { after: 1000 });
      film.step();
      await film.over(page.getByRole("heading", { name: /What Neha said|Neha Reddy/ }).first(), { pause: 900 });
      await film.over(page.getByRole("heading", { name: "How the week went" }), { pause: 1500 });
      film.step();
      await film.press(page.getByRole("radio", { name: "Needs follow-up" }).or(page.getByRole("button", { name: "Needs follow-up" })).or(page.getByText("Needs follow-up", { exact: true })).first(), { after: 900 });
      film.step();
      await film.type(page.getByPlaceholder("Optional note"), "Good week, Neha. Let’s add protein at breakfast.", { delay: 30 });
      await film.press(page.getByText("can see this note").first(), { dx: 0.4, after: 800 });
      film.step();
      await film.press(page.getByRole("button", { name: "Save review" }), { after: 2600 });
    },
  },
  publish: {
    from: "/templates/workouts",
    async play(film, page) {
      const dialog = page.getByRole("dialog");
      film.step();
      await wait(700);
      await film.press(page.getByRole("button", { name: /Use for client/ }).nth(1), { after: 800 });
      film.step();
      await film.press(dialog.getByRole("combobox"), { after: 700 });
      await film.press(page.getByRole("option", { name: /Siddharth Jain/ }), { dx: 0.3, after: 600 });
      await film.press(dialog.getByRole("button", { name: "Open draft" }), { after: 300 });
      const sets = page.getByLabel(/^Sets for /).first();
      await sets.waitFor();
      await wait(1100);
      film.step();
      await film.press(sets, { after: 200 });
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("4", { delay: 60 });
      await page.keyboard.press("Tab");
      await wait(1500);
      film.step();
      await film.press(page.getByRole("button", { name: "Publish & schedule" }), { after: 1100 });
      await film.over(dialog.getByText("Up to 4 weeks ahead."), { dx: 1.2, pause: 500 });
      await film.press(dialog.getByText("Start today"), { dx: 1.2, after: 900 });
      await film.press(dialog.getByRole("button", { name: /^(Publish|Start|Schedule)/ }).last(), { after: 700 });
      film.step();
      await wait(2800);
    },
  },
  template: {
    from: "/templates/workouts",
    async play(film, page) {
      film.step();
      await wait(700);
      await film.press(page.getByRole("button", { name: /New template/ }), { after: 300 });
      await page.getByLabel("Template name").waitFor();
      await wait(900);
      film.step();
      await film.type(page.getByLabel("Template name"), "Busy week");
      film.step();
      for (const [search, name] of [
        ["goblet squat", /^Add .*Goblet Squat/],
        ["dumbbell bench press", /^Add Dumbbell Bench Press,/],
      ]) {
        const box = page.getByLabel("Search exercises");
        await film.press(box, { dx: 0.4, after: 80 });
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.type(search, { delay: 34 });
        await wait(750);
        await film.press(page.getByRole("button", { name }).first(), { after: 700 });
      }
      film.step();
      for (const [field, value] of [
        ["Sets", "4"],
        ["Reps", "8"],
      ]) {
        await film.press(page.getByLabel(new RegExp(`^${field} for `)).first(), { after: 120 });
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.type(value, { delay: 60 });
        await page.keyboard.press("Tab");
        await wait(500);
      }
      await wait(400);
      film.step();
      await film.press(page.getByRole("button", { name: "Save template" }), { after: 2400 });
    },
  },
};

async function token() {
  const res = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: EMAIL, password: PASSWORD }),
  });
  const body = await res.json();
  if (!body.data?.token) throw new Error(`demo sign-in failed: ${res.status}`);
  return body.data.token;
}

async function film(browser, id, session) {
  const { from, play } = CLIPS[id];
  const context = await browser.newContext({ viewport: SIZE });
  await context.addInitScript(
    ([key, email]) => {
      sessionStorage.setItem("fitbud.trainer.accessToken", key);
      sessionStorage.setItem("fitbud.trainer.email", email);
      localStorage.setItem("fitbud.tour", "seen");
    },
    [session, EMAIL],
  );
  await context.addInitScript(drawPointer);
  // The film shows the address a real invite has, not the local one.
  await context.route(
    (url) => url.origin === new URL(WEB).origin && url.pathname.startsWith("/api/"),
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch();
      const body = (await response.text()).replaceAll("http://localhost:8787/i/", "https://app.thefitbud.com/i/");
      await route.fulfill({ response, body });
    },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(`${WEB}${from}`);
  await page.waitForLoadState("networkidle");
  await wait(900);

  const work = mkdtempSync(path.join(tmpdir(), `film-${id}-`));
  const frames = [];
  const cdp = await context.newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = path.join(work, `${String(frames.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, at: metadata.timestamp });
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  const run = new Film(page);
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 94, everyNthFrame: 1 });
  while (frames.length === 0) await wait(20);
  run.from = performance.now();
  const began = frames[0].at;
  let failure = null;
  try {
    await play(run, page);
  } catch (error) {
    failure = error;
    await page.screenshot({ path: path.join(tmpdir(), `film-${id}-failed.png`) });
  }
  const seconds = (performance.now() - run.from) / 1000;
  await cdp.send("Page.stopScreencast");
  await context.close();
  if (failure) {
    rmSync(work, { recursive: true });
    throw failure;
  }

  // A frame only comes when something moved, so each one stays until the next.
  const list = frames.map(({ file, at }, index) => {
    const until = frames[index + 1]?.at ?? began + seconds;
    return `file '${file}'\nduration ${Math.max(0.001, until - at).toFixed(4)}`;
  });
  list.push(`file '${frames.at(-1).file}'`);
  writeFileSync(path.join(work, "list.txt"), list.join("\n"));
  const mp4 = path.join(OUT, `${id}.mp4`);
  const poster = path.join(OUT, `${id}.webp`);
  const ffmpeg = (...args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
  ffmpeg("-f", "concat", "-safe", "0", "-i", path.join(work, "list.txt"), "-vf", `fps=${FPS},scale=${SIZE.width}:${SIZE.height}:flags=lanczos,format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-tune", "animation", "-movflags", "+faststart", "-t", seconds.toFixed(2), mp4);
  // The still: just into the second step, once its page has loaded.
  ffmpeg("-ss", String(run.marks[1] + 0.8), "-i", mp4, "-frames:v", "1", "-c:v", "libwebp", "-quality", "82", poster);
  rmSync(work, { recursive: true });

  const times = JSON.parse(readFileSync(TIMES, "utf8"));
  const round = (value) => Math.round(value * 10) / 10;
  times[id] = { seconds: round(seconds), marks: run.marks.map((mark) => round(Math.max(0, mark))) };
  const lines = Object.entries(times).map(
    ([key, { seconds: long, marks }]) => `  "${key}": { "seconds": ${long}, "marks": [${marks.join(", ")}] }`,
  );
  writeFileSync(TIMES, `{\n${lines.join(",\n")}\n}\n`);
  console.log(`${id}: ${round(seconds)} s, ${frames.length} frames, steps at ${times[id].marks.join(", ")}`);
}

const wanted = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const session = await token();
let failed = false;
for (const id of wanted.length ? wanted : Object.keys(CLIPS)) {
  try {
    await film(browser, id, session);
  } catch (error) {
    failed = true;
    console.error(`${id} failed: ${error.message.split("\n").slice(0, 4).join(" ")}`);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
