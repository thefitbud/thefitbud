/** What a draft changes against the live plan, in the coach's words. */
import type {
  MealFoodItem,
  MealPrescription,
  PlanContent,
  WorkoutDay,
  WorkoutExercise,
} from "@fitbud/contracts";
import { formatHhMmTime } from "@fitbud/core";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import {
  dailyTotalLine,
  foodPortion,
  planDayRows,
  planMealRows,
  plural,
  setsLine,
  weekdayName,
  WEEK_FROM_MONDAY,
} from "./planModel";

export type PlanChange = { title: string; line: string };

function byOrder<T extends { order: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.order - b.order);
}

function sessionLine(day: WorkoutDay): string {
  return [
    day.weekday == null ? null : weekdayName(day.weekday),
    plural(day.exercises.length, "exercise"),
  ]
    .filter(Boolean)
    .join(" · ");
}

function exerciseChanges(day: WorkoutDay, before: WorkoutDay): PlanChange[] {
  const changes: PlanChange[] = [];
  const old = new Map(before.exercises.map((item) => [item.id, item]));
  const next = byOrder(day.exercises);
  for (const item of next) {
    const title = `${day.name} · ${item.name}`;
    const was = old.get(item.id);
    if (!was) {
      changes.push({ title, line: `Added · ${setsLine(item.setTargets)}` });
      continue;
    }
    if (was.name !== item.name) changes.push({ title, line: `Instead of ${was.name}` });
    const work = workChange(was, item);
    if (work) changes.push({ title, line: work });
    if ((was.instructions ?? "") !== (item.instructions ?? "") && was.name === item.name) {
      changes.push({ title, line: "Instructions changed" });
    }
  }
  const kept = new Set(next.map((item) => item.id));
  for (const item of byOrder(before.exercises)) {
    if (!kept.has(item.id)) {
      changes.push({ title: `${day.name} · ${item.name}`, line: "Removed" });
    }
  }
  const stay = (items: readonly WorkoutExercise[], other: ReadonlySet<string>) =>
    byOrder(items)
      .filter((item) => other.has(item.id))
      .map((item) => item.id)
      .join();
  if (stay(before.exercises, kept) !== stay(day.exercises, new Set(old.keys()))) {
    changes.push({ title: day.name, line: "Exercises in a new order" });
  }
  return changes;
}

/** "60 s rest", "60 / 60 / 90 s rest" where sets differ, or "No rest set". */
function restText(item: WorkoutExercise): string {
  const rests = byOrder(item.setTargets).map((set) => set.restSeconds ?? 0);
  if (rests.every((seconds) => seconds === 0)) return "No rest set";
  return `${new Set(rests).size === 1 ? rests[0] : rests.join(" / ")} s rest`;
}

/** "3 sets × 8 reps · 40 kg → 4 sets × 8 reps · 40 kg", or only the rest when only that differs. */
function workChange(was: WorkoutExercise, now: WorkoutExercise): string | null {
  const sets = [setsLine(was.setTargets), setsLine(now.setTargets)] as const;
  const rest = [restText(was), restText(now)] as const;
  const parts = [sets, rest]
    .filter(([from, to]) => from !== to)
    .map(([from, to]) => `${from} → ${to}`);
  return parts.length > 0 ? parts.join("\n") : null;
}

function sessionChanges(before: readonly WorkoutDay[], after: readonly WorkoutDay[]): PlanChange[] {
  const old = new Map(before.map((day) => [day.id, day]));
  const kept = new Set(after.map((day) => day.id));
  const changes: PlanChange[] = [];
  for (const day of byOrder(after)) {
    const was = old.get(day.id);
    if (!was) {
      changes.push({ title: day.name, line: `New session · ${sessionLine(day)}` });
      continue;
    }
    if (was.name !== day.name) changes.push({ title: day.name, line: `Was ${was.name}` });
    if ((was.weekday ?? null) !== (day.weekday ?? null)) {
      const from = was.weekday == null ? "No day" : weekdayName(was.weekday);
      const to = day.weekday == null ? "No day" : weekdayName(day.weekday);
      changes.push({ title: day.name, line: `${from} → ${to}` });
    }
    if ((was.instructions ?? "") !== (day.instructions ?? "")) {
      changes.push({ title: day.name, line: "Coach note changed" });
    }
    changes.push(...exerciseChanges(day, was));
  }
  for (const day of byOrder(before)) {
    if (!kept.has(day.id)) changes.push({ title: day.name, line: "Session removed" });
  }
  return changes;
}

function foodText(item: MealFoodItem): string {
  return `${cleanFoodLabel(item.name)} · ${foodPortion(item)}`;
}

function daysText(meal: MealPrescription): string {
  const days = WEEK_FROM_MONDAY.filter(
    (weekday) => !meal.applicableWeekdays?.length || meal.applicableWeekdays.includes(weekday),
  );
  return days.length === 7 ? "Every day" : days.map(weekdayName).join(", ");
}

function timeText(meal: MealPrescription): string {
  return meal.localTime ? formatHhMmTime(meal.localTime) : "No time";
}

function mealChanges(before: readonly MealPrescription[], after: readonly MealPrescription[]): PlanChange[] {
  const old = new Map(before.map((meal) => [meal.id, meal]));
  const kept = new Set(after.map((meal) => meal.id));
  const changes: PlanChange[] = [];
  for (const meal of byOrder(after)) {
    const was = old.get(meal.id);
    if (!was) {
      changes.push({
        title: meal.name,
        line: `New meal · ${timeText(meal)} · ${plural(meal.items.length, "food")}`,
      });
      continue;
    }
    if (was.name !== meal.name) changes.push({ title: meal.name, line: `Was ${was.name}` });
    if (timeText(was) !== timeText(meal)) {
      changes.push({ title: meal.name, line: `${timeText(was)} → ${timeText(meal)}` });
    }
    if (daysText(was) !== daysText(meal)) {
      changes.push({ title: meal.name, line: `${daysText(was)} → ${daysText(meal)}` });
    }
    const [from, to] = [was.items.map(foodText), meal.items.map(foodText)];
    const gone = from.filter((food) => !to.includes(food));
    const added = to.filter((food) => !from.includes(food));
    if (gone.length === 1 && added.length === 1) {
      changes.push({ title: meal.name, line: `${gone[0]} → ${added[0]}` });
    } else {
      for (const food of added) changes.push({ title: meal.name, line: `Added ${food}` });
      for (const food of gone) changes.push({ title: meal.name, line: `Removed ${food}` });
    }
    if ((was.instructions ?? "") !== (meal.instructions ?? "")) {
      changes.push({ title: meal.name, line: "Coach note changed" });
    }
  }
  for (const meal of byOrder(before)) {
    if (!kept.has(meal.id)) changes.push({ title: meal.name, line: "Meal removed" });
  }
  return changes;
}

/** Every session and meal of a plan that replaces, or is, the whole programme. */
export function planOutline(content: PlanContent): PlanChange[] {
  return [
    ...planDayRows(content).map((row) => ({ title: `${row.tile} · ${row.title}`, line: row.line })),
    ...planMealRows(content).map((row) => ({
      title: row.title,
      line: [row.days, row.kcal].filter(Boolean).join(" · ") || row.foods,
    })),
  ];
}

/**
 * `whole` when nothing of the live plan is left in the draft (a template was
 * used): then the outline of the new plan says more than a list of removals.
 */
export function planChanges(
  before: PlanContent,
  after: PlanContent,
): { whole: boolean; items: PlanChange[] } {
  const ids = new Set([
    ...before.workoutDays.map((day) => day.id),
    ...before.mealPrescriptions.map((meal) => meal.id),
  ]);
  const shares =
    after.workoutDays.some((day) => ids.has(day.id)) ||
    after.mealPrescriptions.some((meal) => ids.has(meal.id));
  if (!shares) return { whole: true, items: planOutline(after) };

  const items = [
    ...sessionChanges(before.workoutDays, after.workoutDays),
    ...mealChanges(before.mealPrescriptions, after.mealPrescriptions),
  ];
  const [from, to] = [dailyTotalLine(before), dailyTotalLine(after)];
  if (from && to && from !== to) {
    const figures = (line: string) => line.replace("Daily total · ", "");
    items.push({ title: "Daily total", line: `${figures(from)} → ${figures(to)}` });
  }
  return { whole: false, items };
}
