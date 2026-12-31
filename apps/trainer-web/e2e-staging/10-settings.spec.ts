import { test, expect } from "./support/fixtures";
import { shot } from "./support/screenshots";

// Read-only: opens Settings from the sidebar footer (W13-2, #520; it was "More" before) and
// looks at Profile and Notifications. It changes nothing, and in particular never touches
// the password.
test("Settings opens from the sidebar: profile and notifications", async ({ trainerPage: page, qa }) => {
  await page
    .getByRole("navigation", { name: "Support", exact: true })
    .getByRole("link", { name: "Settings", exact: true })
    .click();
  await expect(page).toHaveURL(/\/settings(\/profile)?$/);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();

  const sections = page.getByRole("navigation", { name: "Settings sections" });
  await sections.getByRole("link", { name: /^Profile/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Profile" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue(qa.trainerEmail);
  await shot(page, "web-settings__profile");

  await sections.getByRole("link", { name: /^Notifications/ }).click();
  // W13-2 dropped the page-level "Notifications" heading: the section is the active tab of
  // the Settings sections nav, with its own cards (TW-29).
  await expect(sections.getByRole("link", { name: /^Notifications/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("screen-TW-29")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Push to your phone" })).toBeVisible();
  await shot(page, "web-settings__notifications");
});
