import { NUTRIENT_SCALE, type MealFoodItem, type MealPrescription } from "@fitbud/contracts";
import { dayMacrosFromScaledItems, formatHhMmTime, formatNumber } from "@fitbud/core";

/** The client app's own meal lines and sums (apps/mobile/src/lib/plannedMealItems, trainee/nutrition). */

export type Macro = { eaten: number; goal: number };
export type DayNutrition = Record<"kcal" | "protein" | "carbs" | "fat", Macro> & {
  /** Something eaten has no kcal figure, so the sum is a lower bound. */
  atLeast: boolean;
};

const sum = (items: readonly MealFoodItem[]) => dayMacrosFromScaledItems(items.map((item) => item.calculated));

export function dayNutrition(meals: readonly MealPrescription[], eatenIds: ReadonlySet<string>): DayNutrition {
  const eatenItems = meals.filter((meal) => eatenIds.has(meal.id)).flatMap((meal) => meal.items);
  const goal = sum(meals.flatMap((meal) => meal.items));
  const eaten = sum(eatenItems);
  return {
    kcal: { eaten: eaten.kcal, goal: goal.kcal },
    protein: { eaten: eaten.proteinG, goal: goal.proteinG },
    carbs: { eaten: eaten.carbsG, goal: goal.carbsG },
    fat: { eaten: eaten.fatG, goal: goal.fatG },
    atLeast: eatenItems.some((item) => item.calculated?.energyKcalScaled == null),
  };
}

export const mealTotals = (meal: MealPrescription) => sum(meal.items);

export const cleanName = (raw: string): string =>
  raw
    .replace(/\s*\(INDB[^)]*\)/gi, "")
    .replace(/\s*INDB recipe portion/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

const FRACTIONS: Array<[number, string]> = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
];

/** "1½", "2", "0.4" */
function amount(value: number): string {
  const whole = Math.floor(value + 1e-9);
  const rest = value - whole;
  if (rest < 1e-6) return String(whole);
  const glyph = FRACTIONS.find(([share]) => Math.abs(rest - share) < 1e-6)?.[1];
  if (glyph) return whole > 0 ? `${whole}${glyph}` : glyph;
  return String(Math.round(value * 100) / 100);
}

const quantityOf = (item: MealFoodItem): number =>
  item.snapshotKind === "calculated" ? item.quantityScaled / NUTRIENT_SCALE : 1;

/** Grams or ml in one serving when the serving is a plain weight, as the app counts it. */
function weighed(item: MealFoodItem): { unit: string; amount: number } | null {
  const { unit, conversionScaled } = item.serving;
  if ((unit !== "g" && unit !== "ml") || !conversionScaled) return null;
  return { unit, amount: conversionScaled / NUTRIENT_SCALE };
}

function weightText(item: MealFoodItem): string | null {
  const one = weighed(item);
  return one ? `${Math.round(one.amount * quantityOf(item) * 10) / 10} ${one.unit}` : null;
}

/** "2 × Scrambled egg (1 egg (70 g))", "Oats · 40 g" */
function foodLine(item: MealFoodItem): string {
  const name = cleanName(item.name);
  const weight = weightText(item);
  if (weight) return `${name} · ${weight}`;
  const serving = cleanName(item.serving.label);
  const quantity = quantityOf(item);
  if (quantity !== 1) return `${amount(quantity)} × ${name}${serving ? ` (${serving})` : ""}`;
  return serving ? `${name} · ${serving}` : name;
}

/** "3 medium chapati (40 g)" or "2 × Small bowl" */
export function portionText(item: MealFoodItem): string {
  const weight = weightText(item);
  if (weight) return weight;
  const label = cleanName(item.serving.label);
  const quantity = quantityOf(item);
  const one = /^1\s+(.+)$/.exec(label);
  if (one) return `${amount(quantity)} ${one[1]}`;
  return quantity === 1 ? label : `${amount(quantity)} × ${label}`;
}

export function itemKcal(item: MealFoodItem): number | null {
  const scaled = item.calculated?.energyKcalScaled;
  return scaled == null ? null : Math.round(scaled / NUTRIENT_SCALE);
}

export const kcal = (value: number): string => `${formatNumber(value)} kcal`;

/** "461 kcal", "≥ 320 kcal" when a food has no figure, null when none has. */
export function mealKcal(meal: MealPrescription): string | null {
  const known = meal.items.map(itemKcal);
  if (known.every((value) => value == null)) return null;
  return `${known.includes(null) ? "≥ " : ""}${kcal(mealTotals(meal).kcal)}`;
}

export function mealSummary(meal: MealPrescription): string {
  if (meal.items.length === 0) return meal.instructions?.trim() || meal.name;
  return meal.items.map(foodLine).join(", ");
}

/** "Breakfast · 8:00 am" */
export function mealHeading(meal: MealPrescription): string {
  const time = meal.localTime ? formatHhMmTime(meal.localTime) : null;
  return [cleanName(meal.name), time].filter(Boolean).join(" · ");
}
