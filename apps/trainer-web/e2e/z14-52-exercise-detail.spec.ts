/**
 * Z14-52: exercise detail page at /library/exercises/:id and the builder side panel (approved mock,
 * Firoz, 28 Nov 2026: no credit line, D-W14-53). Captures at 1440x900, 1180x820 and 1024x1366 with
 * the W13 text checks. Needs the drawings in the local bucket (global setup uploads them).
 */
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { API, apiToken, signIn } from "./support/session";
import { brokenImageCount } from "./helpers/images-settled";

const OUT = path.resolve("qa-captures/z14-52");
const GOBLET = "Dumbbell Goblet Squat";
const OWN_NAME = "Z14-52 Knee-friendly box squat";

const SIZES: Array<[number, number]> = [
  [1440, 900],
  [1180, 820],
  [1024, 1366],
];

type Item = {
  id: string;
  name: string;
  ownership: "global" | "trainer";
  thumbnailUrl?: string | null;
};
type Template = { id: string; title: string; ownership: string };

function unwrap<T>(json: { data?: T } & T): T {
  return (json.data ?? json) as T;
}

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = await apiToken();
  const res = await fetch(`${API}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(method === "POST" ? { "Idempotency-Key": randomUUID() } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(res.ok, `${method} ${url} ${res.status}`).toBeTruthy();
  if (res.status === 204) return undefined as T;
  return unwrap<T>(await res.json());
}

async function ownTemplate(prefer: string): Promise<Template> {
  const page = await api<{ items: Template[] }>("GET", "/templates?limit=50&templateType=workout");
  const own = page.items.filter((item) => item.ownership === "trainer");
  const pick = own.find((item) => item.title === prefer) ?? own[0];
  expect(pick, "a trainer-owned workout template").toBeTruthy();
  return pick!;
}

/** The W13 text checks. A lazy image below the fold has not started, so only visible ones count. */
async function textProblems(page: Page) {
  // Wait for images to settle first (Z14-55): a still-downloading thumbnail is not broken.
  const brokenImages = await brokenImageCount(page, 10_000, { visibleOnly: true });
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

async function drawingsLoaded(page: Page, scope: string) {
  await page.waitForFunction(
    (sel) => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>(`${sel} img`)];
      return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    },
    scope,
    { timeout: 30_000 },
  );
}

async function shot(page: Page, name: string) {
  await mkdir(OUT, { recursive: true });
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined)),
    ),
  );
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const problems = await textProblems(page);
  expect(problems.broken, `${name} broken images`).toBe(0);
  expect(problems.small, `${name} small text`).toEqual([]);
  expect(problems.clip, `${name} clipped text`).toEqual([]);
}

async function findByName(name: string): Promise<Item> {
  const page = await api<{ items: Item[] }>(
    "GET",
    `/libraries/exercises?q=${encodeURIComponent(name)}&limit=50`,
  );
  const hit = page.items.find((item) => item.name === name);
  expect(hit, `library exercise ${name}`).toBeTruthy();
  return hit!;
}

/** First FitBud exercise that has no drawing, scanning the library page by page. */
async function globalWithoutDrawing(): Promise<Item | null> {
  let cursor: string | null = null;
  for (let pageNo = 0; pageNo < 40; pageNo += 1) {
    const url: string = `/libraries/exercises?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const page: { items: Item[]; nextCursor?: string | null } = await api("GET", url);
    const hit = page.items.find((item) => item.ownership === "global" && !item.thumbnailUrl);
    if (hit) return hit;
    cursor = page.nextCursor ?? null;
    if (!cursor) return null;
  }
  return null;
}

const CREDIT = /CC BY|Everkinetic|wger|licen[cs]e|attribution|drawings? (by|from)/i;

test.describe("Z14-52 exercise detail", () => {
  let goblet: Item;
  let ownId = "";
  let noDrawing: Item;

  test.beforeAll(async () => {
    goblet = await findByName(GOBLET);
    const own = await api<{ id: string; name: string }>("POST", "/libraries/exercises", {
      name: OWN_NAME,
      instructions: "A box squat with a gentle depth for sore knees.",
      primaryMuscles: ["quads"],
      secondaryMuscles: ["glutes"],
      equipment: ["dumbbell"],
    });
    ownId = own.id;
    noDrawing = (await globalWithoutDrawing()) ?? {
      id: own.id,
      name: own.name,
      ownership: "trainer",
    };
  });

  test.afterAll(async () => {
    if (ownId) await api("DELETE", `/libraries/exercises/${ownId}`);
    // A failed Make my copy test must not leave its copy behind.
    const copies = await api<{ items: Item[] }>(
      "GET",
      `/libraries/exercises?q=${encodeURIComponent(`${GOBLET} (mine)`)}&limit=50`,
    );
    for (const copy of copies.items) {
      if (copy.ownership === "trainer" && copy.name === `${GOBLET} (mine)`) {
        await api("DELETE", `/libraries/exercises/${copy.id}`);
      }
    }
  });

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("a Library row opens the page, a related link navigates, no credit line anywhere", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/templates/libraries/exercises");
    await page.getByPlaceholder("Search exercises").fill(GOBLET);
    const row = page.locator(".libraries-table tbody tr", { hasText: GOBLET }).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/library/exercises/${goblet.id}$`));
    await expect(page.getByRole("heading", { level: 1, name: GOBLET })).toBeVisible({
      timeout: 20_000,
    });
    // One way back, to the list the trainer came from (D-WEB-25).
    const back = page.locator("main.main").getByRole("link", { name: "Exercises", exact: true });
    await expect(back).toHaveCount(1);
    await expect(back).toHaveAttribute("href", "/templates/libraries/exercises");

    await drawingsLoaded(page, "[data-testid=exercise-detail-drawings]");
    await expect(page.getByText("Start", { exact: true })).toBeVisible();
    await expect(page.getByText("End", { exact: true })).toBeVisible();
    const about = page.locator("section.exd-card", {
      has: page.getByRole("heading", { name: "About", exact: true }),
    });
    await expect(about).toContainText("A compound strength exercise using dumbbells");
    await expect(page.getByRole("heading", { name: "How to do it" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
    await expect(page.getByText("Main muscle")).toBeVisible();

    const main = page.locator("main.main");
    const text = (await main.innerText()) ?? "";
    expect(text).not.toMatch(CREDIT);
    expect(text).not.toMatch(/[a-z]+_[a-z]+/);
    expect(text).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-/);

    // Related rows are 44 px links that open that exercise's page.
    const rel = page.getByTestId("exercise-detail-related");
    await expect(rel).toBeVisible();
    const relLink = rel.getByRole("link").first();
    expect((await relLink.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const thumb = relLink.locator(".lib-thumb");
    const box = await thumb.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(40);
    const relName = ((await relLink.innerText()) ?? "").trim();
    await relLink.click();
    await expect(page).toHaveURL(/\/library\/exercises\/[0-9a-f-]{36}$/);
    await expect(page).not.toHaveURL(new RegExp(goblet.id));
    await expect(page.getByRole("heading", { level: 1, name: relName })).toBeVisible({
      timeout: 20_000,
    });
  });

  test("keyboard: the back link and related rows take focus with a visible ring", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/library/exercises/${goblet.id}`);
    await expect(page.getByRole("heading", { level: 1, name: GOBLET })).toBeVisible({
      timeout: 20_000,
    });
    const back = page.getByRole("link", { name: "Exercises", exact: true }).last();
    // A ring is drawn as an outline or as a shadow; either has to be there.
    const hasRing = (el: Element) => {
      const cs = getComputedStyle(el);
      return cs.boxShadow !== "none" || (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2);
    };
    await back.focus();
    expect(await back.evaluate(hasRing)).toBe(true);
    const rel = page.getByTestId("exercise-detail-related").getByRole("link").first();
    await rel.focus();
    expect(await rel.evaluate(hasRing)).toBe(true);
    await back.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/templates\/libraries\/exercises$/);
  });

  test("the rail drops under the main column at 1180 and the two-column parts stack below 720", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/library/exercises/${goblet.id}`);
    const rail = page.locator(".exd-rail");
    const mainCol = page.locator(".exd-body > .exd-col").first();
    await expect(rail).toBeVisible({ timeout: 20_000 });
    const wide = { r: await rail.boundingBox(), m: await mainCol.boundingBox() };
    expect(wide.r!.x).toBeGreaterThan(wide.m!.x + wide.m!.width - 2);
    expect(Math.round(wide.r!.width)).toBe(360);

    await page.setViewportSize({ width: 1180, height: 820 });
    const narrow = { r: await rail.boundingBox(), m: await mainCol.boundingBox() };
    expect(narrow.r!.y).toBeGreaterThanOrEqual(narrow.m!.y + narrow.m!.height - 2);

    await page.setViewportSize({ width: 600, height: 900 });
    const frames = page.locator(".exd-frames figure");
    const a = await frames.nth(0).boundingBox();
    const b = await frames.nth(1).boundingBox();
    expect(b!.y).toBeGreaterThan(a!.y + a!.height - 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("an exercise without a drawing shows the dumbbell tile, not an empty space", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/library/exercises/${noDrawing.id}`);
    await expect(page.getByRole("heading", { level: 1, name: noDrawing.name })).toBeVisible({
      timeout: 20_000,
    });
    const tile = page.getByTestId("exercise-detail-no-drawing");
    await expect(tile).toContainText("No drawing for this exercise yet");
    await expect(tile.locator("svg")).toHaveCount(1);
    expect(await tile.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
    await expect(page.getByTestId("exercise-detail-drawings").locator("img")).toHaveCount(0);
  });

  test("a trainer's own exercise shows You and Edit, which opens the edit form and returns", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/library/exercises/${ownId}`);
    await expect(page.getByRole("heading", { level: 1, name: OWN_NAME })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("exercise-detail-chips")).toContainText("You");
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Edit exercise" });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByLabel("Name")).toHaveValue(OWN_NAME);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page).toHaveURL(new RegExp(`/library/exercises/${ownId}$`));

    // FitBud exercises stay read-only.
    await page.goto(`/library/exercises/${goblet.id}`);
    await expect(page.getByRole("heading", { level: 1, name: GOBLET })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  });

  test("Make my copy opens the copy's page, and Archive returns to the Library list with its notice", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/library/exercises/${goblet.id}`);
    await expect(page.getByRole("heading", { level: 1, name: GOBLET })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("button", { name: "Archive", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Make my copy", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: `${GOBLET} (mine)` })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page).not.toHaveURL(new RegExp(`/library/exercises/${goblet.id}$`));
    await expect(page.getByTestId("exercise-detail-chips")).toContainText("You");
    await expect(page.getByRole("status").filter({ hasText: "Duplicated to mine." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Make my copy", exact: true })).toHaveCount(0);
    // The shell treats the page as Library.
    await expect(page.getByTestId("nav-library")).toHaveAttribute("aria-current", "page");

    // Archive asks first; Cancel keeps the page, confirming returns to Library > Exercises.
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: "Archive exercise?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toHaveCount(0);
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Archive exercise?" })
      .getByRole("button", { name: "Archive", exact: true })
      .click();
    await expect(page).toHaveURL(/\/templates\/libraries\/exercises$/, { timeout: 20_000 });
    await expect(page.getByRole("status").filter({ hasText: "Archived." })).toBeVisible();
  });

  test("not found and a failed load use friendly copy", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/library/exercises/${randomUUID()}`);
    await expect(page.getByText("This exercise isn't in your library")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("link", { name: "Back to exercises" })).toBeVisible();

    await page.route("**/libraries/exercises/**", (route) =>
      route.fulfill({
        status: 500,
        contentType: "text/plain",
        body: "D1_ERROR boom",
      }),
    );
    await page.goto(`/library/exercises/${goblet.id}`);
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 20_000 });
    await expect(alert).toContainText("Try again");
    await expect(alert).not.toContainText(/D1_ERROR|500|INTERNAL|boom/);
  });

  test("builder: the info button opens the panel, Esc closes it and returns focus, edits stay", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const workout = await ownTemplate("Demo strength block");
    await page.goto(`/templates/workouts/${workout.id}/edit`);
    await expect(page.getByTestId("session-board")).toBeVisible({ timeout: 30_000 });
    const before = await page.getByTestId("exercise-row").count();
    await page.getByPlaceholder("Search exercises").fill(GOBLET);
    const info = page.getByRole("button", { name: `Details for ${GOBLET}`, exact: true });
    await expect(info).toBeVisible({ timeout: 20_000 });
    expect((await info.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await info.click();
    const panel = page.getByRole("dialog", { name: GOBLET });
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("exercise-detail-body")).toBeVisible({ timeout: 20_000 });
    await expect(panel.getByRole("link", { name: /Open full page/ })).toHaveAttribute(
      "href",
      `/library/exercises/${goblet.id}`,
    );
    expect(await panel.innerText()).not.toMatch(CREDIT);

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(info).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/templates/workouts/${workout.id}`));
    expect(await page.getByTestId("exercise-row").count()).toBe(before);

    await info.click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Close panel" }).click();
    await expect(panel).toHaveCount(0);
    await expect(info).toBeFocused();
  });

  test("captures every target at three sizes", async ({ page }) => {
    test.setTimeout(300_000);
    const workout = await ownTemplate("Demo strength block");
    for (const [width, height] of SIZES) {
      const size = `${width}x${height}`;
      await page.setViewportSize({ width, height });

      await page.goto(`/library/exercises/${goblet.id}`);
      await expect(page.getByRole("heading", { level: 1, name: GOBLET })).toBeVisible({
        timeout: 20_000,
      });
      await drawingsLoaded(page, "[data-testid=exercise-detail-drawings]");
      await shot(page, `goblet-squat-${size}.png`);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await shot(page, `goblet-squat-lower-${size}.png`);

      await page.goto(`/library/exercises/${noDrawing.id}`);
      await expect(page.getByTestId("exercise-detail-no-drawing")).toBeVisible({ timeout: 20_000 });
      await shot(page, `no-drawing-${size}.png`);

      await page.goto(`/library/exercises/${ownId}`);
      await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await shot(page, `own-exercise-${size}.png`);

      await page.goto(`/templates/workouts/${workout.id}/edit`);
      await expect(page.getByTestId("session-board")).toBeVisible({ timeout: 30_000 });
      if (width < 1280) {
        await page.getByRole("button", { name: "Add exercise" }).click();
      }
      await page.getByPlaceholder("Search exercises").fill(GOBLET);
      const info = page.getByRole("button", { name: `Details for ${GOBLET}`, exact: true });
      await expect(info).toBeVisible({ timeout: 20_000 });
      await info.click();
      const panel = page.getByRole("dialog", { name: GOBLET });
      await expect(panel.getByTestId("exercise-detail-body")).toBeVisible({ timeout: 20_000 });
      await drawingsLoaded(page, "[data-testid=exercise-detail-panel]");
      await shot(page, `builder-panel-${size}.png`);
    }
  });
});
