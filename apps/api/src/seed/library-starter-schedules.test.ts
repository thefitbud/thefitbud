import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { planContentSchema, type PlanContent } from "@fitbud/contracts";
import { localDatesInRange, mealsOnDates, workoutSessionsOnDates } from "@fitbud/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOCAL_FILES, hasStatements } from "../../scripts/library-seed.js";
import {
  OUTPUT_FILE,
  buildStarterScheduleSql,
  readReleaseStarters,
} from "../../scripts/emit-starter-schedules.js";
import {
  createMemoryDb,
  type MemoryDbHandle,
  yieldToEventLoop,
} from "../test-support/memory-db.js";

/**
 * FitBud's starter plans must schedule something. Checked on the database a library load leaves
 * behind, through the same placement functions publishing uses.
 */
const seedDir = join(dirname(fileURLToPath(import.meta.url)), "../../seed/library");
/** A Monday to Sunday week. */
const WEEK = localDatesInRange({ fromDate: "2026-12-28", toDate: "2027-01-03" });

type Starter = { id: string; title: string; type: string; content: PlanContent };

async function loadLibrary(handle: MemoryDbHandle): Promise<void> {
  for (const rel of LOCAL_FILES) {
    const sql = readFileSync(join(seedDir, rel), "utf8");
    if (!hasStatements(sql)) continue;
    handle.sqlite.exec("BEGIN");
    handle.sqlite.exec(sql);
    handle.sqlite.exec("COMMIT");
    await yieldToEventLoop();
  }
}

function globalStarters(handle: MemoryDbHandle): Starter[] {
  const rows =
    handle.sqlite.exec(
      "SELECT id, title, template_type, content_json FROM plan_templates WHERE ownership = 'global' ORDER BY id",
    )[0]?.values ?? [];
  return rows.map(([id, title, type, content]) => ({
    id: String(id),
    title: String(title),
    type: String(type),
    content: planContentSchema.parse(JSON.parse(String(content))),
  }));
}

/** The sessions a week that the title sells ("3 days/week"). */
function promisedDays(title: string): number {
  const match = /(\d+) days\/week/.exec(title);
  if (!match) throw new Error(`No days per week in "${title}"`);
  return Number(match[1]);
}

function allIds(content: PlanContent): string[] {
  return [
    ...content.workoutDays.flatMap((day) => [
      day.id,
      ...day.exercises.flatMap((exercise) => [exercise.id, ...exercise.setTargets.map((set) => set.id)]),
    ]),
    ...content.mealPrescriptions.map((meal) => meal.id),
  ];
}

describe("starter plan schedules (09_starter_schedules.sql)", () => {
  let handle: MemoryDbHandle;
  let starters: Starter[];
  let afterFirstLoad: string;

  beforeAll(async () => {
    handle = await createMemoryDb({ foreignKeys: true });
    await loadLibrary(handle);
    afterFirstLoad = JSON.stringify(globalStarters(handle));
    // Loading again on an existing database: 04 puts the release back, 09 patches it again.
    await loadLibrary(handle);
    starters = globalStarters(handle);
  }, 240_000);

  afterAll(() => handle?.close());

  it("has five workout and five meal starters, and no combined one", () => {
    expect(starters.map((starter) => starter.type).sort()).toEqual([
      ...Array(5).fill("nutrition"),
      ...Array(5).fill("workout"),
    ]);
  });

  it("places as many sessions a week as each workout starter's title promises", () => {
    for (const starter of starters.filter((s) => s.type === "workout")) {
      const days = starter.content.workoutDays;
      expect({ title: starter.title, noWeekday: days.filter((d) => d.weekday == null).length }).toEqual({
        title: starter.title,
        noWeekday: 0,
      });
      const placed = workoutSessionsOnDates(days, WEEK);
      expect({ title: starter.title, sessions: placed.length }).toEqual({
        title: starter.title,
        sessions: promisedDays(starter.title),
      });
      // One session a day, and the list order follows the week.
      expect(new Set(placed.map((p) => p.localDate)).size).toBe(placed.length);
      expect(placed.map((p) => p.day.order)).toEqual(days.map((_, index) => index + 1));
    }
  });

  it("places every meal of every meal starter on all seven days, at increasing times", () => {
    for (const starter of starters.filter((s) => s.type === "nutrition")) {
      const meals = starter.content.mealPrescriptions;
      const placed = mealsOnDates(meals, WEEK);
      for (const date of WEEK) {
        expect(placed.filter((p) => p.localDate === date).map((p) => p.meal.id)).toEqual(
          meals.map((meal) => meal.id),
        );
      }
      const times = meals.map((meal) => meal.localTime);
      expect(times.every(Boolean)).toBe(true);
      expect([...times].sort()).toEqual(times);
      expect(new Set(times).size).toBe(times.length);
    }
  });

  it("uses the decided meal times, with the Jain starter eating before sunset", () => {
    const times = (title: RegExp) =>
      starters
        .find((s) => title.test(s.title))!
        .content.mealPrescriptions.map((meal) => `${meal.name} ${meal.localTime}`);
    expect(times(/^Eggetarian/)).toEqual([
      "Breakfast 08:30",
      "Lunch 13:30",
      "Evening snack 17:00",
      "Dinner 20:30",
      "Bedtime 22:00",
    ]);
    expect(times(/^Jain/)).toEqual([
      "Breakfast 08:30",
      "Mid-morning 11:00",
      "Lunch 13:30",
      "Evening snack 16:30",
      "Dinner 18:00",
    ]);
  });

  it("keeps the release ids, copies sessions with unique ids and identical exercises", () => {
    for (const release of readReleaseStarters()) {
      const before = planContentSchema.parse(JSON.parse(release.contentJson));
      const after = starters.find((s) => s.id === release.id)!.content;
      const ids = allIds(after);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(expect.arrayContaining(allIds(before)));
      const withoutIds = (day: PlanContent["workoutDays"][number]) =>
        JSON.stringify([day.name, day.exercises], (key, value: unknown) => (key === "id" ? undefined : value));
      for (const day of after.workoutDays) {
        expect(before.workoutDays.map(withoutIds)).toContain(withoutIds(day));
      }
    }
  });

  it("gives the same rows on a second library load", () => {
    expect(JSON.stringify(starters)).toBe(afterFirstLoad);
  });

  it("is the current generator output", () => {
    expect(readFileSync(OUTPUT_FILE, "utf8")).toBe(buildStarterScheduleSql());
  });
});
