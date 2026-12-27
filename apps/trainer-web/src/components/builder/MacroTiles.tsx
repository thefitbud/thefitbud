import type { MealFoodItem } from "@fitbud/contracts";
import { dayMacrosFromScaledItems, formatNumber } from "@fitbud/core";

type Nutrient = "energyKcalScaled" | "proteinScaled" | "carbsScaled" | "fatScaled";

/** Totals for these foods. A food with an unknown value makes that total a lower bound. */
export function MacroTiles({ items }: { items: readonly MealFoodItem[] }) {
  const totals = dayMacrosFromScaledItems(items.map((item) => item.calculated));
  const tiles: Array<{ key: Nutrient; label: string; value: number; unit: string }> = [
    { key: "energyKcalScaled", label: "Calories", value: totals.kcal, unit: "kcal" },
    { key: "proteinScaled", label: "Protein", value: totals.proteinG, unit: "g" },
    { key: "carbsScaled", label: "Carbs", value: totals.carbsG, unit: "g" },
    { key: "fatScaled", label: "Fat", value: totals.fatG, unit: "g" },
  ];
  return (
    <dl className="pb-macros" data-testid="macro-tiles">
      {tiles.map((tile) => (
        <div key={tile.key}>
          <dt>{tile.label}</dt>
          <dd>
            {items.some((item) => item.calculated?.[tile.key] == null) ? "≥ " : ""}
            {formatNumber(tile.value)}
            <span> {tile.unit}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
