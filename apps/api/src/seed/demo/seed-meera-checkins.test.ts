import { describe, expect, it } from "vitest";
import { hashPassword } from "../../auth/password.js";
import { createMemoryDb } from "../../test-support/memory-db.js";
import { buildDemoSeedSql, kolkataLocalDate } from "./build.js";
import { loadDemoLibraryIndex } from "./personas.js";
import { DEMO_PASSWORD_PLAINTEXT } from "./spec.js";

// Device flow F11 (TR-14g) opens a reviewed Sunday row on Progress, which lists only the
// newest 3 submitted/reviewed check-ins. Meera must have a reviewed Sunday in that window
// whatever weekday the seed runs on, both before and after her due draft is sent.
const REFERENCE_INSTANTS = [
  "2026-11-30T04:30:00.000Z", // Mon
  "2026-12-01T04:30:00.000Z", // Tue
  "2026-12-02T04:30:00.000Z", // Wed
  "2026-12-03T04:30:00.000Z", // Thu
  "2026-12-04T04:30:00.000Z", // Fri
  "2026-12-05T04:30:00.000Z", // Sat
  "2026-12-06T04:30:00.000Z", // Sun
];

describe("demo seed: Meera check-ins for the F11 device flow", () => {
  it.each(REFERENCE_INSTANTS)("newest 3 hold a reviewed Sunday at %s, before and after sending", async (instant) => {
    const handle = await createMemoryDb({ foreignKeys: true, librarySeed: true });
    try {
      handle.sqlite.exec(
        buildDemoSeedSql({
          referenceInstant: instant,
          passwordHash: await hashPassword(DEMO_PASSWORD_PLAINTEXT),
          libraryIndex: loadDemoLibraryIndex(handle.sqlite),
        }),
      );
      const refDate = kolkataLocalDate(instant);
      const rows = (handle.sqlite.exec(
        `SELECT c.local_date, c.record_status,
                EXISTS (SELECT 1 FROM checkin_reviews r WHERE r.checkin_id = c.id) AS reviewed
         FROM checkins c
         WHERE c.coaching_relationship_id = (SELECT cr.id FROM coaching_relationships cr JOIN user_identities ui ON ui.user_id = cr.trainee_user_id WHERE ui.email_norm = 'meera.ack@demo.fitbud.test')
         ORDER BY c.local_date DESC`,
      )[0]?.values ?? []).map((r) => ({ date: String(r[0]), status: String(r[1]), reviewed: Number(r[2]) === 1 }));

      // The due draft dated today stays a draft.
      expect(rows.find((r) => r.date === refDate)).toMatchObject({ status: "draft", reviewed: false });

      const sundayOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0;
      const submitted = rows.filter((r) => r.status !== "draft" && r.date <= refDate);
      // Before the flow sends: the newest 3 submitted check-ins.
      const before = submitted.slice(0, 3);
      expect(before.some((r) => sundayOf(r.date) && r.reviewed)).toBe(true);
      // After it sends today's draft: today plus the 2 newest submitted ones.
      const after = submitted.slice(0, 2);
      expect(after.some((r) => sundayOf(r.date) && r.reviewed)).toBe(true);
      // A recent past Sunday exists within the last 8 days.
      expect(submitted[0] && submitted[0].date >= addDaysIso(refDate, -8)).toBe(true);
    } finally {
      handle.close();
    }
  }, 120_000);
});

function addDaysIso(d: string, n: number): string {
  return new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
