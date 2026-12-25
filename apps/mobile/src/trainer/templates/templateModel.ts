import type { FoodLibraryItem, PlanTemplateListItem } from "@fitbud/contracts";
import { NUTRIENT_SCALE } from "@fitbud/contracts";
import { formatNumber, templateCoverage } from "@fitbud/core";
import type { GlyphName } from "../../components/Glyph";
import { plural } from "../plan/planModel";

/** "4 sessions · 22 exercises" and "5 meals": what a template holds. */
export function templateParts(
  item: Pick<PlanTemplateListItem, "structureSummary">,
): Array<{ icon: GlyphName; text: string }> {
  const counts = item.structureSummary;
  if (!counts) return [];
  const parts: Array<{ icon: GlyphName; text: string }> = [];
  if (counts.workoutDays > 0) {
    parts.push({
      icon: "lift",
      text: `${plural(counts.workoutDays, "session")} · ${plural(counts.exercises, "exercise")}`,
    });
  }
  if (counts.meals > 0) parts.push({ icon: "meal", text: plural(counts.meals, "meal") });
  return parts;
}

/**
 * The half of a client's plan a template replaces, when it is only one: the
 * other half stays as it is (D-WEB-9). Null when it replaces both.
 */
export function templateHalf(
  item: Pick<PlanTemplateListItem, "templateType" | "structureSummary">,
): { replaces: string; keeps: string } | null {
  const covers = templateCoverage(
    item.templateType,
    item.structureSummary ?? { workoutDays: 1, meals: 1 },
  );
  if (covers.workouts === covers.meals) return null;
  return covers.workouts
    ? { replaces: "workouts", keeps: "meals" }
    : { replaces: "meals", keeps: "workouts" };
}

/** "Yours · 2 clients on it" */
export function templateOwnerLine(
  item: Pick<PlanTemplateListItem, "ownership" | "usedBy">,
): string {
  return [
    item.ownership === "global" ? "From FitBud" : "Yours",
    item.usedBy.count > 0 ? `${plural(item.usedBy.count, "client")} on it` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Per 100 g or 100 ml, as the library stores a food; null values are not known. */
export function foodFacts(food: FoodLibraryItem): {
  per: string;
  kcal: string;
  macros: Array<{ label: string; value: string; unit: string }>;
} | null {
  if (!food.basis || food.energyKcalScaled == null) return null;
  const grams = (scaled: number | null) =>
    scaled == null ? "–" : formatNumber(Math.round((scaled / NUTRIENT_SCALE) * 10) / 10);
  return {
    per: food.basis === "per_100_ml" ? "per 100 ml" : "per 100 g",
    kcal: `${formatNumber(Math.round(food.energyKcalScaled / NUTRIENT_SCALE))} kcal`,
    macros: [
      { label: "Protein", value: grams(food.proteinScaled), unit: " g" },
      { label: "Carbs", value: grams(food.carbsScaled), unit: " g" },
      { label: "Fat", value: grams(food.fatScaled), unit: " g" },
    ],
  };
}
