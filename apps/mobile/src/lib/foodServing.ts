import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { cleanFoodLabel } from "../trainee/mealHelpers";

type Serving = { label: string; unit: string; conversionScaled: number | null };

/**
 * A serving that is a plain weight or volume. The library names it "100 g" but
 * stores one gram, and kcal follow what is stored: so the stored amount is the
 * one shown and counted.
 */
export function weighedServing(
  serving: Serving,
): { unit: "g" | "ml"; amount: number } | null {
  if (serving.unit !== "g" && serving.unit !== "ml") return null;
  if (!serving.conversionScaled) return null;
  return { unit: serving.unit, amount: serving.conversionScaled / NUTRIENT_SCALE };
}

/** "1 katori (150 g)", or the true weight: "1 g". */
export function servingLabel(serving: Serving): string {
  const weighed = weighedServing(serving);
  return weighed ? `${weighed.amount} ${weighed.unit}` : cleanFoodLabel(serving.label);
}

/** "150 g" for a weighed serving; null for a katori, piece or cup. */
export function weightText(serving: Serving, quantity: number): string | null {
  const weighed = weighedServing(serving);
  return weighed
    ? `${Math.round(weighed.amount * quantity * 10) / 10} ${weighed.unit}`
    : null;
}
