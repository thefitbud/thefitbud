/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NUTRIENT_SCALE, type FoodLibraryItem } from "@fitbud/contracts";

const api = vi.hoisted(() => ({
  createFoodLibraryItem: vi.fn(),
  updateFoodLibraryItem: vi.fn(),
}));
vi.mock("../../lib/api", () => ({ apiClient: api }));

import { FoodDialog } from "./FoodDialog";
import { foodServingKcal, servingUnit, servingWithAmount } from "./foodFacts";

const now = "2026-12-01T10:00:00.000Z";
const serving = (label: string, unit: string, amount: number, at = 0) => ({
  id: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb0${at}`,
  label,
  unit,
  conversionScaled: amount * NUTRIENT_SCALE,
});

function food(overrides: Partial<FoodLibraryItem> = {}): FoodLibraryItem {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    ownership: "trainer",
    trainerUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    name: "Moong dal",
    cuisineRegion: "indian",
    classification: "prepared_food",
    basis: "per_100_g",
    energyKcalScaled: 108.4 * NUTRIENT_SCALE,
    proteinScaled: 7.2 * NUTRIENT_SCALE,
    carbsScaled: null,
    fatScaled: 0,
    servings: [serving("1 small katori (90 g)", "katori", 90), serving("100 g", "g", 1, 1)],
    notes: "Aliases: dal, daal\nFrom the hostel mess",
    description: "Thin, home style",
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function open(item: FoodLibraryItem | null = null) {
  const onSaved = vi.fn();
  render(<FoodDialog item={item} onClose={vi.fn()} onSaved={onSaved} />);
  return { onSaved };
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FoodDialog", () => {
  it("adds a food with its numbers, servings and other names", async () => {
    api.createFoodLibraryItem.mockResolvedValue(food());
    const { onSaved } = open();
    type("Name", "Rajma masala");
    fireEvent.click(screen.getByRole("radio", { name: "Prepared" }));
    type("Energy", "162");
    type("Protein", "7.4");
    type(/Also called/, "rajma, kidney beans,");
    fireEvent.click(screen.getByRole("button", { name: "Add food" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.createFoodLibraryItem).toHaveBeenCalledWith({
      name: "Rajma masala",
      classification: "prepared_food",
      basis: "per_100_g",
      energyKcal: 162,
      proteinGrams: 7.4,
      carbsGrams: null,
      fatGrams: null,
      // A katori is stored as a katori: the client app reads "g" as a plain weight.
      servings: [
        { label: "1 katori", unit: "katori", conversion: 150 },
        { label: "100 g", unit: "g", conversion: 100 },
      ],
      description: null,
      notes: "Aliases: rajma, kidney beans",
    });
  });

  it("works out the first serving beside the form, and shows a dash for what isn't typed", () => {
    open();
    const preview = screen.getByTestId("food-preview");
    expect(within(preview).getByText("1 katori · —")).toBeTruthy();
    type("Name", "Rajma masala");
    type("Energy", "162");
    type("Protein", "7.4");
    expect(within(preview).getByText("1 katori · 243 kcal")).toBeTruthy();
    expect(within(preview).getByText("1 katori (150 g) · 243 kcal")).toBeTruthy();
    expect(within(preview).getByText("11 · — · —")).toBeTruthy();
  });

  it("follows the 100 ml switch", () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "100 ml" }));
    expect((screen.getByLabelText("Serving 2") as HTMLInputElement).value).toBe("100 ml");
    expect(screen.getByLabelText("Amount in 1 katori, millilitres")).toBeTruthy();
  });

  it("says what is wrong at each field and sends nothing", () => {
    open();
    type("Protein", "120");
    type("Fat", "a bit");
    type("Amount in 1 katori, grams", "");
    fireEvent.click(screen.getByRole("button", { name: "Add food" }));
    const said = screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(said).toEqual([
      "Give the food a name.",
      "100 at most",
      "Use a number, like 12.5",
      "Say how much one serving weighs.",
    ]);
    expect(api.createFoodLibraryItem).not.toHaveBeenCalled();
  });

  it("needs at least one serving", () => {
    open();
    type("Name", "Rajma masala");
    fireEvent.click(screen.getByRole("button", { name: "Remove 100 g" }));
    type("Serving 1", "");
    type("Amount in serving 1, grams", "");
    fireEvent.click(screen.getByRole("button", { name: "Add food" }));
    expect(screen.getByRole("alert").textContent).toBe("Add at least one serving.");
    expect(api.createFoodLibraryItem).not.toHaveBeenCalled();
  });

  it("edits without losing what the form doesn't show", async () => {
    api.updateFoodLibraryItem.mockResolvedValue(food());
    const item = food();
    open(item);
    expect((screen.getByLabelText("Energy") as HTMLInputElement).value).toBe("108.4");
    fireEvent.click(screen.getByRole("button", { name: "Remove daal" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateFoodLibraryItem).toHaveBeenCalled());
    expect(api.updateFoodLibraryItem).toHaveBeenCalledWith(item.id, {
      name: "Moong dal",
      classification: "prepared_food",
      basis: "per_100_g",
      energyKcal: 108.4,
      proteinGrams: 7.2,
      carbsGrams: null,
      fatGrams: 0,
      servings: [
        { label: "1 small katori (90 g)", unit: "katori", conversion: 90 },
        { label: "100 g", unit: "g", conversion: 1 },
      ],
      description: "Thin, home style",
      notes: "Aliases: dal\nFrom the hostel mess",
    });
  });
});

describe("food facts", () => {
  it("scales per-100g energy to a non-100g serving", () => {
    // 265 kcal / 100 g × 150 g = 398 kcal for 1 katori
    expect(
      foodServingKcal(food({ energyKcalScaled: 265 * NUTRIENT_SCALE, servings: [serving("1 katori", "g", 150)] })),
    ).toBe("1 katori · 398 kcal");
  });

  it("counts FitBud's '100 g' unit as the 100 g it says", () => {
    expect(
      foodServingKcal(food({ energyKcalScaled: 327 * NUTRIENT_SCALE, servings: [serving("100 g", "g", 1)] })),
    ).toBe("100 g · 327 kcal");
  });

  it("names the measure and the amount of a serving", () => {
    expect(["1 katori", "2 Tbsp", "1 small glass", "250 ml", "1 medium"].map((label) => servingUnit(label, true))).toEqual(
      ["katori", "tbsp", "glass", "ml", "piece"],
    );
    expect(servingWithAmount({ label: "1 katori", amount: 150 }, "g")).toBe("1 katori (150 g)");
    expect(servingWithAmount({ label: "1 cup (21 g)", amount: 20.9 }, "g")).toBe("1 cup (21 g)");
    expect(servingWithAmount({ label: "100 g", amount: 100 }, "g")).toBe("100 g");
  });
});
