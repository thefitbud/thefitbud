/**
 * TW-E behavioural proofs: activity, progress, check-ins, review, inbox.
 */
import { test, expect } from "@playwright/test";
import { API, apiToken, signIn } from "./support/session";

const ROHAN = "c422296e-ed7b-4196-a2b4-647096af3002";
const AARAV = "30e514e1-e3f4-4dac-ae4b-5f45e72c3df6";
const DEEPAK = "f2a64fdb-96ad-46f3-a95e-99151b4a25f1";
const HARPREET = "519b5b84-c1bf-4bf3-ab4f-3cbb71e12f84";

test.describe("TW-E activity, progress, check-ins", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("TW-17 activity: segments, no generate button", async ({ page }) => {
    await page.goto(`/clients/${ROHAN}/activity?type=meal`);
    await expect(page.getByTestId("screen-TW-17")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Workouts$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Meals$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Generate assignments/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /This week/i })).toBeVisible();
  });

  test("TW-18 progress: metric tabs and trend controls", async ({ page }) => {
    await page.goto(`/clients/${AARAV}/progress`);
    await expect(page.getByTestId("screen-TW-18")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Weight" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "12 wk" })).toBeVisible();
  });

  test("TW-18 progress: empty weigh-ins copy", async ({ page }) => {
    // Rohan has an 8-week weigh-in series in the demo seed; Harpreet
    // (coaching ready) has none yet.
    await page.goto(`/clients/${HARPREET}/progress`);
    await expect(page.getByTestId("screen-TW-18")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "No progress data yet" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Open check-in settings/i }),
    ).toBeVisible();
  });

  test("TW-19 client check-ins: schedule control", async ({ page }) => {
    await page.goto(`/clients/${DEEPAK}/check-ins`);
    await expect(page.getByTestId("screen-TW-19")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Check-ins", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /Schedule check-in/i })).toBeVisible();
  });

  test("TW-20 review: Your review card visible at 1440 without scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Which client has one waiting follows the seed day, so ask the inbox.
    const res = await fetch(`${API}/checkins/inbox`, {
      headers: { Authorization: `Bearer ${await apiToken()}` },
    });
    const body = (await res.json()) as {
      data: { items: { coachingRelationshipId: string; checkin: { id: string; status: string } }[] };
    };
    const waiting = body.data.items.find((item) => item.checkin.status === "submitted");
    expect(waiting, "demo seed has a submitted check-in awaiting review").toBeTruthy();
    await page.goto(`/clients/${waiting!.coachingRelationshipId}/check-ins/${waiting!.checkin.id}`);
    await expect(page.getByTestId("screen-TW-20")).toBeVisible();
    const card = page.getByTestId("review-action-bar");
    await expect(card).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your review" })).toBeVisible();
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + Math.min(box.height, 80)).toBeLessThanOrEqual(900);
    }
    await expect(
      page.getByRole("button", { name: "Save review" }),
    ).toBeVisible();
  });

  test("TW-22 inbox: tabs and default to review", async ({ page }) => {
    await page.goto("/checkins");
    await expect(page.getByTestId("screen-TW-22")).toBeVisible();
    await expect(page.getByRole("tab", { name: /^to review/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tab", { name: /^due/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^overdue/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^reviewed/i })).toBeVisible();
  });

  test("TW-22 desk: the queue, the review and the plan side by side at 1440", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/checkins");
    const queue = page.getByRole("list", { name: "Check-ins to review" });
    await expect(queue.getByRole("button").first()).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("heading", { name: "Your review" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "How the week went" })).toBeVisible();
    await expect(page.getByTestId("ckr-workout")).toBeVisible();
    await expect(page).toHaveURL(/checkin=/);
  });

  test("TW-22 inbox: a row opens the review at 768", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto("/checkins");
    await expect(page.getByTestId("screen-TW-22")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Check-ins inbox" }).getByRole("link").first(),
    ).toHaveAttribute("href", /\/check-ins\/[^?]+\?from=inbox$/);
    const scroll = await page.evaluate(() => {
      const doc = document.documentElement;
      return doc.scrollWidth > doc.clientWidth + 1;
    });
    expect(scroll).toBe(false);
  });
});

