/**
 * TWF-1: trainer web quick fixes. One spec per item group, on the demo seed.
 * Captures (1440x900) go to docs/qa/TWF-1/.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { signIn } from "./support/session";

const OUT = path.resolve("../../docs/qa/TWF-1");
const ROHAN = "c422296e-ed7b-4196-a2b4-647096af3002";

async function shot(page: Page, name: string) {
  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

test.describe("TWF-1 trainer web quick fixes", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
  });

  test("items 1-4: wordmark, no ⌘K hint, one search on /clients, aligned row buttons", async ({ page }) => {
    await page.goto("/");
    const brand = page.locator(".shell-brand");
    await expect(brand).toContainText("FitBud");
    await expect(page.locator(".shell-search")).toBeVisible();
    await expect(page.locator("kbd")).toHaveCount(0);
    await expect(page.getByText("⌘K")).toHaveCount(0);

    await page.goto("/clients");
    await expect(page.getByTestId("screen-TW-06")).toBeVisible();
    await expect(page.locator("[data-client-row]").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("searchbox")).toHaveCount(1);
    await expect(page.locator(".shell-search")).toHaveCount(0);

    // The one search box filters the list.
    const before = await page.locator("[data-client-row]").count();
    await page.getByRole("searchbox").fill("Rohan");
    await expect(page.locator("[data-client-row]")).toHaveCount(1, { timeout: 15_000 });
    expect(before).toBeGreaterThan(1);
    await page.getByRole("searchbox").fill("");
    await expect(page.locator("[data-client-row]")).not.toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator("[data-client-row]").first()).toBeVisible();
    await shot(page, "clients");

    // Every row button shares x-position and width.
    const boxes = await page
      .locator("[data-client-row] .client-row-cta")
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.x), w: Math.round(r.width) };
        }),
      );
    expect(boxes.length).toBeGreaterThan(1);
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
    expect(new Set(boxes.map((b) => b.w)).size).toBe(1);
  });

  test("item 5: no Remind in the client header; Activity keeps reminding", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    const header = page.getByTestId("screen-TW-09a");
    await expect(header).toBeVisible({ timeout: 30_000 });
    await expect(header.getByRole("link", { name: /^Remind$/ })).toHaveCount(0);
    await expect(header.getByRole("button", { name: /^Remind$/ })).toHaveCount(0);
    await expect(header.getByRole("navigation", { name: "Client sections" })).toBeVisible();
    await expect(page.getByText("Loading")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await shot(page, "client-header");
    await page.goto(`/clients/${ROHAN}/activity?type=meal`);
    await expect(page.getByTestId("activity-row").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Remind" }).first()).toBeVisible();
  });

  test("item 6: notification popover opens, closes four ways, manages focus", async ({ page }) => {
    await page.goto("/");
    const bell = page.getByRole("button", { name: "Notifications" });
    const pop = page.getByTestId("notification-popover");

    await bell.click();
    await expect(pop).toBeVisible();
    const box = await pop.boundingBox();
    expect(Math.round(box!.width)).toBeGreaterThanOrEqual(340);
    expect(Math.round(box!.width)).toBeLessThanOrEqual(380);
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest("[data-testid=notification-popover]")))
      .toBe(true);
    await expect(page.locator(".notif-row").first()).toBeVisible({ timeout: 15_000 });
    await shot(page, "notification-popover");

    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
    await expect(bell).toBeFocused();

    await bell.click();
    await expect(pop).toBeVisible();
    await page.getByRole("heading").first().click();
    await expect(pop).toHaveCount(0);

    await bell.click();
    await expect(pop).toBeVisible();
    await bell.click();
    await expect(pop).toHaveCount(0);
    await expect(bell).toBeFocused();

    await bell.click();
    await expect(pop).toBeVisible();
    await page.getByTestId("nav-clients").click();
    await expect(page).toHaveURL(/\/clients/);
    await expect(pop).toHaveCount(0);
  });

  test("item 7: Plan versions chevron toggles aria-expanded", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/plan`);
    const toggle = page.getByRole("button", { name: "Versions" });
    await expect(toggle).toBeVisible({ timeout: 30_000 });
    await expect(toggle).not.toContainText(/Hide|Show/);
    const initial = await toggle.getAttribute("aria-expanded");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", initial === "true" ? "false" : "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", initial ?? "false");
    if (initial !== "true") await toggle.click();
    await expect(page.locator(".plan-versions-chevron.is-open")).toBeVisible();
    await shot(page, "plan-versions");
  });

  test("item 8: three rapid Remind taps never show an error page; limit shows inline copy", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/activity?type=meal`);
    const rows = page.getByTestId("activity-row");
    await expect(rows.first()).toBeVisible({ timeout: 30_000 });
    const remindable = () =>
      rows.evaluateAll((els) =>
        els.flatMap((el, i) =>
          [...el.querySelectorAll("button")].some((b) => b.textContent === "Remind") ? [i] : [],
        ),
      );
    const [firstIdx] = await remindable();
    expect(firstIdx, "a remindable row").not.toBeUndefined();
    const row = rows.nth(firstIdx!);
    // Three taps in the same tick, as a fast double or triple click would send.
    await row.getByRole("button", { name: "Remind" }).evaluate((el) => {
      for (let i = 0; i < 3; i += 1) (el as HTMLButtonElement).click();
    });
    await expect(row.getByRole("button", { name: /^Sent / })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("error-state")).toHaveCount(0);
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    await expect(page.getByTestId("activity-row").first()).toBeVisible();

    // The API's daily limit (NUDGE_LIMIT, covered in the API tests) renders inline.
    await page.route("**/notifications/relationships/*/nudges", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "NUDGE_LIMIT",
            message: "You can remind this client again tomorrow.",
            requestId: "e2e",
            details: { retryAfter: 3600 },
          },
        }),
      }),
    );
    // A reload clears the per-row sent state, so the same row can be tapped again.
    await page.reload();
    await expect(rows.first()).toBeVisible({ timeout: 30_000 });
    const [again] = await remindable();
    const other = rows.nth(again!);
    await other.getByRole("button", { name: "Remind", exact: true }).click();
    const note = page.getByTestId("remind-limit-note");
    await expect(note).toHaveText("You've already reminded Rohan today. You can remind again tomorrow.");
    await expect(other.getByRole("button", { name: "Remind", exact: true })).toBeDisabled();
    await shot(page, "activity-remind-limit");
  });
});
