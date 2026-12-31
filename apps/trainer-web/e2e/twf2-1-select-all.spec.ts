import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { signIn } from "./support/session";

// TWF2-1 (D-TWF2-1): Resolve several has a labelled "Select all" button.
const QA = path.resolve("../../docs/qa/TWF2-1");

test("Resolve several from Home: Select all selects every compatible item", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await mkdir(QA, { recursive: true });
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("screen-TW-04")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Loading your day…")).toHaveCount(0, { timeout: 20_000 });
  const row = page.locator(".home-rows [role=row]").filter({ hasText: "Farhan" }).first();
  const viewAll = page.getByRole("link", { name: "View all clients who need attention" });
  if (!(await row.count()) && (await viewAll.count())) await viewAll.click();
  await row.locator(".dm-who").click({ timeout: 30_000 });
  const panel = page.getByTestId("screen-TW-05");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: /resolve several/i }).click();
  const list = page.getByTestId("bulk-select-list");
  await expect(list).toBeVisible();

  const count = page.getByTestId("bulk-count");
  const total = await list.getByRole("checkbox").count();
  expect(total).toBeGreaterThan(1);
  const selectAll = page.getByRole("button", { name: "Select all" });
  await expect(selectAll).toBeVisible();
  await expect(selectAll).toBeFocused();
  await page.screenshot({ path: path.join(QA, "header-some-selected.png") });

  await selectAll.click();
  await expect(count).toHaveText(`${total} of ${total} selected`);
  const clear = page.getByRole("button", { name: "Clear selection" });
  await expect(clear).toBeFocused();
  await page.screenshot({ path: path.join(QA, "header-all-selected.png") });

  await clear.click();
  await expect(count).toHaveText(`0 of ${total} selected`);
  await page.screenshot({ path: path.join(QA, "header-none-selected.png") });

  // 1440 keeps the compact desktop size; at 1180 and below the shared
  // tap-targets rule gives the button its 44 px hit area.
  await page.setViewportSize({ width: 1180, height: 820 });
  const box = (await page.getByRole("button", { name: "Select all" }).boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole("button", { name: "Select all" }).click();
  await page
    .getByRole("button", { name: new RegExp(`^Resolve ${total} items…$`) })
    .click();
  await expect(page.getByTestId("bulk-confirm")).toBeVisible();
});
