import { test, expect, expectNoIsoDates } from "./support/fixtures";
import { shot } from "./support/screenshots";

// Writes on a QA account (D-QA1-7): the trainer reviews QA Rohan's pending check-in.
test("review QA Rohan's pending check-in from the inbox", async ({ trainerPage: page, qa }) => {
  await page.goto("/checkins");
  const inbox = page.getByTestId("screen-TW-22");
  await expect(inbox.getByRole("heading", { level: 1, name: "Check-ins" })).toBeVisible();

  // expectations.json guarantees one pending check-in for the slipping client.
  // At this width the inbox is the review desk: the queue, and the chosen review beside it.
  const pending = inbox
    .getByRole("list", { name: "Check-ins to review" })
    .getByRole("button", { name: new RegExp(qa.slipping.displayName) });
  await expect(
    pending,
    `${qa.slipping.displayName} has a check-in to review; if not, the QA reset has not run since the last write`,
  ).toBeVisible();
  await expectNoIsoDates(page);
  await shot(page, "web-checkins__inbox");

  await pending.click();
  await expect(pending).toHaveAttribute("aria-current", "true");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("checkin"), "the address names the chosen check-in")
    .toMatch(/^[0-9a-f-]{36}$/);
  const checkinId = new URL(page.url()).searchParams.get("checkin")!;
  const bar = page.getByTestId("review-action-bar");
  await expect(bar.getByRole("button", { name: "Save review" })).toBeEnabled();
  await shot(page, "web-checkin-review__open");

  await bar.getByRole("radiogroup", { name: "Outcome" }).getByText("Acknowledged", { exact: true }).click();
  const saved = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname.endsWith(`/${checkinId}/review`),
  );
  await bar.getByRole("button", { name: "Save review" }).click();
  expect((await saved).ok(), "saving the review succeeds").toBe(true);
  await expect(page.getByTestId("inbox-saved-notice")).toContainText(/review is saved/i);

  // Frame 164: the same check-in on its own page, already reviewed.
  await page.goto(`/clients/${qa.slipping.relationshipId}/check-ins/${checkinId}`);
  await expect(page.getByTestId("screen-TW-20")).toBeVisible();
  await expect(bar).toContainText(/reviewed by you/i, { timeout: 30_000 });
  await expect(bar.getByRole("button", { name: "Save review" })).toHaveCount(0);
  await shot(page, "web-checkin-review__reviewed");
});
