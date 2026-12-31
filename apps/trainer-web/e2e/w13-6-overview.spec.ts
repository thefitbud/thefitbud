import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { API, apiToken, signIn } from "./support/session";
import { brokenImageCount } from "./helpers/images-settled";

const OUT = path.resolve("qa-captures/w13-21");

async function windowLocked(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("main.main");
    const doc = document.documentElement;
    const mainStyle = main ? getComputedStyle(main) : null;
    return {
      windowScrolls: doc.scrollHeight > doc.clientHeight + 1,
      mainOverflow: mainStyle?.overflowY ?? "missing",
    };
  });
}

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

type Size = { w: number; h: number };
const SIZES: Size[] = [
  { w: 1440, h: 900 },
  { w: 1180, h: 820 },
  { w: 1024, h: 1366 },
];

async function shot(page: Page, name: string, size: Size) {
  await mkdir(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${size.w}x${size.h}.png`),
    fullPage: false,
  });
  const locked = await windowLocked(page);
  expect.soft(locked.windowScrolls, name).toBe(false);
  expect.soft(locked.mainOverflow, name).toBe("auto");
  const problems = await textProblems(page);
  expect.soft(problems.broken, name).toBe(0);
  expect.soft(problems.small, `${name} ${size.w}`).toEqual([]);
  expect.soft(problems.clip, `${name} ${size.w}`).toEqual([]);
}


type Client = { relationshipId: string | null; traineeDisplayName: string; endedAt?: string | null };

async function clientsList() {
  const token = await apiToken();
  const res = await fetch(`${API}/clients?limit=100`, { headers: { Authorization: `Bearer ${token}` } });
  return ((await res.json()) as { data: { items: Client[] } }).data.items;
}

async function ridOf(name: string) {
  const c = (await clientsList()).find((x) => x.traineeDisplayName.startsWith(name));
  return c!.relationshipId!;
}

/** A client that has at least `min` unresolved exceptions right now (other specs may have resolved the seeded ones). */
async function clientWithOpen(min: number) {
  const token = await apiToken();
  for (const c of await clientsList()) {
    if (!c.relationshipId || c.endedAt) continue;
    const res = await fetch(`${API}/exceptions/relationships/${c.relationshipId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) continue;
    const items = ((await res.json()) as { data: { items: Array<{ id: string; status: string }> } }).data.items;
    const open = items.filter((i) => i.status !== "resolved");
    if (open.length >= min) {
      return { rid: c.relationshipId, first: c.traineeDisplayName.split(" ")[0]!, open };
    }
  }
  throw new Error("no client with enough open exceptions");
}

/** Overview fully loaded: header name, week strip and weight card all settled. */
async function overviewLoaded(page: Page) {
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^Loading/)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator(".overview-page .fc").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[class*=skel]")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(800);
}

async function modalLoaded(page: Page) {
  const panel = page.getByTestId("screen-TW-05");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.locator(".sp-name")).not.toHaveText(/^(Client|)$/, { timeout: 20_000 });
  await expect(panel.locator(".sp-title")).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText("Loading")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(500);
  return panel;
}

test.describe("W13-6 Client Overview and review panel", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("Review opens the list-mode panel; Esc closes and focus returns", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { rid, first } = await clientWithOpen(2);
    await page.goto(`/clients/${rid}`);
    await overviewLoaded(page);
    const review = page.getByTestId("ov-attention").getByRole("button", { name: "Review" });
    await review.click();
    const panel = await modalLoaded(page);
    // D-WEB-41: the one side panel, floating beside the page from 640 px up.
    await expect(panel).toHaveAttribute("aria-modal", "false");
    const box = await panel.boundingBox();
    expect(Math.round(box!.width)).toBe(580);
    await expect(panel.getByRole("group", { name: "Items for this client" }).getByText(/^1 of \d+$/)).toBeVisible();
    // W13-13 (D-W13-21): the app layout; the name links to the client page.
    await expect(panel.getByTestId("panel-client-link")).toContainText(first);
    await expect(panel.getByRole("button", { name: /more actions/i })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /^resolve…?$/i })).toBeVisible();
    // The first item may already be noted by another spec: Noted, keep open
    // or the noted state line, never both.
    const noted = panel.getByRole("button", { name: /^noted, keep open$/i });
    const notedState = panel.getByTestId("panel-noted-state");
    await expect(noted.or(notedState)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("screen-TW-05")).toHaveCount(0);
    await expect(review).toBeFocused();
  });

  test("?exception= opens the panel; the page stays usable; X and browser back close it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { rid, open: openItems } = await clientWithOpen(2);
    const open = openItems[0]!;
    await page.goto(`/clients/${rid}?exception=${open.id}`);
    const panel = await modalLoaded(page);
    await expect(panel).toHaveAttribute("aria-modal", "false");
    await expect(panel.getByRole("group", { name: "Items for this client" }).getByText(/^\d+ of \d+$/)).toBeVisible();
    // D-WEB-41: no backdrop, so a click on the page behind leaves the panel open.
    await page.locator("main.main h1").first().click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByTestId("screen-TW-05")).toHaveCount(0);

    await page.goto(`/clients/${rid}`);
    await overviewLoaded(page);
    await page.getByTestId("ov-attention").getByRole("button", { name: "Review" }).click();
    await modalLoaded(page);
    await page.goBack();
    await expect(page.getByTestId("screen-TW-05")).toHaveCount(0);
  });

  test("captures every frame at three widths", async ({ page }) => {
    test.setTimeout(420_000);
    const clients = await clientsList();
    const rohan = await ridOf("Rohan");
    const kavya = clients.find((c) => c.traineeDisplayName.startsWith("Kavya"))!.relationshipId!;

    for (const size of SIZES) {
      await page.setViewportSize({ width: size.w, height: size.h });

      console.log("STEP W-03 overview");
      await page.goto(`/clients/${rohan}`);
      await overviewLoaded(page);
      await shot(page, "W-03-client-overview", size);
      // Same page scrolled inside .main so the rail is in view (the window itself never scrolls).
      await page.evaluate(() => {
        const side = document.querySelector(".fc-cols > aside");
        const main = document.querySelector("main.main");
        if (!side || !main) return;
        const delta = side.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom;
        main.scrollTop += delta + 16;
      });
      await page.waitForTimeout(300);
      await shot(page, "W-03-client-overview-rail", size);
      await page.evaluate(() => document.querySelector("main.main")?.scrollTo(0, 0));
      if (size.w <= 1180) {
        // Targets are measured on the element's own box (iPad widths), not a pseudo-element.
        const small = await page.evaluate(() => {
          const out: string[] = [];
          document
            .querySelectorAll(".overview-page .fc-link, .overview-page button:not(.sr-only)")
            .forEach((el) => {
              const b = el.getBoundingClientRect();
              if (b.width === 0 || b.height === 0) return;
              if (b.height < 43.5 || b.width < 43.5) {
                out.push(`${el.className}:${Math.round(b.width)}x${Math.round(b.height)}`);
              }
            });
          return out;
        });
        expect.soft(small, `44 px targets at ${size.w}`).toEqual([]);
      }

      // Layout: the rail sits below the main column up to 1100, beside it above that (D-WEB-25).
      const geo = await page.evaluate(() => {
        const main = document.querySelector(".fc-cols > :first-child")!.getBoundingClientRect();
        const side = document.querySelector(".fc-cols > aside")!.getBoundingClientRect();
        const kids = Array.from(document.querySelectorAll(".fc-cols > aside > *")).map((e) => e.getBoundingClientRect());
        return { main: { l: main.left, r: main.right, b: main.bottom, w: main.width }, side: { l: side.left, t: side.top, w: side.width }, w0: kids[0], lastLeft: Math.max(...kids.map((k) => k.left)) };
      });
      if (size.w <= 1100) {
        expect(geo.side.t, `rail below main at ${size.w}`).toBeGreaterThanOrEqual(geo.main.b - 1);
        expect(geo.main.w, `main full width at ${size.w}`).toBeGreaterThan(size.w * 0.85);
        // Each column holds as many cards as fit its height, so the second may sit under the first.
        expect(geo.lastLeft, `rail two columns at ${size.w}`).toBeGreaterThan(geo.w0.right - 1);
      } else {
        expect(geo.side.l, `rail beside main at ${size.w}`).toBeGreaterThanOrEqual(geo.main.r - 1);
      }

      console.log("STEP W-03x modal");
      await page.getByTestId("ov-attention").getByRole("button", { name: "Review" }).click();
      const panel = await modalLoaded(page);
      await shot(page, "W-03x-exception-modal", size);

      console.log("STEP W-03xc resolve form");
      // The pager is the only item navigation (W13-13): step to a missed
      // workout when the client has one.
      for (let k = 0; k < 10; k += 1) {
        if (await panel.locator(".sp-title").filter({ hasText: /Missed workout/i }).count()) break;
        const next = panel.getByRole("button", { name: "Next item" });
        if (!(await next.count()) || !(await next.isEnabled())) break;
        await next.click();
        await expect(panel.locator(".sp-title")).toBeVisible({ timeout: 15_000 });
      }
      await panel.getByRole("button", { name: /^resolve…?$/i }).click();
      await expect(panel.getByRole("button", { name: /^resolve item$/i })).toBeVisible();
      await shot(page, "W-03xc-modal-resolve-form", size);

      console.log("STEP W-03xd resolved, next item");
      await panel.getByRole("button", { name: /^talked to /i }).click();
      await panel.getByRole("button", { name: /^resolve item$/i }).click();
      await expect(page.getByTestId("exception-resolve-banner")).toBeVisible();
      await shot(page, "W-03xd-modal-resolved-next", size);
      await page.getByTestId("exception-resolve-banner").getByRole("button", { name: /^undo$/i }).click();
      await expect(page.getByTestId("exception-resolve-banner")).toBeHidden({ timeout: 15_000 });
      await page.keyboard.press("Escape");

      console.log("STEP ended client overview");
      await page.goto(`/clients/${kavya}`);
      await overviewLoaded(page);
      await shot(page, "W-03-ended-client-overview", size);
    }
  });
});
