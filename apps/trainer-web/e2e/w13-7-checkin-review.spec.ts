/**
 * W13-7, D-WEB-22: check-in review on the demo seed: two columns on a desk, one
 * below it, never clipped, one scroller, and a save bar that sticks under the form.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { signIn, waitingCheckin } from "./support/session";
import { brokenImageCount } from "./helpers/images-settled";

const OUT = path.resolve("qa-captures/w13-15");
const DEEPAK = "f2a64fdb-96ad-46f3-a95e-99151b4a25f1";
let checkin = "";

async function windowLocked(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("main.main");
    const doc = document.documentElement;
    const mainStyle = main ? getComputedStyle(main) : null;
    return {
      windowScrolls: doc.scrollHeight > doc.clientHeight + 1,
      dbg: `${doc.scrollHeight}/${doc.clientHeight}`,
      mainOverflow: mainStyle?.overflowY ?? "missing",
    };
  });
}

// Copied from e2e/w13-2-shell.spec.ts (D-W13-19): the check-web.mjs checks.
async function textProblems(page: Page) {
  // Wait for images to settle first (Z14-55): a still-downloading thumbnail is not broken.
  const brokenImages = await brokenImageCount(page);
  return page.evaluate((brokenImages) => {
    const small: string[] = [];
    const clip: string[] = [];
    const broken = brokenImages;
    document.querySelectorAll("body *").forEach((el) => {
      const text = [...el.childNodes]
        .filter((node) => node.nodeType === 3 && node.textContent?.trim())
        .map((node) => node.textContent?.trim() ?? "")
        .join(" ");
      if (!text) return;
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      if (el.closest(".sr-only")) return;
      const size = Number.parseFloat(cs.fontSize);
      if (size < 12 && !el.closest(".shell-kbd, .ui-kbd, kbd")) {
        small.push(`${size}:${text.slice(0, 24)}`);
      }
      if (el.matches("main.main, .shell-bell-popover, .shell-palette-results")) return;
      if (
        el.scrollWidth > el.clientWidth + 2 &&
        cs.overflow !== "visible" &&
        cs.overflowX !== "visible"
      ) {
        clip.push(text.slice(0, 40));
      }
    });
    return { small, clip, broken };
  }, brokenImages);
}

async function checks(page: Page, name: string) {
  const locked = await windowLocked(page);
  expect.soft(locked.windowScrolls, `${name} ${locked.dbg}`).toBe(false);
  expect.soft(locked.mainOverflow, name).toBe("auto");
  const problems = await textProblems(page);
  expect.soft(problems.broken, name).toBe(0);
  expect.soft(problems.small, name).toEqual([]);
  expect.soft(problems.clip, name).toEqual([]);
}

async function shot(page: Page, name: string) {
  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  await checks(page, name);
}

/** Open the seeded check-in for review and wait for its real data. */
async function openReview(page: Page) {
  await page.goto(`/clients/${DEEPAK}/check-ins/${checkin}?from=inbox`);
  await expect(page.getByTestId("screen-TW-20")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your review" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Loading review…")).toHaveCount(0);
  await expect(page.getByTestId("ckr-day")).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("W13-7 check-in review", () => {
  test.beforeAll(async () => {
    checkin = (await waitingCheckin(DEEPAK)).checkinId;
  });

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("captures the review at three sizes", async ({ page }) => {
    test.setTimeout(180_000);
    const sizes: Array<[string, number, number]> = [
      ["W-163-checkin-review", 1440, 900],
      ["W-163-checkin-review", 1180, 820],
      ["W-163-checkin-review", 1024, 1366],
    ];
    for (const [id, w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await openReview(page);
      await shot(page, `${id}-${w}x${h}.png`);
    }
  });

  test("the client's Check-ins tab still lists check-ins and links to the review", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    for (const [w, h] of [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`/clients/${DEEPAK}/check-ins`);
      await expect(page.getByTestId("screen-TW-19")).toBeVisible();
      const open = page.locator(`a[href*="/check-ins/${checkin}"]`).first();
      await expect(open).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(/Loading/)).toHaveCount(0);
      await page.waitForLoadState("networkidle");
      await shot(page, `client-checkins-tab-${w}x${h}.png`);
    }
    await page.locator(`a[href*="/check-ins/${checkin}"]`).first().click();
    await expect(page.getByRole("heading", { name: "Your review" })).toBeVisible();
  });

  test("two columns at 1440, card fully visible, window never scrolls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openReview(page);
    await expect(page.getByRole("heading", { name: "How the week went" })).toBeVisible();
    const answers = await page.getByTestId("checkin-answers-col").boundingBox();
    const card = await page.getByTestId("review-action-bar").boundingBox();
    expect(answers && card).toBeTruthy();
    expect(card!.x).toBeGreaterThan(answers!.x + answers!.width - 1);
    expect(card!.y).toBeGreaterThanOrEqual(0);
    await expect(
      page.getByRole("button", { name: "Save review" }),
    ).toBeInViewport();
    await checks(page, "1440");
  });

  test("below the desk width it is one column with the save bar under the form", async ({
    page,
  }) => {
    for (const [w, h] of [
      [1180, 820],
      [1024, 1366],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await openReview(page);
      const answers = (await page.getByTestId("checkin-answers-col").boundingBox())!;
      const card = (await page.getByTestId("review-action-bar").boundingBox())!;
      expect(card.y).toBeGreaterThan(answers.y + answers.height - 1);
      const save = page.getByRole("button", { name: /Save review/ });
      if ((await save.count()) === 0) continue; // already reviewed: no bar
      const bar = page.getByTestId("checkin-review-bar");
      // With only the top of the form in view, the bar is already on screen.
      await page.evaluate(() => {
        const m = document.querySelector("main.main")!;
        const form = document.querySelector("[data-testid=review-action-bar]")!;
        m.scrollTop += form.getBoundingClientRect().top - m.getBoundingClientRect().bottom + 240;
      });
      const barBox = (await bar.boundingBox())!;
      expect(barBox.y + barBox.height).toBeLessThanOrEqual(h + 1);
      expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // Every button is as wide as its words.
      const spilling = await bar
        .getByRole("button")
        .evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent));
      expect(spilling, `bar buttons at ${w}`).toEqual([]);
      // Scrolled to the end, the bar covers nothing of the form.
      await page.evaluate(() => {
        const m = document.querySelector("main.main")!;
        m.scrollTop = m.scrollHeight;
      });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
      const note = (await page.locator(".ckr-form").boundingBox())!;
      expect(note.y + note.height).toBeLessThanOrEqual((await bar.boundingBox())!.y + 9);
      await checks(page, `${w}`);
    }
  });

  test("the note-visibility checkbox is a 44 px row with a small box at every width", async ({
    page,
  }) => {
    const boxes: number[] = [];
    for (const [w, h] of [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await openReview(page);
      const cbx = page.getByRole("checkbox", { name: /can see this note$/ });
      if ((await cbx.count()) === 0) continue; // already reviewed: no note control
      const row = (await cbx.boundingBox())!;
      expect(row.height).toBeGreaterThanOrEqual(44);
      const glyph = (await cbx.locator("i").boundingBox())!;
      expect(glyph.width).toBeLessThanOrEqual(24);
      expect(glyph.height).toBeLessThanOrEqual(24);
      boxes.push(Math.round(glyph.width));
      await cbx.focus();
      await page.keyboard.press("Space");
      await expect(cbx).toHaveAttribute("aria-checked", "true");
    }
    expect(new Set(boxes).size).toBeLessThanOrEqual(1);
  });

  test("save a review: window stays put and the reviewed card is visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openReview(page);
    const save = page.getByRole("button", { name: "Save review" });
    if ((await save.count()) === 0) {
      await expect(page.getByText(/Reviewed by you/)).toBeVisible();
      return;
    }
    await page.getByLabel(/Note to/).fill("Good honest week. Keep step-ups.");
    await save.click();
    await expect(page.getByText(/Reviewed by you/)).toBeVisible({ timeout: 20_000 });
    const card = (await page.getByTestId("review-action-bar").boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(900);
    await checks(page, "saved");
  });
});
