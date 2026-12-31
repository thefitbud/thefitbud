import { expect, test } from "@playwright/test";
import { signIn } from "./support/session";

// The first-time tour (D-WEB-52): the only spec that starts as a trainer who hasn't seen it.
test.use({ storageState: { cookies: [], origins: [] } });

test("the first visit offers a look around, once", async ({ page }) => {
  await signIn(page);
  const welcome = page.getByTestId("tour-welcome");
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Show me around" }).click();

  const tour = page.getByTestId("tour");
  const stops = ["counts", "attention", "clients", "checkins", "templates", "library", "search", "help"];
  for (const stop of stops) {
    await expect(tour).toHaveAttribute("data-stop", stop);
    await expect(tour.locator(".tour-light:not(.is-off)")).toBeVisible();
    const last = stop === "help";
    await tour.getByRole("button", { name: last ? "Finish" : "Next" }).click();
  }
  await expect(tour).toHaveCount(0);
  await expect(page).toHaveURL("/");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(welcome).toHaveCount(0);
});

test("skipping keeps it away, and Help starts it again", async ({ page }) => {
  await signIn(page);
  await page.getByTestId("tour-welcome").getByRole("button", { name: "Skip" }).click();
  await expect(page.getByTestId("tour-welcome")).toHaveCount(0);

  await page.goto("/settings/help");
  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(page.getByTestId("tour")).toHaveAttribute("data-stop", "counts");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tour")).toHaveCount(0);
});
