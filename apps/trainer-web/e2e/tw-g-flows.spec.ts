/**
 * TW-G behavioural proofs: history, settings, notifications, ended/reactivate, responsiveness.
 */
import { test, expect } from "@playwright/test";
import { signIn } from "./support/session";

const ROHAN = "c422296e-ed7b-4196-a2b4-647096af3002";
const KAVYA = "b9f01670-8acc-45f6-adab-d7728bca88a6";
const NIKHIL = "8919b5c0-73fa-495a-958e-e9333a41f4e7";
const FARHAN = "778a793a-d04e-44bc-b7aa-187f70573275";
const ISHITA = "0a72ab36-f042-46dc-bceb-67725d78b46a";
const AARAV = "30e514e1-e3f4-4dac-ae4b-5f45e72c3df6";

test.describe("TW-G history, settings, ended, reminders", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("TW-21 history: decisions first, then everything by day with type and date menus", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/history`);
    await expect(page.getByTestId("screen-TW-21")).toBeVisible({ timeout: 30_000 });
    // It opens on the coach's own decisions, by month (D-WEB-25).
    const show = page.getByRole("group", { name: "What to show" });
    await expect(show.getByRole("button", { name: "Decisions" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("history-row").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /^Type/ })).toHaveCount(0);
    await show.getByRole("button", { name: "Everything" }).click();
    await expect(page.getByRole("button", { name: /^Type/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("history-row").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("history-day").first().getByRole("heading")).toContainText(
      /Today|Yesterday|[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}/,
    );
    await expect(page.locator(".history-row-time").first()).toContainText(/\d{1,2}:\d{2} [ap]m/);
    await page.getByRole("button", { name: /^Date range/ }).click();
    await page.getByRole("menuitemradio", { name: "Custom range" }).click();
    await expect(page.getByText("Choose a date").first()).toBeVisible();
    await expect(page.getByText("clinical intervention")).toHaveCount(0);
  });

  test("TW-28 settings: sub-nav, help mailto, profile", async ({ page }) => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings\/profile/);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const nav = page.getByRole("navigation", { name: /Settings sections/i });
    await expect(nav.getByRole("link", { name: "Profile" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Notifications" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Ended clients" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Units and language" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Business and packages" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Privacy and data" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Help" })).toHaveCount(0);
    await expect(page.getByTestId("screen-TW-28")).toBeVisible();

    await page.goto("/settings/help");
    const mail = page.getByRole("link", { name: /Email FitBud support/i });
    await expect(mail).toBeVisible();
    const href = await mail.getAttribute("href");
    expect(href).toMatch(/^mailto:/);
    expect(href).toContain("subject=");
    expect(decodeURIComponent(href!)).toMatch(
      /FitBud support · Trainer web · TW-28 Help/,
    );
    expect(decodeURIComponent(href!)).toMatch(/Version:/);
    expect(decodeURIComponent(href!)).toMatch(/Role: trainer/);
    await expect(page.getByText(/We'll get back to you within a day/i)).toBeVisible();
    await expect(page.getByText("Help & Support")).toHaveCount(0);
  });

  test("TW-29 notification toggles persist after reload", async ({ page }) => {
    await page.goto("/settings/notifications");
    await expect(page.getByTestId("screen-TW-29")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Clients who need you")).toBeVisible();
    await expect(page.getByText("Push to your phone and this browser.")).toBeVisible();
    await expect(page.getByTestId("quiet-hours-display")).toContainText(
      "10:00 pm — 7:00 am",
    );

    const weekly = page.getByRole("switch", { name: /Weekly summary email/i });
    await expect(weekly).toBeVisible();
    const wasChecked = await weekly.isChecked();
    await weekly.click();
    await expect(weekly).toBeChecked({ checked: !wasChecked, timeout: 10_000 });
    await expect(page.getByTestId("notification-prefs-saved")).toBeVisible({
      timeout: 15_000,
    });
    await page.reload();
    await expect(page.getByTestId("screen-TW-29")).toBeVisible({ timeout: 20_000 });
    const weeklyAgain = page.getByRole("switch", { name: /Weekly summary email/i });
    await expect(weeklyAgain).toBeChecked({ checked: !wasChecked, timeout: 15_000 });
    // restore
    await weeklyAgain.click();
    await expect(weeklyAgain).toBeChecked({ checked: wasChecked, timeout: 10_000 });
    await expect(page.getByTestId("notification-prefs-saved")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("TW-30 ended roster and Kavya read-only workspace", async ({ page }) => {
    await page.goto("/clients?status=ended");
    await expect(page.getByText("Kavya")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Nikhil")).toBeVisible();
    await expect(page.getByText(/Ended /i).first()).toBeVisible();

    await page.goto(`/clients/${KAVYA}/overview`);
    await expect(page.getByTestId("screen-TW-30")).toBeVisible({ timeout: 20_000 });
    // Frame 179 header (Z9-13): "Ended · {date}" pill and Reactivate, no banner.
    await expect(page.getByTestId("screen-TW-30").getByText(/^Ended · /)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Reactivate$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Add note$/i })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "History" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Progress" })).toBeVisible();

    await page.goto(`/clients/${KAVYA}/activity`);
    await expect(page.getByTestId("screen-TW-17")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /^Remind$/i })).toHaveCount(0);

    await page.goto(`/clients/${KAVYA}/check-ins`);
    await expect(page.getByTestId("screen-TW-19")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Schedule check-in/i })).toHaveCount(0);

    await page.goto(`/clients/${KAVYA}/configure`);
    await expect(page.getByTestId("configure-readonly")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Create new version/i })).toHaveCount(0);
  });

  test("TW-30 Nikhil pending reactivation UI", async ({ page }) => {
    await page.goto(`/clients/${NIKHIL}/overview`);
    await expect(page.getByTestId("screen-TW-30")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Waiting for .* to confirm/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Remind on WhatsApp/i })).toBeVisible();
    const remind = page.getByRole("link", { name: /Remind on WhatsApp/i });
    const href = await remind.getAttribute("href");
    expect(href).toMatch(/wa\.me/);
    await expect(page.getByRole("button", { name: /Cancel request/i })).toBeVisible();
  });

  test("TW-30 end coaching modal type-to-confirm (cancel)", async ({ page }) => {
    await page.goto(`/clients/${AARAV}/overview`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
    // The Overview also lists coach notes, each with its own "More actions for
    // the note ..." menu, so pick the header menu by its exact name (same as TW-C).
    await page.getByRole("button", { name: "More actions", exact: true }).click();
    await page.getByRole("menuitem", { name: /End coaching/i }).click();
    await expect(page.getByRole("heading", { name: /End coaching with/i })).toBeVisible();
    await expect(page.getByText(/keeps .* account and history/i)).toBeVisible();
    await expect(page.getByText(/Plans and reminders stop today/i)).toBeVisible();
    const endBtn = page.getByRole("button", { name: /^End coaching$/i });
    await expect(endBtn).toBeVisible();
    await page.getByRole("button", { name: /^Cancel$/i }).click();
    await expect(page.getByRole("heading", { name: /End coaching with/i })).toHaveCount(0);
  });

  test("TW-31 responsiveness labels for Farhan, Ishita, Rohan", async ({ page }) => {
    await page.goto(`/clients/${FARHAN}/overview`);
    await expect(page.getByText(/Reminders paused/i).first()).toBeVisible({ timeout: 20_000 });

    await page.goto(`/clients/${ISHITA}/overview`);
    await expect(page.getByText(/Notifications off/i).first()).toBeVisible({ timeout: 20_000 });

    await page.goto(`/clients/${ROHAN}/overview`);
    // Rule-table label for Rohan's seed (enough meal logs before reminders).
    await expect(
      page.getByText(/Logs on own|Not enough data|Responds to reminders/i).first(),
    ).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /^Details$/i }).click();
    await expect(page.getByTestId("screen-TW-31")).toBeVisible();
    await expect(page.getByText(/WhatsApp reminders · Coming soon/i)).toBeVisible();
    await expect(page.getByText(/Switch categories on or off in Settings › Reminders/i)).toBeVisible();
  });

  test("TW-30 reactivate modal from settings ended list", async ({ page }) => {
    await page.goto("/settings/ended");
    await expect(page.getByTestId("screen-TW-30")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Kavya")).toBeVisible();
    await page.getByRole("button", { name: /^Reactivate$/i }).first().click();
    await expect(page.getByRole("heading", { name: /Reactivate coaching with/i })).toBeVisible();
    await expect(page.getByText(/What comes back/i)).toBeVisible();
    await expect(page.getByText(/What doesn't/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Send reactivation request/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Cancel$/i }).click();
  });
});
