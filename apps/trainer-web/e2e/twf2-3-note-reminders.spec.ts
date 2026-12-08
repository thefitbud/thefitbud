import { test, expect, type Page } from "@playwright/test";
import { signIn } from "./support/session";

const ROHAN = "c422296e-ed7b-4196-a2b4-647096af3002";
// Set QA_CAPTURE_DIR to also write the visual-check captures (docs/qa/TWF2-3).
const CAPTURE_DIR = process.env.QA_CAPTURE_DIR;

async function capture(page: Page, name: string) {
  if (CAPTURE_DIR) await page.screenshot({ path: `${CAPTURE_DIR}/${name}.png` });
}

test.use({ viewport: { width: 1440, height: 900 } });

test.describe("TWF2-3 Add note and Reminders details use the shared modal", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("header Note opens the modal, saves, shows the toast", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    const opener = page.getByTestId("wsh-note");
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Add note for Rohan" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("screen-TW-34")).toBeVisible();
    // Mutation check: the old hand-rolled sidebar markup must be gone.
    await expect(page.locator(".drawer-panel, .drawer-backdrop")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
    await page.waitForTimeout(600);
    await capture(page, "note-modal-open-1440x900");

    const body = `Header note from TWF2-3 e2e ${Date.now()}`;
    await dialog.locator("textarea").fill(body);
    await dialog.getByRole("button", { name: "Save note" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^Saved privately$/ }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await capture(page, "note-modal-closed-1440x900");
  });

  test("Overview Add note closes on Esc and returns focus", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    const add = page.getByRole("button", { name: "Add note", exact: true });
    await add.click();
    await expect(page.getByRole("dialog", { name: "Add note for Rohan" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(add).toBeFocused();
  });

  test("Reminders Details opens the modal; Esc returns focus to Details", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    const details = page
      .locator("section", { has: page.getByRole("heading", { name: "Reminders", exact: true }) })
      .getByRole("button", { name: "Details", exact: true });
    await details.click();
    const dialog = page.getByRole("dialog", { name: "Reminders · Rohan" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("screen-TW-31")).toBeVisible();
    await expect(page.locator(".drawer-panel, .drawer-backdrop")).toHaveCount(0);
    await page.waitForTimeout(500);
    await capture(page, "reminders-modal-open-1440x900");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(details).toBeFocused();
    await capture(page, "reminders-modal-closed-1440x900");
  });
});
