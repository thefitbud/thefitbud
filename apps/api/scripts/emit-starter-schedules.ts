#!/usr/bin/env node
/**
 * Emits seed/library/sql/09_starter_schedules.sql.
 *
 * The locked release (04_templates.sql) ships the starter plans without weekdays or meal times, so
 * a published starter scheduled nothing. This repo-owned patch puts them on the calendar. It reads
 * 04 as loaded into SQLite and writes one UPDATE per starter with the whole scheduled content_json.
 * A library load runs 04 (which resets content_json to the release) and then 09, so the patch also
 * applies when the library is loaded again on an existing database. 09 alone is safe to re-run.
 *
 * Run: pnpm exec tsx scripts/emit-starter-schedules.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sqlLiteral, uuidV5 } from "./emit-exercise-base.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlDir = path.resolve(__dirname, "..", "seed", "library", "sql");
export const OUTPUT_FILE = path.join(sqlDir, "09_starter_schedules.sql");

const ID_PREFIX = "https://thefitbud.com/library/starter-schedules";
const PATCHED_AT = "2026-12-24T00:00:00.000Z";

const SUN_TO_SAT = [0, 1, 2, 3, 4, 5, 6];
const MON = 1;
const TUE = 2;
const WED = 3;
const THU = 4;
const FRI = 5;
const SAT = 6;

/** One session of the week: which release day (1-based order) runs on which weekday. */
type Session = [dayOrder: number, weekday: number];

/**
 * Keyed by template id. The first session of a release day keeps its ids; a later session of the
 * same day is a copy with its own stable ids.
 */
export const WORKOUT_WEEKS: Record<string, Session[]> = {
  // Beginner full body, gym, 3 days
  "bb39518d-efaa-5e10-afa1-bf936a49f9a9": [[1, MON], [2, WED], [3, FRI]],
  // Beginner home, no equipment, 3 days of one session
  "e7cd8217-8045-5d9e-8d53-5501ea93c56a": [[1, MON], [1, WED], [1, FRI]],
  // Home fat-loss circuit, 4 days of two sessions
  "c5715202-753d-5ace-9c25-a79cc8669f49": [[1, MON], [2, TUE], [1, THU], [2, FRI]],
  // Intermediate upper/lower, 4 days
  "560d5876-725f-5b59-a7ef-e95b4f80d4c8": [[1, MON], [2, TUE], [3, THU], [4, FRI]],
  // Intermediate push/pull/legs, 6 days of three sessions
  "4e3ae2e0-4b9a-5453-a872-1594e7503a0b": [[1, MON], [2, TUE], [3, WED], [1, THU], [2, FRI], [3, SAT]],
};

const MEAL_TIMES: Record<string, string> = {
  "on waking": "07:00",
  "early morning": "07:00",
  breakfast: "08:30",
  "mid-morning": "11:00",
  lunch: "13:30",
  "evening snack": "17:00",
  snack: "17:00",
  dinner: "20:30",
  bedtime: "22:00",
};

/** Jain starter: dinner before sunset, and the snack earlier to stay ahead of it. */
const JAIN_TEMPLATE_ID = "c7e79a87-3200-5a85-9dbb-b31c5bc20fd5";
const JAIN_MEAL_TIMES: Record<string, string> = {
  dinner: "18:00",
  "evening snack": "16:30",
  snack: "16:30",
};

type Node = { id: string; [key: string]: unknown };
type Day = Node & { order: number; exercises: Array<Node & { setTargets: Node[] }> };
type Meal = Node & { name: string };
type Content = { workoutDays: Day[]; mealPrescriptions: Meal[] };
export type StarterRow = { id: string; title: string; templateType: string; contentJson: string };

/** The global starters exactly as 04_templates.sql loads them. */
export function readReleaseStarters(
  sql = readFileSync(path.join(sqlDir, "04_templates.sql"), "utf8"),
): StarterRow[] {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE plan_templates (id TEXT PRIMARY KEY, ownership TEXT, trainer_user_id TEXT, title TEXT, template_type TEXT, content_json TEXT, record_version INTEGER, created_at TEXT, updated_at TEXT)",
    );
    db.exec(sql);
    return db
      .prepare(
        "SELECT id, title, template_type AS templateType, content_json AS contentJson FROM plan_templates ORDER BY rowid",
      )
      .all() as unknown as StarterRow[];
  } finally {
    db.close();
  }
}

/** A repeat of a session: same content, its own id for the day, each exercise and each set. */
function copyDay(templateId: string, day: Day, weekday: number): Day {
  const id = (old: string) => uuidV5(`${ID_PREFIX}/${templateId}/${weekday}/${old}`);
  const copy = structuredClone(day);
  copy.id = id(day.id);
  for (const exercise of copy.exercises) {
    exercise.id = id(exercise.id);
    for (const set of exercise.setTargets) set.id = id(set.id);
  }
  return copy;
}

function scheduleWorkout(row: StarterRow, days: Day[]): Day[] {
  const week = WORKOUT_WEEKS[row.id];
  if (!week) throw new Error(`No weekly schedule for starter "${row.title}" (${row.id})`);
  const unused = new Set(days.map((day) => day.order));
  const scheduled = week.map(([dayOrder, weekday], index) => {
    const day = days.find((candidate) => candidate.order === dayOrder);
    if (!day) throw new Error(`Starter "${row.title}" has no day ${dayOrder}`);
    const session = unused.delete(dayOrder) ? structuredClone(day) : copyDay(row.id, day, weekday);
    return { ...session, order: index + 1, weekday };
  });
  if (unused.size > 0) throw new Error(`Starter "${row.title}" leaves a session off the week`);
  return scheduled;
}

function scheduleMeal(row: StarterRow, meal: Meal): Meal {
  const name = meal.name.trim().toLowerCase();
  const localTime = (row.id === JAIN_TEMPLATE_ID ? JAIN_MEAL_TIMES[name] : undefined) ?? MEAL_TIMES[name];
  if (!localTime) throw new Error(`No time for meal "${meal.name}" in starter "${row.title}"`);
  return { ...meal, applicableWeekdays: [...SUN_TO_SAT], localTime };
}

export function scheduleStarter(row: StarterRow): Content {
  const content = JSON.parse(row.contentJson) as Content;
  return {
    ...content,
    workoutDays: content.workoutDays.length > 0 ? scheduleWorkout(row, content.workoutDays) : [],
    mealPrescriptions: content.mealPrescriptions.map((meal) => scheduleMeal(row, meal)),
  };
}

export function buildStarterScheduleSql(rows: StarterRow[] = readReleaseStarters()): string {
  const header = [
    "-- FitBud starter plan schedules: weekdays for workout days, every day plus a local time for meals.",
    "-- Generated by scripts/emit-starter-schedules.ts from 04_templates.sql. Do not edit by hand.",
    "-- Loaded after 04 on every library load. Not in manifest.json.",
  ];
  const updates = rows.map(
    (row) =>
      `UPDATE \`plan_templates\` SET \`content_json\` = ${sqlLiteral(JSON.stringify(scheduleStarter(row)))}, ` +
      `\`updated_at\` = ${sqlLiteral(PATCHED_AT)} WHERE \`id\` = ${sqlLiteral(row.id)} AND \`ownership\` = 'global';`,
  );
  return `${[...header, ...updates].join("\n")}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(OUTPUT_FILE, buildStarterScheduleSql());
  console.log(`Wrote ${OUTPUT_FILE}`);
}
