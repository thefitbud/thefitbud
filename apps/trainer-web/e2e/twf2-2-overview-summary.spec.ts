import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { API, apiToken, signIn } from "./support/session";

// TWF2-2 (D-TWF2-2, D-TWF2-3): Overview shows one "Needs attention" strip with a
// Review button instead of one row per open exception. What is open is told by
// short reasons with counts, as on Home (D-WEB-19).
const QA = path.resolve("../../docs/qa/TWF2-2");

type Client = { relationshipId: string | null; endedAt?: string | null };

async function clientWithOpen(min: number) {
  const token = await apiToken();
  const headers = { Authorization: `Bearer ${token}` };
  const clients = ((await (await fetch(`${API}/clients?limit=100`, { headers })).json()) as {
    data: { items: Client[] };
  }).data.items;
  for (const c of clients) {
    if (!c.relationshipId || c.endedAt) continue;
    const res = await fetch(`${API}/exceptions/relationships/${c.relationshipId}`, { headers });
    if (!res.ok) continue;
    const items = ((await res.json()) as { data: { items: Array<{ status: string; type: string }> } }).data.items;
    const open = items.filter((i) => i.status === "active" || i.status === "acknowledged");
    if (open.length >= min) {
      const kinds = new Set(open.map((i) => i.type)).size;
      return { rid: c.relationshipId, count: open.length, kinds };
    }
  }
  throw new Error("no client with enough open exceptions");
}

test("Overview: several exceptions collapse to one row; Review opens 1 of n and steps on", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await mkdir(QA, { recursive: true });
  await signIn(page);
  const { rid, count, kinds } = await clientWithOpen(2);
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await page.goto(`/clients/${rid}`);
    const card = page.getByTestId("ov-attention");
    await expect(card.getByRole("heading", { name: "Needs attention" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(card.getByRole("button", { name: "Review" })).toHaveCount(1);
    await expect(card.getByText(/^(Critical|Attention) · Open (for|since) /)).toBeVisible();
    // One reason per kind of item, never one per item (at most six are drawn).
    await expect(card.locator(".dm-reason")).toHaveCount(Math.min(kinds, 6));
    await page.screenshot({ path: path.join(QA, `overview-several-${size.width}x${size.height}.png`) });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const review = page.getByTestId("ov-attention").getByRole("button", { name: "Review" });
  await review.click();
  const panel = page.getByTestId("screen-TW-05");
  await expect(panel.getByRole("group", { name: "Items for this client" }).getByText(`1 of ${count}`)).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("ArrowRight");
  await expect(panel.getByText(`2 of ${count}`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(review).toBeFocused();
});
