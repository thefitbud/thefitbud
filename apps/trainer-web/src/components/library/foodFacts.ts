import { NUTRIENT_SCALE, type FoodLibraryItem, type NutrientVector } from "@fitbud/contracts";
import { calculateServingNutrients, formatNumber } from "@fitbud/core";

export type FoodServingFacts = {
  label: string;
  /** Grams or millilitres in one serving. */
  amount: number;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};

const PLAIN_WEIGHT = /^(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|ml)$/i;

/** "100 g" → 100; null for a household serving such as "1 katori". */
export function plainWeight(label: string): number | null {
  const match = PLAIN_WEIGHT.exec(label.trim());
  return match ? Number(match[1]) : null;
}

/**
 * FitBud foods keep "100 g" as a unit of one gram, which a plan multiplies. Read on its own it
 * means the 100 g in its name.
 */
export function isWeightUnit(serving: { label: string; unit: string; conversionScaled: number | null }): boolean {
  return (
    (serving.unit === "g" || serving.unit === "ml") &&
    serving.conversionScaled === NUTRIENT_SCALE &&
    (plainWeight(serving.label) ?? 1) !== 1
  );
}

/** One serving's numbers, worked out from the numbers per 100 g or 100 ml. */
export function servingFacts(per100: NutrientVector, label: string, amount: number): FoodServingFacts {
  const calculated = calculateServingNutrients(
    per100,
    Math.round(amount * NUTRIENT_SCALE),
    NUTRIENT_SCALE,
  );
  const whole = (scaled: number | null) =>
    scaled == null ? null : Math.round(scaled / NUTRIENT_SCALE);
  return {
    label: label.trim() || "—",
    amount,
    kcal: whole(calculated.energyKcalScaled),
    protein: whole(calculated.proteinScaled),
    carbs: whole(calculated.carbsScaled),
    fat: whole(calculated.fatScaled),
  };
}

/** The serving the lists show: the first one with an amount. */
export function foodFacts(item: FoodLibraryItem): FoodServingFacts | null {
  const serving = item.servings.find((candidate) => candidate.conversionScaled != null);
  if (!serving || serving.conversionScaled == null) return null;
  const amount = isWeightUnit(serving)
    ? (plainWeight(serving.label) ?? 1)
    : serving.conversionScaled / NUTRIENT_SCALE;
  return servingFacts(item, serving.label, amount);
}

/** "1 katori · 398 kcal" */
export function servingKcalText(facts: Pick<FoodServingFacts, "label" | "kcal">): string {
  return `${facts.label} · ${facts.kcal == null ? "—" : `${formatNumber(facts.kcal)} kcal`}`;
}

/** The same for a food in the list, which may have no serving to count with. */
export function foodServingKcal(item: FoodLibraryItem): string {
  return servingKcalText(
    foodFacts(item) ?? { label: item.servings[0]?.label.trim() || "—", kcal: null },
  );
}

/** "6 · 45 · 5": protein, carbs and fat in one serving. */
export function macrosText(facts: FoodServingFacts | null): string {
  if (!facts) return "—";
  return [facts.protein, facts.carbs, facts.fat]
    .map((value) => (value == null ? "—" : formatNumber(value)))
    .join(" · ");
}

/** "1 katori (150 g)"; a name that already says its weight stays as it is. */
export function servingWithAmount(facts: Pick<FoodServingFacts, "label" | "amount">, unit: "g" | "ml"): string {
  if (plainWeight(facts.label) != null || /\(.*\d.*\)/.test(facts.label)) return facts.label;
  return `${facts.label} (${formatNumber(facts.amount)} ${unit})`;
}

const HOUSEHOLD: Array<[RegExp, string]> = [
  [/\bkatoris?\b/i, "katori"],
  [/\bcups?\b/i, "cup"],
  [/\bbowls?\b/i, "bowl"],
  [/\bglass(es)?\b/i, "glass"],
  [/\b(tbsp|tablespoons?)\b/i, "tbsp"],
  [/\b(tsp|teaspoons?)\b/i, "tsp"],
  [/\bslices?\b/i, "slice"],
  [/\bhandfuls?\b/i, "handful"],
  [/\bpegs?\b/i, "peg"],
];

/**
 * The measure behind a serving's name. The client app reads "g" and "ml" as a plain weight and
 * keeps only one of those, so "1 katori" must not carry one.
 */
export function servingUnit(label: string, liquid: boolean): string {
  if (plainWeight(label) != null) return liquid ? "ml" : "g";
  return HOUSEHOLD.find(([pattern]) => pattern.test(label))?.[1] ?? "piece";
}
