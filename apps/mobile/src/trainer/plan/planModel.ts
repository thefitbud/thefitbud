/**
 * A plan's content as rows for the coach: the weekly schedule, the day's
 * meals and their totals. Shared by the client's Plan tab, earlier versions
 * and plan templates, which all hold the same content.
 */
import { weightText } from "../../lib/foodServing";
import type {
  MealFoodItem,
  MealPrescription,
  PlanContent,
  WorkoutDay,
  WorkoutExercise,
  WorkoutSetTarget,
} from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import {
  dayMacrosFromScaledItems,
  formatHhMmTime,
  formatNumber,
  type DayMacroTotals,
} from "@fitbud/core";
import { cleanFoodLabel } from "../../trainee/mealHelpers";
import { estimateDurationMinutesFromDay } from "../../trainee/workoutDuration";

/** Monday first, as weekday numbers (0 = Sunday). */
export const WEEK_FROM_MONDAY = [1, 2, 3, 4, 5, 6, 0] as const;
const SHORT_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function weekdayName(weekday: number): string {
  return SHORT_DAY[weekday] ?? "";
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

function weekOrder(weekday: number | null | undefined): number {
  return weekday == null ? 7 : (weekday + 6) % 7;
}

export type PlanDayRow = {
  id: string;
  /** "Mon", or "Day 2" when the plan has no calendar. */
  tile: string;
  weekday: number | null;
  title: string;
  /** "5 exercises · 15 sets" */
  line: string;
  /** "~45 min", when the plan's rest times allow an estimate. */
  minutes: string | null;
  day: WorkoutDay;
};

export function planDayRows(content: PlanContent): PlanDayRow[] {
  return [...content.workoutDays]
    .sort((a, b) => weekOrder(a.weekday) - weekOrder(b.weekday) || a.order - b.order)
    .map((day) => {
      const sets = day.exercises.reduce((sum, item) => sum + item.setTargets.length, 0);
      const minutes = estimateDurationMinutesFromDay(day);
      return {
        id: day.id,
        tile: day.weekday == null ? `Day ${day.order}` : weekdayName(day.weekday),
        weekday: day.weekday ?? null,
        title: day.name,
        line:
          [
            plural(day.exercises.length, "exercise"),
            sets > 0 ? plural(sets, "set") : null,
            day.required ? null : "optional",
          ]
            .filter(Boolean)
            .join(" · "),
        minutes: minutes == null ? null : `~${minutes} min`,
        day,
      };
    });
}

/** "Rest days · Wed, Fri, Sun"; null when the plan has no calendar or no rest day. */
export function restDaysLine(content: PlanContent): string | null {
  const days = content.workoutDays;
  if (days.length === 0 || days.some((day) => day.weekday == null)) return null;
  const used = new Set(days.map((day) => day.weekday));
  const rest = WEEK_FROM_MONDAY.filter((weekday) => !used.has(weekday));
  if (rest.length === 0) return null;
  return `Rest days · ${rest.map(weekdayName).join(", ")}`;
}

/** "3 sets × 8 reps · 40 kg", or the reps set by set when they differ. */
export function setsLine(targets: readonly WorkoutSetTarget[]): string {
  const sets = [...targets].sort((a, b) => a.order - b.order);
  if (sets.length === 0) return "No sets yet";
  const reps = sets.map((set) => set.reps);
  const loads = [...new Set(sets.map((set) => set.loadLabel?.trim() || null))].filter(
    (load): load is string => load != null,
  );
  const known = reps.filter((value): value is number => value != null);
  const same = known.length === reps.length && new Set(known).size === 1;
  const count = plural(sets.length, "set");
  const work = same
    ? `${count} × ${plural(known[0]!, "rep")}`
    : known.length > 0
      ? `${count} · ${reps.map((value) => value ?? "–").join(", ")} reps`
      : count;
  return [work, loads.length > 0 ? loads.join(", ") : null].filter(Boolean).join(" · ");
}

/** "90 s rest"; null when the sets do not share one rest time. */
export function restLine(exercise: Pick<WorkoutExercise, "setTargets">): string | null {
  const rests = new Set(exercise.setTargets.map((set) => set.restSeconds ?? null));
  const [only] = [...rests];
  return rests.size === 1 && only != null && only > 0 ? `${only} s rest` : null;
}

export function mealTotals(meals: readonly MealPrescription[]): DayMacroTotals {
  return dayMacrosFromScaledItems(
    meals.flatMap((meal) =>
      meal.items.map((item) => ("calculated" in item ? item.calculated : null)),
    ),
  );
}

export function kcalText(totals: Pick<DayMacroTotals, "kcal" | "unknown">): string {
  return `${totals.unknown ? "≥ " : ""}${formatNumber(totals.kcal)} kcal`;
}

function appliesOn(meal: MealPrescription, weekday: number): boolean {
  const days = meal.applicableWeekdays;
  return !days || days.length === 0 || days.includes(weekday);
}

export type PlanMealRow = {
  id: string;
  title: string;
  foods: string;
  kcal: string | null;
  /** "Mon, Wed, Fri" when the meal is not planned every day. */
  days: string | null;
  meal: MealPrescription;
};

export function planMealRows(content: PlanContent): PlanMealRow[] {
  return [...content.mealPrescriptions]
    .sort(
      (a, b) =>
        (a.localTime ?? "99:99").localeCompare(b.localTime ?? "99:99") || a.order - b.order,
    )
    .map((meal) => {
      const days = WEEK_FROM_MONDAY.filter((weekday) => appliesOn(meal, weekday));
      const totals = mealTotals([meal]);
      return {
        id: meal.id,
        title: [meal.name, meal.localTime ? formatHhMmTime(meal.localTime) : null]
          .filter(Boolean)
          .join(" · "),
        foods:
          meal.items.map((item) => cleanFoodLabel(item.name)).join(", ") || "No foods yet",
        kcal: meal.items.length > 0 ? kcalText(totals) : null,
        days: days.length === 7 ? null : days.map(weekdayName).join(", "),
        meal,
      };
    });
}

/** What a day adds up to; when days differ, the range of their kcal. */
export function dailyTotalLine(content: PlanContent): string | null {
  const byDay = WEEK_FROM_MONDAY.map((weekday) =>
    content.mealPrescriptions.filter((meal) => appliesOn(meal, weekday)),
  ).filter((meals) => meals.length > 0);
  if (byDay.length === 0) return null;
  const totals = byDay.map(mealTotals);
  const first = totals[0]!;
  if (totals.every((day) => day.kcal === first.kcal && day.proteinG === first.proteinG)) {
    return `Daily total · ${kcalText(first)} · ${formatNumber(first.proteinG)} g protein`;
  }
  const kcals = totals.map((day) => day.kcal);
  return `Daily total · ${formatNumber(Math.min(...kcals))} to ${formatNumber(Math.max(...kcals))} kcal`;
}

/** "4 sessions a week · 4 meals a day" */
export function planShapeLine(content: PlanContent): string {
  const sessions = content.workoutDays.length;
  const perDay = WEEK_FROM_MONDAY.map(
    (weekday) => content.mealPrescriptions.filter((meal) => appliesOn(meal, weekday)).length,
  );
  const least = Math.min(...perDay);
  const most = Math.max(...perDay);
  return (
    [
      sessions > 0 ? `${plural(sessions, "session")} a week` : null,
      most > 0
        ? least === most
          ? `${plural(most, "meal")} a day`
          : `${least} to ${most} meals a day`
        : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Nothing planned yet"
  );
}

/** "2 × 1 medium chapati (40 g)" */
export function foodPortion(item: MealFoodItem): string {
  const quantity =
    item.snapshotKind === "calculated" ? item.quantityScaled / NUTRIENT_SCALE : 1;
  const weight = weightText(item.serving, quantity);
  if (weight) return weight;
  if (quantity === 1) return item.serving.label;
  const text =
    Math.abs(quantity - 0.5) < 0.01 ? "½" : String(Math.round(quantity * 100) / 100);
  return `${text} × ${item.serving.label}`;
}
