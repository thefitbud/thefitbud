import { describe, expect, it } from "vitest";
import type { CoachAsk, Notification } from "@fitbud/contracts";
import { bellRowCopy, logEditBellItems } from "./bellItems";
import { pinFixtureClock } from "../test/pinFixtureClock";

pinFixtureClock();

const REL = "11111111-1111-4111-8111-111111111111";
const ENTRY = "33333333-3333-4333-8333-333333333333";

function row(n: number, patch: Partial<Notification> = {}): Notification {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    type: "trainer_client_log_edited",
    coachingRelationshipId: REL,
    readAt: null,
    createdAt: `2026-11-14T0${n}:00:00.000Z`,
    clientDisplayName: "Aarav Mehta",
    logEdit: {
      entryId: ENTRY,
      action: "edited",
      mealName: "Lunch",
      mealDate: "2026-11-14",
      fromKcal: 610,
      toKcal: 690,
      fromOutcome: "modified",
      toOutcome: "modified",
      fields: ["portion"],
    },
    ...patch,
  } as Notification;
}

describe("logEditBellItems (Z14-16)", () => {
  it("shows the shared title and links to the day and entry", () => {
    const [item] = logEditBellItems([row(1)], new Map(), "2026-11-14");
    expect(item!.title).toBe("Aarav edited lunch");
    expect(item!.href).toBe(`/clients/${REL}/activity?date=2026-11-14&entry=${ENTRY}`);
  });

  it("opens only the day for a removed entry", () => {
    const removed = row(1, {
      logEdit: { ...row(1).logEdit!, action: "removed", toKcal: null, toOutcome: null, fields: [] },
    });
    const [item] = logEditBellItems([removed], new Map(), "2026-11-14");
    expect(item!.title).toBe("Aarav removed their lunch log");
    expect(item!.href).toBe(`/clients/${REL}/activity?date=2026-11-14`);
  });

  it("lists unread rows only, newest first, at most five", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map((n) => row(n));
    rows.push(row(8, { readAt: "2026-11-14T09:00:00.000Z" }));
    rows.push(row(9, { type: "trainer_ask_coach" }));
    const items = logEditBellItems(rows, new Map(), "2026-11-14");
    expect(items).toHaveLength(5);
    expect(items[0]!.id).toBe("log-00000000-0000-4000-8000-000000000007");
  });
});

describe("bellRowCopy (TWF-1)", () => {
  it("uses the first name and no pronouns", () => {
    expect(bellRowCopy("ask", "Ananya Bose")).toEqual({
      title: "Ananya asked on WhatsApp",
      body: "Open the item asked about.",
    });
    const checkin = bellRowCopy("checkin", "Deepak Nair");
    expect(checkin.title).toBe("Deepak sent a check-in");
    expect(`${checkin.title} ${checkin.body}`).not.toMatch(/\b(their|they|them|he|she|his|her)\b/i);
    expect(bellRowCopy("ask", null).title).toBe("Asked on WhatsApp");
  });

  it("says what a question is about", () => {
    const ask = {
      topic: "pain",
      itemType: "workout_assignment",
      itemLabel: "Mobility + walk",
      itemDate: "2026-12-26",
    } as unknown as CoachAsk;
    expect(bellRowCopy("ask", "Rajesh Pillai", ask).body).toBe(
      "Pain · Mobility + walk · Sat 26 Dec",
    );
  });
});
