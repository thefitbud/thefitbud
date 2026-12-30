import { test, expect } from "./support/fixtures";
import { shot } from "./support/screenshots";

// Writes on a QA account (D-QA1-7): a private trainer note on QA Rohan. The note is not
// shared with the client: the composer's "Who can see this note" control keeps its default
// "Only me" (it replaced the "Visible to" switch in Z14-26, 24 Nov; D-W13-7 keeps it).
test("add a private trainer note on QA Rohan", async ({ trainerPage: page, qa }) => {
  await page.goto(`/clients/${qa.slipping.relationshipId}/overview`);
  await expect(page.getByTestId("screen-TW-09").first()).toBeVisible();

  // Tag unique per run so a re-run without a reset still finds its own note.
  const body = `QA suite note ${Date.now().toString(36)}`;

  await page.getByRole("button", { name: /^add note$/i }).first().click();
  const composer = page.getByTestId("screen-TW-34");
  await expect(composer).toBeVisible();
  await shot(page, "web-notes__composer");

  const visibility = composer.getByRole("radiogroup", { name: "Who can see this note" });
  await expect(visibility.getByRole("radio", { name: "Only me" })).toBeChecked();
  await expect(visibility.getByRole("radio", { name: / too$/ })).not.toBeChecked();
  await expect(composer.getByText("Only you can see this note.")).toBeVisible();
  await composer.locator("textarea").first().fill(body);

  // The saved note must come back private from the API, not just look private on screen.
  const created = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname.endsWith(`/checkins/relationships/${qa.slipping.relationshipId}/notes`),
  );
  // Save sits in the dialog's footer, beside the composer.
  await page.getByRole("dialog").getByRole("button", { name: "Save note", exact: true }).click();
  const response = await created;
  expect(response.ok(), "saving the note succeeds").toBe(true);
  const json = (await response.json()) as { data?: { body?: string; visibility?: string }; body?: string; visibility?: string };
  const note = json.data ?? json;
  expect(note.body).toBe(body);
  expect(note.visibility, "the note is saved private").toBe("private");

  await expect(page.getByText(/saved privately/i).first()).toBeVisible();
  await expect(page.getByText(body).first()).toBeVisible();
});
