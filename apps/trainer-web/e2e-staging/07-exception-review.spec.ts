import { test, expect } from "./support/fixtures";
import { exceptionStatus, openExceptionIds } from "./support/attention";
import { shot } from "./support/screenshots";

// Writes on a QA account (D-QA1-7): the trainer reviews and resolves one of QA Rohan's
// open exceptions. Only the trainer resolves, and only by pressing Resolve; the test
// checks the exception is still unresolved after "Noted, keep open" (no auto-resolve).
test("review and resolve one of QA Rohan's open exceptions", async ({ trainerPage: page, qa }) => {
  const relationshipId = qa.slipping.relationshipId!;
  const before = await openExceptionIds(page, relationshipId);
  expect(
    before.length,
    `${qa.slipping.displayName} has an open exception to resolve; if not, the QA reset has not run since the last write`,
  ).toBeGreaterThan(0);

  await page.goto("/");
  const home = page.getByTestId("screen-TW-04");
  const row = home
    .getByRole("grid", { name: "Needs attention" })
    .getByRole("row", { name: new RegExp(`^${qa.slipping.displayName}\\.`) });
  // The row itself opens the review panel (it has no Review button any more).
  await row.getByText(qa.slipping.displayName, { exact: true }).click();

  const panel = page.getByTestId("screen-TW-05");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(qa.slipping.displayName);
  // Since W13-11 (6c022476) Review opens the panel in list mode: the URL carries the
  // client (?client=<relationshipId>, D-W7-2) and no longer names the exception, so the
  // id is taken from the write the panel makes (below), not from the address bar.
  expect(new URL(page.url()).searchParams.get("client"), "the panel puts the client in the URL").toBe(
    relationshipId,
  );
  await shot(page, "web-exception__panel");

  // "Noted, keep open" acknowledges (was "Mark reviewed"; D-W14-29, D-W13-5); it
  // must not resolve. The acknowledge request names the exception the panel is showing.
  const noted = panel.getByRole("button", { name: /^noted, keep open$/i });
  await expect(noted).toBeVisible();
  const acknowledge = page.waitForRequest(
    (req) => req.method() === "POST" && /\/exceptions\/[^/]+\/acknowledge$/.test(new URL(req.url()).pathname),
  );
  await noted.click();
  const exceptionId = new URL((await acknowledge).url()).pathname.split("/").slice(-2, -1)[0]!;
  expect(before, "the panel acted on one of the open exceptions").toContain(exceptionId);
  await expect(panel.getByTestId("panel-noted-state")).toContainText(/noted by you .* still open/i);
  expect(await exceptionStatus(page, exceptionId)).not.toBe("resolved");

  await panel.getByRole("button", { name: /^resolve…$/i }).click();
  await expect(panel.getByRole("group", { name: /what was the outcome/i })).toBeVisible();
  await shot(page, "web-exception__resolve-form");

  // Same exception: the resolve request must target the id that was just noted.
  const resolveRequest = page.waitForRequest(
    (req) => req.method() === "POST" && new URL(req.url()).pathname.endsWith(`/exceptions/${exceptionId}/resolve`),
    { timeout: 30_000 },
  );
  await panel.getByRole("button", { name: /^resolve item$/i }).click();
  // Frame 02 (resolved): the panel stays open with a resolved banner and a short Undo window.
  const banner = page.getByTestId("exception-resolve-banner");
  await expect(banner).toBeVisible();
  await shot(page, "web-exception__resolved");
  // The resolve commits once the Undo window closes.
  await expect(banner.getByRole("button", { name: /^undo$/i })).toBeHidden({ timeout: 20_000 });
  await resolveRequest;
  await expect.poll(() => exceptionStatus(page, exceptionId), { timeout: 30_000 }).toBe("resolved");

  const after = await openExceptionIds(page, relationshipId);
  expect(after).not.toContain(exceptionId);
});
