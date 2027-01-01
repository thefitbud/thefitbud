import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mealAssignmentListResponseSchema,
  mealComplianceSummaryResponseSchema,
  meDayResponseSchema,
} from "@fitbud/contracts";
import { NUTRIENT_SCALE, planContentSchema, type PlanContent, type PlanTemplateType } from "@fitbud/contracts";
import { planContentMatchesTemplateType } from "@fitbud/core";
import { demoUuid } from "./ids.js";
import { hashPassword } from "../../auth/password.js";
import { app } from "../../index.js";
import { setTestDbOverride, type Db } from "../../db/client.js";
import { createMemoryR2Bucket } from "../../lib/memory-r2.js";
import type { Env } from "../../types.js";
import { buildDemoSeedSql } from "./build.js";
import { DEMO_ACCOUNTS, DEMO_PASSWORD_PLAINTEXT } from "./spec.js";
import { DEMO_EXTRA_ACCOUNTS } from "./spec-extra.js";
import { WORKOUT_TEMPLATES } from "./generator/templates/workouts.js";
import { DIET_TEMPLATES } from "./generator/templates/diets.js";
import { assertNoForeignKeyViolations } from "../../test-support/foreign-key-check.js";
import { createMemoryDb } from "../../test-support/memory-db.js";
import { createDemoSeededDb, prepareDemoSeededDb } from "../../test-support/seeded-db.js";
import { loadDemoLibraryIndex, personaByEmail } from "./personas.js";
import { replenishRollingHorizons } from "../../domain/assignment-schedule.js";
import {
  MAX_QUANTITY_SCALED,
  foodByGrams,
  mealPrescriptionsFor,
} from "./generator/content.js";
import { buildPlanChain } from "./generator/plans.js";
import { PERSONA_CONFIGS } from "./generator/personas.js";
import { dietTemplate } from "./generator/templates/diets.js";
import { DEMO_DEVIATION_FOOD_SLUGS } from "./personas.js";

function testEnv(): Env {
  return {
    DB: {
      prepare() {
        throw new Error("D1 should not be used when test DB override is set");
      },
      dump: async () => new ArrayBuffer(0),
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
    } as unknown as D1Database,
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    ENVIRONMENT: "local",
    EMAIL_PROVIDER: "dev_sink",
  };
}

function addDays(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) + delta));
  return dt.toISOString().slice(0, 10);
}

async function login(email: string): Promise<string> {
  const response = await app.request(
    "/auth/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: email,
        password: DEMO_PASSWORD_PLAINTEXT,
      }),
    },
    testEnv(),
  );
  const text = await response.text();
  expect(response.status, text).toBe(200);
  const body = JSON.parse(text) as { data: { token: string } };
  return body.data.token;
}

/** Fixed IST morning so seed dates / API windows do not depend on wall clock. */
const FROZEN_REFERENCE_INSTANT = "2026-10-17T14:30:00.000Z";

describe("demo seed", () => {
  let db: Db;
  let close: () => void = () => {};
  let refDate: string;
  let sqliteExec: (sql: string) => ReturnType<
    Awaited<ReturnType<typeof createMemoryDb>>["sqlite"]["exec"]
  >;

  beforeAll(async () => {
    await prepareDemoSeededDb(FROZEN_REFERENCE_INSTANT);
  }, 60_000);

  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(FROZEN_REFERENCE_INSTANT));
    const handle = await createDemoSeededDb(FROZEN_REFERENCE_INSTANT);
    sqliteExec = handle.sqlite.exec.bind(handle.sqlite);
    refDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(FROZEN_REFERENCE_INSTANT));
    db = handle.db;
    close = handle.close;
    setTestDbOverride(db);
  }, 60_000);

  afterEach(() => {
    setTestDbOverride(null);
    close();
    vi.useRealTimers();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it("carries the Z12-34 personas: Priya Nair, a no-plan client, push off, reminders paused, days around today", () => {
    const one = (sql: string) => sqliteExec(sql)[0]?.values[0]?.[0];
    const rel = (email: string) =>
      `(SELECT cr.id FROM coaching_relationships cr JOIN user_identities ui ON ui.user_id = cr.trainee_user_id WHERE ui.email_norm = '${email}')`;

    // The trainee Priya of the mocks; the trainer Priya Malhotra keeps her own name.
    expect(one("SELECT display_name FROM trainee_profiles WHERE user_id = (SELECT user_id FROM user_identities WHERE email_norm = 'tanvi.attention@demo.fitbud.test')")).toBe("Priya Nair");
    expect(one("SELECT count(*) FROM trainee_profiles WHERE display_name = 'Priya Sharma'")).toBe(0);
    expect(one("SELECT display_name FROM trainer_profiles WHERE user_id = (SELECT user_id FROM user_identities WHERE email_norm = 'priya.coach@demo.fitbud.test')")).toBe("Priya Malhotra");

    // No-plan trainee: active relationship, no plan at all.
    const harpreet = rel("harpreet.ready@demo.fitbud.test");
    expect(one(`SELECT status FROM coaching_relationships WHERE id = ${harpreet}`)).toBe("active");
    expect(one(`SELECT count(*) FROM plans WHERE coaching_relationship_id = ${harpreet}`)).toBe(0);

    // Push off: preference off and no usable device token.
    const ishita = "(SELECT user_id FROM user_identities WHERE email_norm = 'ishita.pushoff@demo.fitbud.test')";
    expect(one(`SELECT push_enabled FROM notification_preferences WHERE user_id = ${ishita}`)).toBe(0);
    expect(one(`SELECT count(*) FROM device_tokens WHERE user_id = ${ishita} AND status = 'active'`)).toBe(0);

    // Reminders paused, until a date after the reference instant.
    const paused = sqliteExec(
      "SELECT mode, paused_until FROM reminder_states WHERE trainee_user_id = (SELECT user_id FROM user_identities WHERE email_norm = 'farhan.paused@demo.fitbud.test')",
    )[0]?.values[0];
    expect(paused?.[0]).toBe("paused");
    expect(String(paused?.[1]) > FROZEN_REFERENCE_INSTANT).toBe(true);

    // Past and future days exist around the reference day for an active planned client.
    const aarav = rel("aarav.ontrack@demo.fitbud.test");
    for (let offset = -3; offset <= 3; offset += 1) {
      const day = addDays(refDate, offset);
      expect(
        Number(one(`SELECT count(*) FROM meal_assignments WHERE coaching_relationship_id = ${aarav} AND local_date = '${day}'`)),
        `meals on ${day} (${offset})`,
      ).toBeGreaterThan(0);
    }
  });

  it("reseeding leaves everything the demo seed does not own (library, lookups, global templates, schema) untouched", async () => {
    const handle = await createMemoryDb({ foreignKeys: true, librarySeed: true });
    try {
      const passwordHash = await hashPassword(DEMO_PASSWORD_PLAINTEXT);
      const sql = buildDemoSeedSql({
        referenceInstant: FROZEN_REFERENCE_INSTANT,
        passwordHash,
        libraryIndex: loadDemoLibraryIndex(handle.sqlite),
      });
      const owned = new Set([...sql.matchAll(/^(?:INSERT INTO|DELETE FROM|UPDATE) (\w+)/gm)].map((m) => m[1]));
      const rowsOf = (query: string) => (handle.sqlite.exec(query)[0]?.values ?? []).map((r) => JSON.stringify(r));
      const fingerprint = () => {
        const tables = rowsOf("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
          .map((r) => String(JSON.parse(r)[0]))
          .filter((name) => !owned.has(name) && !/_fts_(data|idx|config|docsize|content)$/.test(name));
        const out: Record<string, string[]> = {
          schema: rowsOf("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name"),
        };
        for (const name of tables) out[name] = rowsOf(`SELECT * FROM "${name}"`).sort();
        return out;
      };
      handle.sqlite.exec(sql);
      const before = fingerprint();
      // The library and lookups are really there, so equality below is not vacuous.
      expect(before.exercise_library_items?.length ?? 0).toBeGreaterThan(100);
      expect(before.food_library_items?.length ?? 0).toBeGreaterThan(100);
      handle.sqlite.exec(sql);
      expect(fingerprint()).toEqual(before);
    } finally {
      handle.close();
    }
  }, 120_000);

  it("gives the same day offsets whatever the run date (two fake now values)", async () => {
    const offsetsAt = async (instant: string) => {
      const handle = await createMemoryDb({ foreignKeys: true, librarySeed: true });
      try {
        const sql = buildDemoSeedSql({
          referenceInstant: instant,
          passwordHash: await hashPassword(DEMO_PASSWORD_PLAINTEXT),
          libraryIndex: loadDemoLibraryIndex(handle.sqlite),
        });
        handle.sqlite.exec(sql);
        const ref = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
        const days = (handle.sqlite.exec(
          `SELECT DISTINCT local_date FROM meal_assignments WHERE coaching_relationship_id = (SELECT cr.id FROM coaching_relationships cr JOIN user_identities ui ON ui.user_id = cr.trainee_user_id WHERE ui.email_norm = 'aarav.ontrack@demo.fitbud.test')`,
        )[0]?.values ?? []).map((r) => String(r[0]));
        const dayMs = 86_400_000;
        return days.map((d) => Math.round((Date.parse(d) - Date.parse(ref)) / dayMs)).sort((a, b) => a - b);
      } finally {
        handle.close();
      }
    };
    const first = await offsetsAt("2026-10-17T14:30:00.000Z");
    const second = await offsetsAt("2026-12-03T02:10:00.000Z");
    expect(second).toEqual(first);
    expect(first.slice(0, 1)[0]).toBeLessThanOrEqual(-3);
    expect(first[first.length - 1]).toBe(6);
    for (let offset = -3; offset <= 3; offset += 1) expect(first).toContain(offset);
  }, 180_000);

  it(
    "applies twice with stable counts and valid foreign keys",
    async () => {
      const handle = await createMemoryDb({ foreignKeys: true, librarySeed: true });
      try {
        const passwordHash = await hashPassword(DEMO_PASSWORD_PLAINTEXT);
        const libraryIndex = loadDemoLibraryIndex(handle.sqlite);
        const sql = buildDemoSeedSql({
          referenceInstant: FROZEN_REFERENCE_INSTANT,
          passwordHash,
          libraryIndex,
        });
        handle.sqlite.exec(sql);
        assertNoForeignKeyViolations(handle.sqlite);
        const users1 =
          handle.sqlite.exec("SELECT COUNT(*) FROM users")[0]?.values[0]?.[0];
        handle.sqlite.exec(sql);
        const users2 =
          handle.sqlite.exec("SELECT COUNT(*) FROM users")[0]?.values[0]?.[0];
        expect(users2).toBe(users1);
      } finally {
        handle.close();
      }
    },
    180_000,
  );

  it("logs in every demo account with the dev password", async () => {
    for (const account of [...DEMO_ACCOUNTS, ...DEMO_EXTRA_ACCOUNTS]) {
      if (account.role === "invite") continue;
      const token = await login(account.email);
      expect(token.length).toBeGreaterThan(10);
    }
  });

  it("covers persona states via API queries", async () => {
    const rahulToken = await login("rahul.coach@demo.fitbud.test");
    const rahulHeaders = {
      Authorization: `Bearer ${rahulToken}`,
      "x-fitbud-role": "trainer",
    };

    const attention = await app.request(
      "/exceptions/attention?groupBy=relationship&limit=50",
      { headers: rahulHeaders },
      testEnv(),
    );
    expect(attention.status).toBe(200);
    const attentionBody = (await attention.json()) as {
      data: {
        groups?: Array<{
          relationshipId: string;
          traineeDisplayName: string;
          items: Array<{ type: string; severity: string; status: string }>;
        }>;
      };
    };
    expect((attentionBody.data.groups ?? []).length).toBeGreaterThan(0);

    const clients = await app.request("/clients", { headers: rahulHeaders }, testEnv());
    const clientsText = await clients.text();
    expect(clients.status, clientsText).toBe(200);
    const clientsBody = JSON.parse(clientsText) as {
      data: { facets: { status: Record<string, number> }; items: unknown[] };
    };
    expect(clientsBody.data.facets.status.ended ?? 0).toBeGreaterThanOrEqual(1);

    const coachAsks = await app.request(
      "/coach-asks?status=open",
      { headers: rahulHeaders },
      testEnv(),
    );
    expect(coachAsks.status).toBe(200);

    const feed = await app.request("/activity/feed", { headers: rahulHeaders }, testEnv());
    expect(feed.status).toBe(200);

    const aaravToken = await login("aarav.ontrack@demo.fitbud.test");
    const traineeHeaders = {
      Authorization: `Bearer ${aaravToken}`,
      "x-fitbud-role": "trainee",
    };
    const day = await app.request(
      `/me/day/${refDate}`,
      { headers: traineeHeaders },
      testEnv(),
    );
    expect(day.status).toBe(200);
    const week = await app.request("/me/week", { headers: traineeHeaders }, testEnv());
    expect(week.status).toBe(200);
    const notes = await app.request("/me/coach-notes", { headers: traineeHeaders }, testEnv());
    expect(notes.status).toBe(200);
    const mealTimes = await app.request("/me/meal-times", { headers: traineeHeaders }, testEnv());
    expect(mealTimes.status).toBe(200);

    const slipping = await app.request(
      "/clients?adherenceState=needs_attention",
      { headers: rahulHeaders },
      testEnv(),
    );
    expect(slipping.status).toBe(200);
    const slipBody = (await slipping.json()) as {
      data: { items: Array<{ traineeDisplayName: string; adherenceState: string }> };
    };
    expect(
      slipBody.data.items.some((i) =>
        i.traineeDisplayName.toLowerCase().includes("rohan"),
      ),
    ).toBe(true);

    expect(
      sqliteExec(`SELECT COUNT(*) FROM reminder_states WHERE mode='paused'`)[0]
        ?.values[0]?.[0],
    ).toBe(1);

    const onboarding = await app.request(
      "/clients?adherenceState=not_available",
      { headers: rahulHeaders },
      testEnv(),
    );
    const onboardingBody = (await onboarding.json()) as {
      data: { items: Array<{ traineeDisplayName: string }> };
    };
    expect(
      onboardingBody.data.items.some((i) =>
        i.traineeDisplayName.toLowerCase().includes("vikram"),
      ),
    ).toBe(true);

    const reengagement = await app.request(
      "/notifications/reengagement-candidates",
      { headers: rahulHeaders },
      testEnv(),
    );
    expect(reengagement.status).toBe(200);

    for (const account of DEMO_ACCOUNTS) {
      const persona = personaByEmail(account.email);
      expect(persona?.key).toBe(account.state);
    }

    const rohanToken = await login("rohan.slipping@demo.fitbud.test");
    const rohanClient = await app.request(
      "/clients",
      {
        headers: {
          Authorization: `Bearer ${rohanToken}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    expect(rohanClient.status).toBe(403);

    const rohanRelRows = sqliteExec(
      `SELECT cr.id FROM coaching_relationships cr
       JOIN users u ON u.id = cr.trainee_user_id
       JOIN user_identities ui ON ui.user_id = u.id
       WHERE ui.email_norm = 'rohan.slipping@demo.fitbud.test'`,
    );
    const rohanRelId = String(rohanRelRows[0]?.values[0]?.[0] ?? "");
    expect(rohanRelId.length).toBeGreaterThan(10);
    const dbTypes = sqliteExec(
      `SELECT DISTINCT type FROM exceptions WHERE coaching_relationship_id = '${rohanRelId.replace(/'/g, "''")}'`,
    );
    for (const expected of [
      "missed_workout",
      "skipped_workout",
      "overdue_meal",
      "skipped_meal",
      "meal_deviation",
      "overdue_checkin",
    ]) {
      expect(
        dbTypes[0]?.values.some((row) => row[0] === expected),
      ).toBe(true);
    }

    const relRows = sqliteExec(
      `SELECT cr.id FROM coaching_relationships cr
       JOIN users u ON u.id = cr.trainee_user_id
       JOIN user_identities ui ON ui.user_id = u.id
       WHERE ui.email_norm = 'farhan.paused@demo.fitbud.test'`,
    );
    const farhanRid = String(relRows[0]?.values[0]?.[0] ?? "");
    const responsiveness = await app.request(
      `/notifications/relationships/${farhanRid}/responsiveness?days=14`,
      {
        headers: {
          Authorization: `Bearer ${rahulToken}`,
          "x-fitbud-role": "trainer",
        },
      },
      testEnv(),
    );
    expect(responsiveness.status).toBe(200);
    const respBody = (await responsiveness.json()) as {
      data: { label: string };
    };
    expect(respBody.data.label).toBe("reminders_paused");
  });

  it(
    "serves contract-valid meal and diet read models for every demo trainee",
    async () => {
      const windowFrom = addDays(refDate, -7);
      const windowTo = addDays(refDate, 7);
      for (const account of DEMO_ACCOUNTS) {
        if (account.role !== "trainee") continue;
        const token = await login(account.email);
        const relRows = sqliteExec(
          `SELECT cr.id FROM coaching_relationships cr
           JOIN users u ON u.id = cr.trainee_user_id
           JOIN user_identities ui ON ui.user_id = u.id
           WHERE ui.email_norm = '${account.email.replace(/'/g, "''")}'
           ORDER BY cr.started_at DESC LIMIT 1`,
        );
        const relationshipId = String(relRows[0]?.values[0]?.[0] ?? "");
        expect(relationshipId.length, account.email).toBeGreaterThan(10);
        const headers = {
          Authorization: `Bearer ${token}`,
          "x-fitbud-role": "trainee",
        };
        const assignments = await app.request(
          `/meals/relationships/${relationshipId}/assignments?fromDate=${windowFrom}&toDate=${windowTo}`,
          { headers },
          testEnv(),
        );
        const assignmentsText = await assignments.text();
        expect(assignments.status, `${account.email} assignments: ${assignmentsText}`).toBe(
          200,
        );
        mealAssignmentListResponseSchema.parse(JSON.parse(assignmentsText).data);

        const compliance = await app.request(
          `/meals/relationships/${relationshipId}/compliance?fromDate=${windowFrom}&toDate=${windowTo}`,
          { headers },
          testEnv(),
        );
        const complianceText = await compliance.text();
        expect(compliance.status, account.email).toBe(200);
        mealComplianceSummaryResponseSchema.parse(JSON.parse(complianceText).data);

        const day = await app.request(`/me/day/${refDate}`, { headers }, testEnv());
        const dayText = await day.text();
        expect(
          [200, 404].includes(day.status),
          `${account.email} /me/day: ${dayText}`,
        ).toBe(true);
        if (day.status === 200) {
          meDayResponseSchema.parse(JSON.parse(dayText).data);
        }
      }

      const lakshmiToken = await login("lakshmi.foods@demo.fitbud.test");
      const foodSearch = await app.request(
        "/me/foods/search?q=chapati&limit=5",
        {
          headers: {
            Authorization: `Bearer ${lakshmiToken}`,
            "x-fitbud-role": "trainee",
          },
        },
        testEnv(),
      );
      expect(foodSearch.status).toBe(200);
      const searchBody = (await foodSearch.json()) as {
        data: { items: Array<{ id: string; defaultServingId: string | null }> };
      };
      const foodId = searchBody.data.items[0]?.id;
      expect(foodId).toBeTruthy();
      expect(searchBody.data.items[0]?.defaultServingId).toBeTruthy();
      const detail = await app.request(
        `/me/foods/${foodId}`,
        {
          headers: {
            Authorization: `Bearer ${lakshmiToken}`,
            "x-fitbud-role": "trainee",
          },
        },
        testEnv(),
      );
      expect(detail.status).toBe(200);
      const detailBody = (await detail.json()) as {
        data: { servings: Array<{ isDefault: boolean }> };
      };
      expect(detailBody.data.servings.length).toBeGreaterThan(1);
    },
    180_000,
  );

  it("seeds roster meta: profiles, staggered check-ins, plan shape, reminders", async () => {
    const rows = (sql: string) => sqliteExec(sql)[0]?.values ?? [];
    const traineeRel = (email: string) =>
      String(
        rows(
          `SELECT cr.id FROM coaching_relationships cr
           JOIN user_identities ui ON ui.user_id = cr.trainee_user_id
           WHERE ui.email_norm = '${email}'`,
        )[0]?.[0] ?? "",
      );

    expect(
      rows(
        `SELECT COUNT(*) FROM trainee_profiles tp
         JOIN user_roles ur ON ur.user_id = tp.user_id AND ur.role = 'trainee'
         WHERE tp.date_of_birth IS NULL OR tp.gender IS NULL`,
      )[0]?.[0],
    ).toBe(0);
    const rohanProfile = rows(
      `SELECT tp.date_of_birth, tp.gender FROM trainee_profiles tp
       JOIN user_identities ui ON ui.user_id = tp.user_id
       WHERE ui.email_norm = 'rohan.slipping@demo.fitbud.test'`,
    )[0];
    expect(rohanProfile?.[1]).toBe("Male");
    const rohanAge =
      Number(refDate.slice(0, 4)) - Number(String(rohanProfile?.[0]).slice(0, 4));
    expect([29, 30]).toContain(rohanAge);

    const longAnswer = String(
      rows(
        `SELECT answers_json FROM onboarding_form_responses r
         JOIN coaching_relationships cr ON cr.id = r.coaching_relationship_id
         JOIN user_identities ui ON ui.user_id = cr.trainee_user_id
         WHERE ui.email_norm = 'sneha.review@demo.fitbud.test'`,
      )[0]?.[0],
    );
    const answers = JSON.parse(longAnswer) as Record<string, string>;
    expect(Object.keys(answers).sort()).toEqual(
      ["goals", "limitations", "preferences", "relevant_history", "schedule"].sort(),
    );
    expect(answers.relevant_history!.split("\n").length).toBeGreaterThan(6);

    const nextDates = rows(
      `SELECT DISTINCT local_date FROM checkins WHERE record_status='draft' AND local_date > '${refDate}'`,
    ).map((row) => String(row[0]));
    expect(nextDates.length).toBeGreaterThanOrEqual(5);
    const rohanNext = rows(
      `SELECT local_date FROM checkins WHERE id = '${demoUuid("checkin", "rohan.slipping@demo.fitbud.test-next")}'`,
    )[0]?.[0];
    expect(new Date(`${String(rohanNext)}T12:00:00Z`).getUTCDay()).toBe(5);
    const rohanRel = traineeRel("rohan.slipping@demo.fitbud.test");
    expect(
      Number(
        rows(
          `SELECT COUNT(*) FROM checkins c JOIN checkin_reviews r ON r.checkin_id = c.id
           WHERE c.coaching_relationship_id = '${rohanRel}'
             AND c.record_status = 'submitted'
             AND strftime('%w', c.local_date) = '5'`,
        )[0]?.[0],
      ),
    ).toBeGreaterThanOrEqual(1);

    expect(
      Number(
        rows(
          `SELECT COUNT(*) FROM notifications
           WHERE coaching_relationship_id = '${rohanRel}' AND notification_type = 'meal_reminder'`,
        )[0]?.[0],
      ),
    ).toBeGreaterThanOrEqual(3);
    expect(
      Number(
        rows(
          `SELECT COUNT(*) FROM notifications
           WHERE coaching_relationship_id = '${rohanRel}'
             AND notification_type IN ('trainer_note_shared','checkin_reviewed','workout_reminder')`,
        )[0]?.[0],
      ),
    ).toBeGreaterThanOrEqual(3);
    expect(
      Number(
        rows(
          `SELECT COUNT(*) FROM notification_preferences WHERE quiet_hours_start IS NOT NULL`,
        )[0]?.[0],
      ),
    ).toBeGreaterThanOrEqual(2);

    expect(
      rows(`SELECT title FROM plans WHERE coaching_relationship_id = '${rohanRel}'`)[0]?.[0],
    ).toBe("Fat loss \u00b7 Phase 2");
    const rohanStarted = String(
      rows(`SELECT started_at FROM coaching_relationships WHERE id = '${rohanRel}'`)[0]?.[0],
    ).slice(0, 10);
    expect(
      (Date.parse(`${refDate}T00:00:00Z`) - Date.parse(`${rohanStarted}T00:00:00Z`)) /
        86_400_000,
    ).toBeGreaterThanOrEqual(38);

    const content = JSON.parse(
      String(
        rows(
          `SELECT content_json FROM plan_versions WHERE status = 'effective' AND plan_id = (SELECT id FROM plans WHERE coaching_relationship_id = '${rohanRel}')`,
        )[0]?.[0],
      ),
    ) as PlanContent;
    expect(content.workoutDays.map((day) => day.weekday)).toEqual([1, 2, 4, 6]);
    let kcal = 0;
    let protein = 0;
    for (const meal of content.mealPrescriptions) {
      for (const item of meal.items ?? []) {
        kcal += (item.calculated.energyKcalScaled ?? 0) / NUTRIENT_SCALE;
        protein += (item.calculated.proteinScaled ?? 0) / NUTRIENT_SCALE;
      }
    }
    expect(kcal).toBeGreaterThan(1700);
    expect(kcal).toBeLessThan(2000);
    expect(protein).toBeGreaterThanOrEqual(90);
    expect(protein).toBeLessThanOrEqual(140);

    // Original accounts keep 3 sessions/week; generated clients follow their template (1–6).
    const legacyEmails = new Set(DEMO_ACCOUNTS.map((a) => a.email));
    const sessions = rows(
      `SELECT ui.email_norm, we.sessions_per_week FROM coaching_relationships cr
       JOIN user_identities ui ON ui.user_id = cr.trainee_user_id
       JOIN coaching_configurations cc ON cc.coaching_relationship_id = cr.id
       JOIN workout_expectations we ON we.coaching_configuration_id = cc.id`,
    );
    const mismatched = sessions.filter((row) =>
      legacyEmails.has(String(row[0])) ? Number(row[1]) !== 3 : Number(row[1]) < 1 || Number(row[1]) > 6,
    );
    expect(mismatched).toEqual([]);

    const rohanToken = await login("rahul.coach@demo.fitbud.test");
    const responsiveness = await app.request(
      `/notifications/relationships/${rohanRel}/responsiveness?days=14`,
      {
        headers: {
          Authorization: `Bearer ${rohanToken}`,
          "x-fitbud-role": "trainer",
        },
      },
      testEnv(),
    );
    expect(responsiveness.status).toBe(200);
    const respBody = (await responsiveness.json()) as { data: { label: string } };
    expect(respBody.data.label).not.toBe("not_enough_data");
  }, 120_000);

  it("does not reference wiped legacy library foods without seed_version", () => {
    const rows = sqliteExec(
      `SELECT COUNT(*) FROM food_library_items f
       JOIN plan_versions pv ON pv.content_json LIKE '%' || f.id || '%'
       WHERE f.ownership='global' AND f.seed_version IS NULL`,
    );
    expect(rows[0]?.values[0]?.[0]).toBe(0);
  });

  it("trainer week todayNutrition macros match trainee assigned+logged for Rohan and Aarav", async () => {
    const { dayMacrosFromScaledItems, unscaleNutrient } = await import(
      "@fitbud/core"
    );
    const trainerToken = await login("rahul.coach@demo.fitbud.test");
    const traineeRel = (email: string) => {
      const rows = sqliteExec(
        `SELECT cr.id FROM coaching_relationships cr
         JOIN user_identities ui ON ui.user_id = cr.trainee_user_id
         WHERE ui.email_norm = '${email}'`,
      )[0]?.values;
      return String(rows?.[0]?.[0] ?? "");
    };
    const cases = [
      "rohan.slipping@demo.fitbud.test",
      "aarav.ontrack@demo.fitbud.test",
    ] as const;

    for (const email of cases) {
      const rel = traineeRel(email);
      expect(rel.length, email).toBeGreaterThan(10);
      const weekRes = await app.request(
        `/workspaces/relationships/${rel}/week`,
        {
          headers: {
            Authorization: `Bearer ${trainerToken}`,
            "x-fitbud-role": "trainer",
          },
        },
        testEnv(),
      );
      expect(weekRes.status, await weekRes.clone().text()).toBe(200);
      const weekBody = (await weekRes.json()) as {
        data: {
          todayNutrition: {
            date: string;
            logged: {
              kcal: number;
              proteinG: number;
              carbsG: number;
              fatG: number;
            };
            assigned: {
              kcal: number;
              proteinG: number;
              carbsG: number;
              fatG: number;
            } | null;
          };
        };
      };
      const today = weekBody.data.todayNutrition.date;
      const trainerLogged = weekBody.data.todayNutrition.logged;
      const trainerAssigned = weekBody.data.todayNutrition.assigned;

      const traineeToken = await login(email);
      const dayRes = await app.request(`/me/day/${today}`, {
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "x-fitbud-role": "trainee",
        },
      }, testEnv());
      expect(dayRes.status, await dayRes.clone().text()).toBe(200);
      const dayBody = (await dayRes.json()) as {
        data: { totals: { kcalScaled: number } };
      };
      const traineeLoggedKcal = unscaleNutrient(dayBody.data.totals.kcalScaled);
      expect(
        traineeLoggedKcal,
        `${email}: trainer week logged kcal ${trainerLogged.kcal} vs trainee /me/day ${traineeLoggedKcal}`,
      ).toBe(trainerLogged.kcal);

      const mealsRes = await app.request(
        `/meals/relationships/${rel}/assignments?fromDate=${today}&toDate=${today}`,
        {
          headers: {
            Authorization: `Bearer ${traineeToken}`,
            "x-fitbud-role": "trainee",
          },
        },
        testEnv(),
      );
      expect(mealsRes.status, await mealsRes.clone().text()).toBe(200);
      const mealsBody = (await mealsRes.json()) as {
        data: {
          items: Array<{
            status: string;
            prescription: {
              items: Array<{
                calculated?: {
                  energyKcalScaled: number | null;
                  proteinScaled: number | null;
                  carbsScaled: number | null;
                  fatScaled: number | null;
                  partial?: boolean;
                } | null;
              }>;
            };
          }>;
        };
      };
      const assignedItems = mealsBody.data.items.flatMap((meal) =>
        meal.prescription.items.map((item) => item.calculated ?? null),
      );
      const traineeAssigned = dayMacrosFromScaledItems(assignedItems);
      if (trainerAssigned) {
        expect(
          traineeAssigned.proteinG,
          `${email}: assigned protein trainer ${trainerAssigned.proteinG} vs trainee ${traineeAssigned.proteinG}`,
        ).toBe(trainerAssigned.proteinG);
        expect(
          traineeAssigned.fatG,
          `${email}: assigned fat trainer ${trainerAssigned.fatG} vs trainee ${traineeAssigned.fatG}`,
        ).toBe(trainerAssigned.fatG);
        expect(traineeAssigned.kcal).toBe(trainerAssigned.kcal);
      }
    }
  }, 120_000);

  describe("realistic world (SEED_DESIGN.md)", () => {
    const q = (sql: string) => sqliteExec(sql)[0]?.values ?? [];
    const one = (sql: string) => Number(q(sql)[0]?.[0] ?? 0);
    const relOf = (email: string) =>
      String(
        q(`SELECT cr.id FROM coaching_relationships cr JOIN user_identities ui ON ui.user_id = cr.trainee_user_id WHERE ui.email_norm = '${email}'`)[0]?.[0] ?? "",
      );

    it("keeps original account ids and emails stable", () => {
      for (const account of DEMO_ACCOUNTS) {
        if (account.role === "invite") continue;
        expect(one(`SELECT COUNT(*) FROM user_identities WHERE user_id = '${demoUuid("user", account.email)}' AND email = '${account.email}'`), account.email).toBe(1);
      }
      expect(one("SELECT COUNT(*) FROM users")).toBe(
        [...DEMO_ACCOUNTS, ...DEMO_EXTRA_ACCOUNTS].filter((a) => a.role !== "invite").length,
      );
    });

    // Two full seed builds (~3 s idle); explicit limit matches the 30 s hook backstop so a
    // loaded machine cannot trip the 5 s default. Library ids come from this test's seeded
    // copy (global library rows are identical to a fresh library seed).
    it("is deterministic for a fixed reference instant", () => {
      const libraryIndex = loadDemoLibraryIndex({ exec: sqliteExec });
      const build = () => buildDemoSeedSql({ referenceInstant: FROZEN_REFERENCE_INSTANT, passwordHash: "x", libraryIndex });
      expect(build()).toBe(build());
    }, 30_000);

    it("seeds templates a trainer can save: each holds only its own kind of content", () => {
      const rows = q("SELECT title, template_type, content_json FROM plan_templates");
      expect(rows.length).toBeGreaterThan(0);
      const mixed = rows
        .filter(([, type, content]) =>
          !planContentMatchesTemplateType(
            planContentSchema.parse(JSON.parse(String(content))),
            String(type) as PlanTemplateType,
          ),
        )
        .map(([title]) => title);
      expect(mixed).toEqual([]);
    });

    it("gives Rahul the template library, Priya a copy, Nova nothing", () => {
      const count = (email: string, table: string) =>
        one(`SELECT COUNT(*) FROM ${table} WHERE ownership = 'trainer' AND trainer_user_id = '${demoUuid("user", email)}'`);
      // Rahul also keeps the two legacy E2E templates (rahul-workout / rahul-diet).
      const rahul = "rahul.coach@demo.fitbud.test";
      const priya = "priya.coach@demo.fitbud.test";
      expect(count(priya, "plan_templates")).toBeGreaterThanOrEqual(WORKOUT_TEMPLATES.length + DIET_TEMPLATES.length);
      expect(count(rahul, "plan_templates")).toBe(count(priya, "plan_templates") + 2);
      for (const table of ["onboarding_form_templates", "checkin_form_templates"]) {
        expect(count(rahul, table), table).toBeGreaterThan(0);
        expect(count(priya, table), table).toBe(count(rahul, table));
      }
      for (const table of ["plan_templates", "onboarding_form_templates", "checkin_form_templates"]) {
        expect(count("nova.coach@demo.fitbud.test", table), table).toBe(0);
      }
      expect(one(`SELECT COUNT(*) FROM coaching_relationships WHERE trainer_user_id = '${demoUuid("user", "nova.coach@demo.fitbud.test")}'`)).toBe(0);
    });

    it("gives every seeded trainer except first-run Nova a WhatsApp number", () => {
      const one = (sql: string) => sqliteExec(sql)[0]?.values[0]?.[0];
      const numberOf = (email: string) =>
        one(
          `SELECT whatsapp_e164 FROM trainer_profiles WHERE user_id = (SELECT user_id FROM user_identities WHERE email_norm = '${email}')`,
        );
      expect(numberOf("rahul.coach@demo.fitbud.test")).toMatch(/^\+91\d{10}$/);
      expect(numberOf("priya.coach@demo.fitbud.test")).toMatch(/^\+91\d{10}$/);
      expect(numberOf("karan.dual@demo.fitbud.test")).toMatch(/^\+91\d{10}$/);
      expect(numberOf("nova.coach@demo.fitbud.test")).toBeNull();
    });

    it("fills the numeric load columns for every seeded set from its labels (Z6-1)", () => {
      const rows = q(
        "SELECT id, prescribed_load_label, actual_load_label, prescribed_load_kg, actual_load_kg, load_kind FROM set_executions",
      );
      expect(rows.length).toBeGreaterThan(0);
      const kgLabel = /^(\d+(?:\.\d+)?) kg$/;
      let kgLabels = 0;
      const kinds = new Set<string>();
      for (const [id, prescribedLabel, actualLabel, prescribedKg, actualKg, kind] of rows) {
        kinds.add(String(kind));
        const prescribed = kgLabel.exec(String(prescribedLabel ?? ""));
        const actual = kgLabel.exec(String(actualLabel ?? ""));
        if (prescribed) {
          kgLabels += 1;
          expect(prescribedKg, String(id)).toBe(Number(prescribed[1]));
        }
        if (actual) {
          kgLabels += 1;
          expect(actualKg, String(id)).toBe(Number(actual[1]));
          expect(kind, String(id)).toBe("kg");
        }
        if (!prescribed) expect(prescribedKg, String(id)).toBeNull();
        if (!actual) expect(actualKg, String(id)).toBeNull();
        if (String(actualLabel) === "Bodyweight") expect(kind, String(id)).toBe("bodyweight");
      }
      expect(kgLabels).toBeGreaterThan(0);
      expect(kinds.has("kg")).toBe(true);
      expect(kinds.has("bodyweight")).toBe(true);
    });

    it("leaves photos empty", () => {
      expect(one("SELECT COUNT(*) FROM media_assets")).toBe(0);
      expect(one("SELECT COUNT(*) FROM meal_compliance WHERE media_asset_id IS NOT NULL")).toBe(0);
      expect(one("SELECT COUNT(*) FROM measurements WHERE media_asset_id IS NOT NULL")).toBe(0);
    });

    it("models Imran's break as a pause + reactivation with notes", () => {
      const rel = relOf("imran.nightshift@demo.fitbud.test");
      expect(one(`SELECT COUNT(*) FROM coaching_relationships WHERE id = '${rel}' AND status = 'active' AND reactivated_at IS NOT NULL`)).toBe(1);
      expect(one(`SELECT COUNT(*) FROM coaching_relationships cr JOIN user_identities ui ON ui.user_id = cr.trainee_user_id WHERE ui.email_norm = 'imran.nightshift@demo.fitbud.test'`)).toBe(1);
      const notes = q(`SELECT body FROM trainer_notes WHERE coaching_relationship_id = '${rel}'`).map((r) => String(r[0]));
      expect(notes.some((b) => /pause/i.test(b))).toBe(true);
      expect(notes.some((b) => /reactivated/i.test(b))).toBe(true);
    });

    it("has believable nutrition, weights and no negatives", () => {
      const plans = q("SELECT content_json FROM plan_versions");
      for (const [json] of plans) {
        const content = JSON.parse(String(json)) as PlanContent;
        if (content.mealPrescriptions.length === 0) continue;
        let kcal = 0;
        for (const meal of content.mealPrescriptions) for (const item of meal.items ?? []) kcal += (item.calculated.energyKcalScaled ?? 0) / NUTRIENT_SCALE;
        expect(kcal).toBeGreaterThan(1000);
        expect(kcal).toBeLessThan(3800);
      }
      expect(one("SELECT COUNT(*) FROM meal_compliance WHERE kcal_scaled < 0 OR protein_scaled < 0 OR carbs_scaled < 0 OR fat_scaled < 0")).toBe(0);
      expect(one("SELECT COUNT(*) FROM measurements WHERE value <= 0")).toBe(0);
      expect(one("SELECT COUNT(*) FROM measurements WHERE type = 'body_weight_kg' AND (value < 40 OR value > 140)")).toBe(0);
      expect(one(`SELECT COUNT(*) FROM meal_compliance WHERE logged_at > '${FROZEN_REFERENCE_INSTANT}'`)).toBe(0);
      expect(one(`SELECT COUNT(*) FROM workout_executions WHERE created_at > '${FROZEN_REFERENCE_INSTANT}'`)).toBe(0);
    });

    it("keeps every seeded meal quantity inside the plan contract (QS1)", () => {
      // planContentSchema caps a calculated item's quantityScaled at 100 units; one item over it
      // made replenishRollingHorizons throw a ZodError on every cron for that client.
      const max = NUTRIENT_SCALE * 100;
      const sources: Array<[string, string]> = [
        ["plan_versions", "SELECT id, content_json FROM plan_versions"],
        ["plan_templates", "SELECT id, content_json FROM plan_templates"],
        ["meal_assignments", "SELECT id, meal_prescription_json FROM meal_assignments"],
      ];
      const outOfRange: string[] = [];
      let checked = 0;
      for (const [table, sql] of sources) {
        for (const [id, json] of q(sql)) {
          for (const match of String(json).matchAll(/"quantityScaled":(-?[\d.e+]+)/g)) {
            checked += 1;
            const value = Number(match[1]);
            if (!Number.isInteger(value) || value <= 0 || value > max) outOfRange.push(`${table} ${String(id)}: ${match[1]}`);
          }
        }
      }
      expect(checked).toBeGreaterThan(1000);
      expect(outOfRange).toEqual([]);
      for (const [id, json] of q("SELECT id, content_json FROM plan_versions")) {
        const parsed = planContentSchema.safeParse(JSON.parse(String(json)));
        expect(parsed.success, `plan_versions ${String(id)}: ${parsed.success ? "" : parsed.error.message}`).toBe(true);
      }
    });

    it("lets the cron replenish every seeded client without a schema error (QS1)", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const watched = ["imran.nightshift@demo.fitbud.test", "rajesh.senior@demo.fitbud.test"].map(relOf);
        const horizon = (rel: string) =>
          String(q(`SELECT MAX(local_date) FROM meal_assignments WHERE coaching_relationship_id = '${rel}'`)[0]?.[0] ?? "");
        const before = watched.map(horizon);
        const later = new Date(Date.parse(FROZEN_REFERENCE_INSTANT) + 3 * 86_400_000).toISOString();
        const result = await replenishRollingHorizons(db, later);
        const failures = errors.mock.calls.map((c) => String(c[0])).filter((line) => line.includes("replenishment failed"));
        expect(failures).toEqual([]);
        expect(result.mealsCreated).toBeGreaterThan(0);
        watched.forEach((rel, i) => expect(horizon(rel) > (before[i] ?? ""), rel).toBe(true));
      } finally {
        errors.mockRestore();
      }
    });

    // Prescribed meal items as the generator wrote them: plan versions, templates and assignment snapshots.
    type SeededMeal = {
      instructions?: string | null;
      items?: Array<{
        serving?: { label: string; unit: string; conversionScaled?: number | null } | null;
        quantityScaled?: number;
        sourceFoodLibraryItemId?: string | null;
        sourceServingId?: string | null;
      }>;
    };
    const seededMeals = (): Array<{ where: string; meal: SeededMeal }> => {
      const out: Array<{ where: string; meal: SeededMeal }> = [];
      for (const table of ["plan_versions", "plan_templates"]) {
        for (const [id, json] of q(`SELECT id, content_json FROM ${table}`)) {
          const content = JSON.parse(String(json)) as { mealPrescriptions?: SeededMeal[] };
          for (const meal of content.mealPrescriptions ?? []) out.push({ where: `${table} ${String(id)}`, meal });
        }
      }
      for (const [id, json] of q("SELECT id, meal_prescription_json FROM meal_assignments")) {
        out.push({ where: `meal_assignments ${String(id)}`, meal: JSON.parse(String(json)) as SeededMeal });
      }
      return out;
    };
    const QS1_FOODS = ["sprouted-moong-chaat", "tea-black-brewed"];
    const foodIdsOf = (slugs: string[]) =>
      new Map(q(`SELECT id, slug FROM food_library_items WHERE ownership = 'global' AND slug IN (${slugs.map((s) => `'${s}'`).join(",")})`).map(([id, slug]) => [String(id), String(slug)]));

    it("never uses a plausible = 0 serving for a generated meal or logged food (QS1)", () => {
      const implausible = new Map(
        q(`SELECT s.id, f.slug || ' / ' || s.label FROM food_library_servings s JOIN food_library_items f ON f.id = s.food_library_item_id WHERE s.plausible = 0`).map(([id, name]) => [String(id), String(name)]),
      );
      // Library 2026.10.9 marks no serving plausible = 0, so the map may be empty; the guard stays.
      const used: string[] = [];
      let checked = 0;
      const note = (where: string, servingId: string | null | undefined) => {
        if (!servingId) return;
        checked += 1;
        const name = implausible.get(servingId);
        if (name) used.push(`${where}: ${name}`);
      };
      for (const { where, meal } of seededMeals()) for (const item of meal.items ?? []) note(where, item.sourceServingId);
      for (const [id, json] of q("SELECT id, items_json FROM meal_compliance WHERE items_json IS NOT NULL")) {
        for (const item of JSON.parse(String(json)) as Array<{ sourceServingId?: string | null }>) {
          note(`meal_compliance ${String(id)}`, item.sourceServingId);
        }
      }
      expect(checked).toBeGreaterThan(1000);
      expect(used.slice(0, 8)).toEqual([]);

      // Arjun's 130 g chaat used to land on 0.5 × the implausible INDB plate. 2026.10.9 dropped
      // that serving; the amount must still read as about 130 g on the gram serving.
      const arjun = relOf("arjun.attention@demo.fitbud.test");
      const chaatId = String(q("SELECT id FROM food_library_items WHERE ownership = 'global' AND slug = 'sprouted-moong-chaat'")[0]?.[0]);
      let chaatRows = 0;
      for (const [json] of q(`SELECT meal_prescription_json FROM meal_assignments WHERE coaching_relationship_id = '${arjun}'`)) {
        const meal = JSON.parse(String(json)) as SeededMeal;
        for (const item of meal.items ?? []) {
          if (String(item.sourceFoodLibraryItemId) !== chaatId) continue;
          chaatRows += 1;
          expect(item.serving?.unit).toBe("g");
          const units = (item.quantityScaled ?? 0) / NUTRIENT_SCALE;
          const gramsPerUnit = (item.serving?.conversionScaled ?? 0) / NUTRIENT_SCALE;
          const grams = units * gramsPerUnit;
          expect(grams).toBeGreaterThanOrEqual(90);
          expect(grams).toBeLessThanOrEqual(140);
        }
      }
      expect(chaatRows).toBeGreaterThan(50);
    });

    it("never logs a compliance item at the 100-unit cap on a gram serving (QS1)", () => {
      const capped: string[] = [];
      let checked = 0;
      for (const [id, json] of q("SELECT id, items_json FROM meal_compliance WHERE items_json IS NOT NULL")) {
        const items = JSON.parse(String(json)) as Array<{
          name?: string;
          quantityScaled?: number;
          serving?: { label?: string; unit?: string; conversionScaled?: number | null } | null;
        }>;
        for (const item of items) {
          if (item.quantityScaled == null || !item.serving) continue;
          checked += 1;
          if (item.serving.unit === "g" && item.quantityScaled === NUTRIENT_SCALE * 100) {
            capped.push(`meal_compliance ${String(id)}: ${item.name ?? "food"} × ${item.serving.label}`);
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
      expect(capped).toEqual([]);
    });

    it("keeps the instruction text in step with the serving for the QS1 foods", () => {
      const touched = foodIdsOf(QS1_FOODS);
      let checked = 0;
      const mismatched: string[] = [];
      for (const { where, meal } of seededMeals()) {
        // Only meals where the generator wrote instructions (library-seed templates carry none).
        if (!meal.instructions) continue;
        const items = meal.items ?? [];
        const parts = String(meal.instructions ?? "").split(" · ");
        items.forEach((item, index) => {
          if (!touched.has(String(item.sourceFoodLibraryItemId)) || !item.serving) return;
          checked += 1;
          // The generator writes one instruction part per item, in order.
          const part = items.length === parts.length ? (parts[index] ?? "") : "";
          const ok = item.serving.unit === "g" ? part === item.serving.label : part.includes(item.serving.unit);
          if (!ok) mismatched.push(`${where}: "${part}" vs ${item.serving.label}`);
        });
      }
      expect(checked).toBeGreaterThan(500);
      expect(mismatched.slice(0, 5)).toEqual([]);
    });

    it("caps meal amounts at the contract limit only for the known persona scales (QS1)", () => {
      const lib = loadDemoLibraryIndex({ exec: sqliteExec });
      // Catalogue templates at scale 1 must already fit; a 150 g gram-only item would fail here.
      // Known limit (I2b): library 2026.10.9 sells Greek yogurt by the gram only, so N09's
      // 170 g cup tops out at 100 units of "100 g" until the plan contract allows more.
      const knownTemplateClamps: Record<string, string[]> = { N09: ["yogurt-greek-plain-nonfat"] };
      for (const template of DIET_TEMPLATES) {
        const clamps: string[] = [];
        mealPrescriptionsFor(lib, template, { workout: null, diet: template.code, idKey: `qs1-${template.code}`, onClamp: (c) => clamps.push(c.slug) });
        expect(clamps, template.code).toEqual(knownTemplateClamps[template.code] ?? []);
      }
      const clamped = new Map<string, number[]>();
      for (const cfg of PERSONA_CONFIGS) {
        const chain = buildPlanChain({ lib, cfg, relId: `qs1-${cfg.email}`, refDate, legacyWindow: false, windowStart: refDate });
        for (const version of chain) {
          for (const clamp of version.quantityClamps) {
            expect(clamp.cappedUnits).toBe(100);
            // Tea is measured by volume in 2026.10.9, so its 1-unit serving is "100 ml".
            expect(["100 g", "100 ml"]).toContain(clamp.servingLabel);
            const key = `${cfg.email.split("@")[0]} ${clamp.slug}`;
            clamped.set(key, [...new Set([...(clamped.get(key) ?? []), clamp.requestedGrams])].sort((a, b) => a - b));
          }
        }
      }
      // Each is a 100 g template item × dietScale > 1; a new entry here means a template or scale grew past the cap.
      expect(Object.fromEntries([...clamped].sort())).toEqual({
        "arjun.attention sprouted-moong-chaat": [130],
        "farhan.paused yogurt-greek-plain-nonfat": [165, 170],
        "fatima.london yogurt-greek-plain-nonfat": [155],
        "imran.nightshift sprouted-moong-chaat": [105],
        "karan.dual tea-black-brewed": [110, 115],
        "kavya.ended tea-black-brewed": [110],
        "nikhil.reactivate sprouted-moong-chaat": [110],
        "rohan.slipping sprouted-moong-chaat": [110],
      });
    });

    it("keeps template grams × dietScale within the quantity cap and never silently clamps deviations (DV1)", () => {
      const lib = loadDemoLibraryIndex({ exec: sqliteExec });
      // activity.ts restaurant/logged_foods path: 150–300 g. None may clamp (generator throws if they do).
      for (const slug of DEMO_DEVIATION_FOOD_SLUGS) {
        expect(lib.foods[slug], slug).toBeTruthy();
        for (let grams = 150; grams <= 300; grams += 10) {
          const clamps: string[] = [];
          const dish = foodByGrams(lib, slug, grams, (c) => clamps.push(c.slug));
          expect(clamps, `${slug} @ ${grams}g`).toEqual([]);
          expect(dish.quantityScaled, `${slug} @ ${grams}g`).toBeLessThanOrEqual(MAX_QUANTITY_SCALED);
        }
      }
      // Persona diet steps: rounded template grams × dietScale must land ≤ the contract max.
      // The only allowed clamps are the QS1 100 g × dietScale > 1 cases and the N09 Greek
      // yogurt known limit, all pinned above.
      const allowedClamps = new Set([
        "arjun.attention sprouted-moong-chaat",
        "farhan.paused yogurt-greek-plain-nonfat",
        "fatima.london yogurt-greek-plain-nonfat",
        "imran.nightshift sprouted-moong-chaat",
        "karan.dual tea-black-brewed",
        "kavya.ended tea-black-brewed",
        "nikhil.reactivate sprouted-moong-chaat",
        "rohan.slipping sprouted-moong-chaat",
      ]);
      for (const cfg of PERSONA_CONFIGS) {
        for (const step of cfg.plan) {
          if (!step.diet) continue;
          const scale = step.dietScale ?? 1;
          const template = dietTemplate(step.diet);
          for (const meal of template.meals) {
            for (const item of meal.items) {
              const grams = Math.max(5, Math.round((item.grams * scale) / 5) * 5);
              const where = `${cfg.email} ${step.diet}×${scale} ${item.slug} ${grams}g`;
              const dish = foodByGrams(lib, item.slug, grams, (clamp) => {
                const key = `${cfg.email.split("@")[0]} ${clamp.slug}`;
                expect(allowedClamps.has(key), `unexpected clamp ${where}`).toBe(true);
                expect(clamp.cappedUnits).toBe(100);
              });
              expect(dish.quantityScaled, where).toBeLessThanOrEqual(MAX_QUANTITY_SCALED);
            }
          }
        }
      }
    });

    it("builds months of history for the generated clients", () => {
      for (const account of DEMO_EXTRA_ACCOUNTS) {
        if (account.state === "coaching_ready") continue;
        const rel = relOf(account.email);
        expect(one(`SELECT COUNT(*) FROM meal_assignments WHERE coaching_relationship_id = '${rel}'`), account.email).toBeGreaterThan(100);
        expect(one(`SELECT COUNT(*) FROM checkins WHERE coaching_relationship_id = '${rel}' AND record_status = 'submitted'`), account.email).toBeGreaterThan(2);
      }
    });

    it("keeps open exceptions under the per-client cap and the API invents none", async () => {
      const capped = q("SELECT coaching_relationship_id, COUNT(*) c FROM exceptions WHERE status IN ('active','acknowledged') GROUP BY 1 HAVING c > 10");
      // Farhan's legacy overlay predates the realistic world; only generated clients are held to the cap here.
      const generatedRels = new Set(DEMO_EXTRA_ACCOUNTS.map((a) => relOf(a.email)));
      expect(capped.filter((r) => generatedRels.has(String(r[0])))).toEqual([]);
      const before = one("SELECT COUNT(*) FROM exceptions");
      const trainerToken = await login("rahul.coach@demo.fitbud.test");
      const roster = await app.request("/clients", { headers: { Authorization: `Bearer ${trainerToken}`, "x-fitbud-role": "trainer" } }, testEnv());
      expect(roster.status).toBe(200);
      for (const account of DEMO_EXTRA_ACCOUNTS) {
        const token = await login(account.email);
        const res = await app.request(`/me/day/${refDate}`, { headers: { Authorization: `Bearer ${token}`, "x-fitbud-role": "trainee" } }, testEnv());
        expect(res.status, account.email).toBe(200);
        const text = await res.text();
        expect(text, account.email).not.toMatch(/"kcalScaled":-/);
      }
      expect(one("SELECT COUNT(*) FROM exceptions")).toBe(before);
    }, 120_000);
  });
});
