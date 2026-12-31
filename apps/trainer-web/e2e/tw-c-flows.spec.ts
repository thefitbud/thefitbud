/**
 * TW-C behavioural proofs for workspace header, overview, intake, configure, notes.
 */
import { test, expect, type Locator } from "@playwright/test";
import { API, apiToken, signIn } from "./support/session";
import { CLIENT_WORKSPACE_TABS } from "../src/components/workspace/workspaceTabs";

async function expectClientWorkspaceTabStrip(tabs: Locator) {
  const links = tabs.getByRole("link");
  await expect(links).toHaveCount(CLIENT_WORKSPACE_TABS.length);
  for (const [index, tab] of CLIENT_WORKSPACE_TABS.entries()) {
    await expect(links.nth(index)).toContainText(tab.label);
  }
  for (const forbidden of ["Sessions", "Packages", "Configure"] as const) {
    await expect(
      tabs.getByRole("link", { name: forbidden, exact: true }),
    ).toHaveCount(0);
  }
}

const ROHAN = "c422296e-ed7b-4196-a2b4-647096af3002";
const SNEHA = "6a68b615-c47c-4bfc-a7f8-550becf7878a";
const VIKRAM = "2fe7a6d8-4c61-443d-9614-18b4210186ee";
const DEEPAK = "f2a64fdb-96ad-46f3-a95e-99151b4a25f1";
const KAVYA = "b9f01670-8acc-45f6-adab-d7728bca88a6";
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

/** Submitted (unreviewed) check-ins per relationship, from the trainer inbox the badge reads. */
async function submittedCheckinsByRelationship(): Promise<Map<string, number>> {
  const res = await fetch(`${API}/checkins/inbox`, {
    headers: { Authorization: `Bearer ${await apiToken()}` },
  });
  const body = (await res.json()) as {
    data: {
      items: Array<{ coachingRelationshipId: string; checkin: { status: string } }>;
    };
  };
  const counts = new Map<string, number>();
  for (const item of body.data.items) {
    if (item.checkin.status !== "submitted") continue;
    counts.set(
      item.coachingRelationshipId,
      (counts.get(item.coachingRelationshipId) ?? 0) + 1,
    );
  }
  return counts;
}

/** Check-ins is the only tab that may carry a count badge, and it shows the inbox count. */
async function expectCheckinsBadge(tabs: Locator, expected: number) {
  await expect(tabs.locator(".tab-badge")).toHaveCount(expected > 0 ? 1 : 0);
  if (expected > 0) {
    await expect(
      tabs.getByRole("link", { name: /^Check-ins/ }).locator(".tab-badge"),
    ).toHaveText(String(expected));
  }
}

test.describe("TW-C workspace", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ browser }) => {
    // Warm login once so later tests aren't rate-limited.
    const page = await browser.newPage();
    await signIn(page);
    await page.close();
  });

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("TW-09a header: chips, WhatsApp client number, Remind and Note, tabs", async ({
    page,
  }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    await expect(page.getByTestId("screen-TW-09a")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Rohan Mehta/i })).toBeVisible();
    await expect(page.getByText("Needs attention").first()).toBeVisible();
    const wa = page.getByRole("link", { name: /Message on WhatsApp/i });
    await expect(wa).toBeVisible();
    const href = await wa.getAttribute("href");
    expect(href).toMatch(/^https:\/\/wa\.me\/919000000007/);
    // W13-10 (DS §6, frame W-03): the header has no primary button; Remind
    // and Note sit beside WhatsApp, and the Overview's Needs attention card
    // carries Review.
    const header = page.getByTestId("screen-TW-09a");
    await expect(header.getByRole("button", { name: /Review issue/i })).toHaveCount(0);
    await expect(header.getByTestId("wsh-remind")).toHaveCount(0); // TWF-1 item 5
    await expect(header.getByTestId("wsh-note")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Review$/ }).first()).toBeVisible();
    const tabs = page.getByRole("navigation", { name: /Client sections/i });
    await expectClientWorkspaceTabStrip(tabs);
    // The demo seed reviews every Rohan check-in (so Today shows the coach
    // reply), so his badge follows the inbox rather than frame 03's "1".
    const submitted = await submittedCheckinsByRelationship();
    await expectCheckinsBadge(tabs, submitted.get(ROHAN) ?? 0);
    // A client with a check-in waiting shows its count on the Check-ins tab.
    const waiting = [...submitted.entries()].find(([id]) => id !== ROHAN);
    expect(waiting, "demo seed has a submitted check-in awaiting review").toBeTruthy();
    await page.goto(`/clients/${waiting![0]}/overview`);
    await expectCheckinsBadge(
      page.getByRole("navigation", { name: /Client sections/i }),
      waiting![1],
    );
    for (const segment of [
      "",
      "overview",
      "plan",
      "activity",
      "progress",
      "check-ins",
      "history",
      "configure",
      "onboarding",
    ]) {
      await page.goto(
        segment ? `/clients/${ROHAN}/${segment}` : `/clients/${ROHAN}`,
      );
      await expectClientWorkspaceTabStrip(
        page.getByRole("navigation", { name: /Client sections/i }),
      );
    }
    await page.goto(`/clients/${ROHAN}/overview`);
    // The Overview also lists coach notes, each with its own "More actions for
    // the note ..." menu, so pick the header menu by its exact name.
    await page.getByRole("button", { name: "More actions", exact: true }).click();
    // W13-10: Coaching setup, Onboarding answers and Reminders are Settings
    // tab sections now; the ⋯ menu keeps End coaching only.
    for (const moved of [/Client settings/i, /Coaching setup/i, /Onboarding answers/i, /Reminder settings/i]) {
      await expect(page.getByRole("menuitem", { name: moved })).toHaveCount(0);
    }
    // Z9-13: notes are added from the Overview "Coach notes" card, not this menu.
    await expect(page.getByRole("menuitem", { name: /Add note/i })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: /End coaching/i })).toBeVisible();
  });

  test("TW-09a Deepak timezone badge; Kavya ended; unknown 404", async ({
    page,
  }) => {
    await page.goto(`/clients/${DEEPAK}/overview`);
    await expect(page.getByText(/time/i).first()).toBeVisible({ timeout: 15_000 });

    await page.goto(`/clients/${KAVYA}/overview`);
    await expect(page.getByTestId("screen-TW-30").getByText(/^Ended · /)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Reactivate$/ }),
    ).toBeVisible();

    await page.goto(`/clients/${UNKNOWN}/overview`);
    // Z12-17 NotFoundState copy (frame 185): centred card, not the old "Client not found" page.
    await expect(
      page.getByRole("heading", { name: /We couldn't find that/i }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Go to Clients/i })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Message on WhatsApp/i }),
    ).toHaveCount(0);
  });

  test("TW-09 overview: no ISO effective-since, counts not %, attention first", async ({
    page,
  }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    await expect(page.getByTestId("screen-TW-09")).toBeVisible();
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(body).not.toMatch(/\d+%/);
    expect(body).not.toMatch(/Library snapshot/i);
    await expect(page.getByRole("heading", { name: /Needs attention/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Consistency" })).toBeVisible();
    // Totals are counts of the last 7 days, never a percentage (D-WEB-18).
    const week = page.getByTestId("ov-consistency");
    await expect(week.getByText(/\d+ of \d+/).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent changes" })).toBeVisible();
  });

  test("TW-10 Sneha intake header + sticky CTA; Vikram empty WhatsApp", async ({
    page,
  }) => {
    await page.goto(`/clients/${SNEHA}/onboarding`);
    await expect(page).toHaveURL(/\/settings#onboarding$/);
    await expect(page.getByTestId("screen-TW-10")).toBeVisible();
    await expect(page.getByTestId("screen-TW-10").getByText(/Intake/i).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Mark ready and set up coaching/i }),
    ).toBeVisible();

    await page.goto(`/clients/${VIKRAM}/onboarding`);
    await expect(page.getByTestId("screen-TW-10")).toBeVisible();
    await expect(page.getByText(/hasn't submitted/i)).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Remind on WhatsApp|WhatsApp/i }).first(),
    ).toBeVisible();
  });

  test("TW-11 configure: section rows + payment labels; reminders + Coming soon in Settings › Reminders", async ({
    page,
  }) => {
    await page.goto(`/clients/${ROHAN}/configure`);
    await expect(page.getByTestId("screen-TW-11")).toBeVisible();
    // W13-10: the automatic reminders moved to Settings › Reminders.
    await expect(page.getByText(/Automatic reminders/i)).toHaveCount(0);
    await page.getByTestId("cs-nav-reminders").click();
    const reminders = page.getByTestId("cs-section-reminders");
    await expect(reminders.getByText(/Automatic reminders/i)).toBeVisible();
    await expect(reminders.getByText(/Coming soon/i).first()).toBeVisible();
    await page.getByTestId("cs-nav-coaching").click();
    await expect(page.getByTestId("screen-TW-11")).toBeVisible();
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/\bper_100_g\b/);
    // Payment frequency select should show labeled options when opened
    const freq = page.locator('select[name="paymentFrequency"]');
    if (await freq.count()) {
      const options = await freq.locator("option").allTextContents();
      expect(options.some((o) => /Monthly/i.test(o))).toBeTruthy();
      expect(options.every((o) => !/_/.test(o))).toBeTruthy();
    }
  });

  test("TW-34 note composer: private default, About, Visible switch", async ({
    page,
  }) => {
    await page.goto(`/clients/${ROHAN}/overview`);
    // Z9-13: the entry point is the Overview "Coach notes" card.
    await page.getByRole("button", { name: /^Add note$/i }).click();
    await expect(page.getByTestId("screen-TW-34")).toBeVisible();
    await expect(page.getByLabel("About (optional)")).toBeVisible();
    const onlyMe = page.getByRole("radio", { name: "Only me" });
    const clientToo = page.getByRole("radio", { name: "Rohan too" });
    await expect(onlyMe).toBeChecked();
    await expect(page.getByText("Only you can see this note.")).toBeVisible();
    const area = page.locator("textarea").first();
    await area.fill("x".repeat(820));
    // Frame 188: always-on "N of 1,000" counter (Z12-7).
    await expect(page.getByText(/820 of 1,?000/)).toBeVisible();
    await clientToo.check();
    await expect(
      // Frame 188 helper + TW-34 preview when switch is on.
      page.getByText(/Rohan sees it on Today and gets one notification/i),
    ).toBeVisible();
    await expect(
      page.getByText(/Rohan will see this on (his|her|their) Today screen/i),
    ).toBeVisible();
    await expect(page.getByText(/From rahul · just now/i)).toBeVisible();
    await onlyMe.check();
    // Unique per run so --repeat-each against one seeded DB stays unambiguous.
    const noteBody = `Private note from TW-C e2e ${Date.now()}`;
    await area.fill(noteBody);
    await page.getByRole("button", { name: /^Save note$/i }).click();
    // Locked TW-34 confirmation (31 Oct): the drawer closes and the toast lives
    // in the workspace layout, so the reload that follows the save can't take it down.
    await expect(
      page.getByRole("status").filter({ hasText: /^Saved privately$/ }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("screen-TW-34")).toHaveCount(0);
    await expect(page.getByTestId("coach-notes").getByText(noteBody)).toBeVisible();

    await page.goto(`/clients/${KAVYA}/overview`);
    await expect(page.getByTestId("screen-TW-30").getByText(/^Ended · /)).toBeVisible();
    // W13-10: an ended client's ⋯ menu would be empty, so it is not drawn,
    // and the header has no Note button.
    await expect(page.getByRole("button", { name: /more actions/i })).toHaveCount(0);
    await expect(page.getByTestId("wsh-note")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Add note$/i })).toHaveCount(
      0,
    );
    await expect(page.getByTestId("screen-TW-34")).toHaveCount(0);
  });

  test("Activity has no plan UUID; History has no Refresh button", async ({
    page,
  }) => {
    await page.goto(`/clients/${ROHAN}/activity`);
    await page.waitForTimeout(800);
    const activityText = await page.locator("body").innerText();
    expect(activityText).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );

    await page.goto(`/clients/${ROHAN}/history`);
    await page.waitForTimeout(500);
    await expect(
      page.getByRole("button", { name: /^\s*refresh\s*$/i }),
    ).toHaveCount(0);
  });
});
