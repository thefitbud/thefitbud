/**
 * W13-9: Progress with a grouped metric rail, KPI row and v3 chart
 * (frames W-160 and W-160 iPad) on the demo seed.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { signIn } from "./support/session";
import { brokenImageCount } from "./helpers/images-settled";

const OUT = path.resolve("qa-captures/w13-9");
const OUT_18 = path.resolve("qa-captures/w13-18");
const ROHAN = "c422296e-ed7b-4196-a2b4-647096af3002";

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

async function shot(page: Page, name: string, dir = OUT) {
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name), fullPage: false });
  const locked = await windowLocked(page);
  expect.soft(locked.windowScrolls, name).toBe(false);
  expect.soft(locked.mainOverflow, name).toBe("auto");
  const problems = await textProblems(page);
  expect.soft(problems.broken, name).toBe(0);
  expect.soft(problems.small, name).toEqual([]);
  expect.soft(problems.clip, name).toEqual([]);
}

/** iPad widths: every control on the page is at least 44x44 by its own box (labels count for their inputs). */
async function undersizedTargets(page: Page) {
  return page.locator("main.main").evaluate((node) => {
    const selectors = [
      "button",
      "a[href]",
      "[role='button']",
      "[role='radio']",
      "[role='tab']",
      "input[type='checkbox']",
      "select",
    ].join(",");
    const bad: string[] = [];
    for (const el of Array.from(node.querySelectorAll(selectors))) {
      // A link stretched over its table row is tapped anywhere on the row.
      const stretched = window.getComputedStyle(el, "::after").position === "absolute";
      const target = el.matches("input[type='checkbox']")
        ? (el.closest("label") ?? el)
        : stretched
          ? (el.closest("tr") ?? el)
          : el;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (el.closest(".sr-only")) continue;
      if (rect.width + 0.5 < 44 || rect.height + 0.5 < 44) {
        bad.push(
          `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(rect.width)}x${Math.round(rect.height)}`,
        );
      }
    }
    return bad;
  });
}

async function openProgress(page: Page) {
  await page.goto(`/clients/${ROHAN}/progress`);
  await expect(page.getByTestId("screen-TW-18")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("pg-kpis")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("pg-chart-svg").first()).toBeVisible();
  await expect(page.locator(".pg-skel")).toHaveCount(0);
}

test.describe("W13-9 progress", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("selecting a rail metric changes the chart; the range control and the KPI row work", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openProgress(page);
    const rail = page.getByRole("complementary", { name: "Metrics" });
    await expect(rail.getByText("Body", { exact: true })).toBeVisible();
    await expect(rail.getByRole("tab", { name: /Weight/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: "Weight", level: 2 })).toBeVisible();
    await expect(page.locator("main.main")).not.toContainText(/\d\s?%/);

    // Tooltip on hover: a value and a date like "Wed 21 Oct".
    const box = (await page.getByTestId("pg-chart-svg").boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await expect(page.getByTestId("pg-tooltip")).toContainText(
      /(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}/,
    );

    // Another metric in the rail: the heading and the chart change.
    const other = rail.getByRole("tab").filter({ hasNotText: /Weight|No entries/ }).first();
    await other.click();
    await expect(other).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { level: 2 }).first()).not.toHaveText("Weight");
    await expect(page.getByTestId("pg-chart-svg").first()).toBeVisible();

    // Range control: 4 wk, 6 mo, All, 12 wk.
    for (const name of ["4 wk", "6 mo", "All", "12 wk"]) {
      await page.getByRole("radio", { name }).click();
      await expect(page.getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
      await expect(page.locator(".pg-skel")).toHaveCount(0, { timeout: 20_000 });
    }
  });

  test("iPad widths: targets are at least 44 px and nothing scrolls sideways", async ({
    page,
  }) => {
    for (const [w, h] of [
      [1180, 820],
      [1024, 1366],
    ] as Array<[number, number]>) {
      await page.setViewportSize({ width: w, height: h });
      await openProgress(page);
      expect(await undersizedTargets(page), `${w}x${h}`).toEqual([]);
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      );
      expect(sideways, `${w}x${h}`).toBe(false);
    }
  });

  test("Exercise history: the Chart value toggle is styled, selectable and 44 px at iPad widths", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const sizes: Array<[number, number]> = [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ];
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await openProgress(page);
      const rail = page.getByRole("complementary", { name: "Metrics" });
      // "Workouts done" is its own view of weeks, with nothing to switch (D-WEB-25).
      await rail.getByRole("tab", { name: /Workouts done/ }).click();
      await expect(page.getByRole("heading", { name: "Workouts done", level: 2 })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByRole("radiogroup", { name: "Chart value" })).toHaveCount(0);
      if (w < 1440) expect(await undersizedTargets(page), `${w}x${h} workouts`).toEqual([]);
      await shot(page, `W-160-strength-workouts-${w}x${h}.png`);
      for (const [tab, file] of [["Exercise history", "exercise"]] as const) {
        await rail.getByRole("tab", { name: new RegExp(tab) }).click();
        await expect(page.getByRole("heading", { name: "Exercise history", level: 2 })).toBeVisible({
          timeout: 30_000,
        });
        await expect(page.locator(".pg-skel")).toHaveCount(0, { timeout: 30_000 });
        const group = page.getByRole("radiogroup", { name: "Chart value" });
        await expect(group).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId("pg-chart-svg").first()).toBeVisible();
        const top = group.getByRole("radio", { name: "Top set" });
        const total = group.getByRole("radio", { name: /^Total reps/ });
        await top.click();
        await expect(top).toHaveAttribute("aria-checked", "true");
        await expect(top).toHaveClass(/is-on/);
        // The dark mark belongs to the switch and slides to the choice (D-WEB-45).
        await expect
          .poll(() =>
            top.evaluate((el) => {
              const box = el.parentElement!;
              const mark = getComputedStyle(box, "::before");
              const x = new DOMMatrix(mark.transform).m41;
              return {
                filled: mark.backgroundColor !== "rgba(0, 0, 0, 0)",
                onChoice:
                  Math.abs(x - (el as HTMLElement).offsetLeft) < 1 &&
                  Math.abs(parseFloat(mark.width) - (el as HTMLElement).offsetWidth) < 1,
              };
            }),
          )
          .toEqual({ filled: true, onChoice: true });
        if (w < 1440) {
          for (const radio of [top, total]) {
            const box = (await radio.boundingBox())!;
            expect(box.height + 0.5, `${w}x${h} ${tab}`).toBeGreaterThanOrEqual(44);
            expect(box.width + 0.5, `${w}x${h} ${tab}`).toBeGreaterThanOrEqual(44);
          }
          expect(await undersizedTargets(page), `${w}x${h} ${tab}`).toEqual([]);
        }
        await shot(page, `W-160-strength-${file}-${w}x${h}.png`);
        await total.click();
        await expect(total).toHaveAttribute("aria-checked", "true");
        await expect(top).toHaveAttribute("aria-checked", "false");
      }
    }
  });

  test("captures W-160 at the three sizes", async ({ page }) => {
    test.setTimeout(180_000);
    const sizes: Array<[number, number]> = [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ];
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await openProgress(page);
      await shot(page, `W-160-progress-${w}x${h}.png`);
    }
  });

  // W13-18: the rail follows the selected range like the KPI row; scope line under the row.
  test("W13-18: rail and KPI agree at every range, with a scope line; captures", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const sizes: Array<[number, number]> = [
      [1440, 900],
      [1180, 820],
      [1024, 1366],
    ];
    const scopes: Array<[string, string]> = [
      ["4 wk", "last 4 weeks"],
      ["12 wk", "last 12 weeks"],
      ["6 mo", "last 6 months"],
      ["All", "all time"],
    ];
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await openProgress(page);
      const rail = page.getByRole("complementary", { name: "Metrics" });
      for (const [radio, scope] of scopes) {
        await page.getByRole("radio", { name: radio, exact: true }).click();
        // The range is said once, on top of the list.
        await expect(rail.getByTestId("pg-rail-scope")).toHaveText(scope, {
          timeout: 30_000,
        });
        await expect(page.locator(".pg-skel")).toHaveCount(0, { timeout: 30_000 });
        // Both sides settle on the new range at their own pace: compare once they agree.
        const num = (text: string | null) => (text ?? "").replace(/[^−+\d.]/g, "");
        const railWeight = rail.getByRole("tab", { name: /Weight/ });
        await expect
          .poll(
            async () => {
              const change = page.getByTestId("pg-kpi-change");
              const railChange = railWeight.locator(".pg-rail-change");
              if (!(await change.count()) || !(await railChange.count())) return "n/a";
              return (
                num(await railChange.textContent()) ===
                num(await change.locator(".pg-kpi-v").textContent())
              );
            },
            { message: `${w}x${h} ${radio}: weight change`, timeout: 15_000 },
          )
          .not.toBe(false);
        if (radio === "12 wk") {
          await shot(page, `W-160-progress-${w}x${h}.png`, OUT_18);
        }
      }
      await page.getByRole("radio", { name: "12 wk", exact: true }).click();
      // The rail's count and the view's own count are the same.
      const done = rail.getByRole("tab", { name: /Workouts done/ });
      await done.click();
      await expect(page.getByRole("heading", { name: "Workouts done", level: 2 })).toBeVisible({
        timeout: 30_000,
      });
      // The list keeps the last range's numbers until the new ones are in.
      await expect
        .poll(
          async () => {
            const count = (await done.locator(".pg-rail-value").textContent()) ?? "";
            const view = (await page.locator("#pg-panel .pg-subtitle").textContent()) ?? "";
            return /^\d+ of \d+$/.test(count) && view.startsWith(`${count} `);
          },
          { message: `${w}x${h}: workouts done`, timeout: 15_000 },
        )
        .toBe(true);
      await expect(page.locator(".pg-skel")).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator("main.main")).not.toContainText("w/c");
      await shot(page, `W-160-strength-workouts-${w}x${h}.png`, OUT_18);
    }
  });
});
