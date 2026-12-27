import { useId, type ReactNode } from "react";
import type { MealPrescription, PlanContent } from "@fitbud/contracts";
import { formatNumber } from "@fitbud/core";
import { Plus } from "lucide-react";
import {
  PLAN_COMPOSITION_LIMITS,
  duplicateMeal,
  removeMeal,
  swapMealOrder,
} from "../plan-composition";
import { PlanBoard } from "../plan-view/PlanBoard";
import { mealBoard } from "../plan-view/PlanReadView";
import { WeekStrip, type StripItem } from "../plan-view/WeekStrip";
import {
  foodTotals,
  kcalText,
  mealsInOrder,
  sameMealsEveryDay,
  weekdaysText,
} from "../plan-view/planView";
import { Button, Seg } from "../ui";
import { MacroTiles } from "./MacroTiles";
import { MealEditorCard } from "./MealEditorCard";
import type { Change } from "./change";
import { formatMealTime } from "./formatters";
import { type MealDay, appliesOn, tileMeals, trainingWeekdays } from "./mealDays";

/** Training and rest days are worth telling apart only when the plan has both, and its meals differ. */
export function mealDaysToPick(content: PlanContent): MealDay[] {
  const training = trainingWeekdays(content);
  return training.length > 0 && training.length < 7 && !sameMealsEveryDay(content)
    ? ["all", "training", "rest"]
    : ["all"];
}

/** The meals listed for the chosen kind of day, as the day runs. */
export function mealsListed(content: PlanContent, day: MealDay): MealPrescription[] {
  const training = trainingWeekdays(content);
  return mealsInOrder(content.mealPrescriptions).filter((meal) => appliesOn(meal, day, training));
}

const DAY_LABEL: Record<MealDay, string> = {
  all: "Every day",
  training: "Training days",
  rest: "Rest days",
};

export function MealDayPicker({
  options,
  value,
  onChange,
}: {
  options: readonly MealDay[];
  value: MealDay;
  onChange: (day: MealDay) => void;
}) {
  if (options.length < 2) return null;
  return (
    <div data-testid="meal-day-tabs">
      <Seg
        aria-label="Meals on"
        value={value}
        onChange={onChange}
        options={options.map((option) => ({ value: option, label: DAY_LABEL[option] }))}
      />
    </div>
  );
}

function strip(meals: readonly MealPrescription[], everyDay: boolean): StripItem[] {
  return meals.map((meal) => {
    const noDays = (meal.applicableWeekdays ?? []).length === 0;
    const flag = noDays ? "Won't be scheduled" : meal.localTime ? undefined : "Needs a time";
    return {
      id: meal.id,
      title: meal.name.trim() || "Meal",
      name: [
        formatMealTime(meal.localTime) || "No time yet",
        everyDay ? null : noDays ? "No days yet" : weekdaysText(meal.applicableWeekdays),
      ]
        .filter(Boolean)
        .join(" · "),
      meta: kcalText(meal.items) || "No foods yet",
      bars: meal.items.length,
      ...(flag ? { flag } : {}),
    };
  });
}

/** The day's meals as cards, and the chosen meal as a table to type into. */
export function MealDayEditor({
  content,
  day,
  mealId,
  onMeal,
  change,
  onAddMeal,
  onAddFood,
  canRemoveLast,
  pickDays,
  library,
}: {
  content: PlanContent;
  day: MealDay;
  mealId: string | null;
  onMeal: (mealId: string) => void;
  change: Change;
  onAddMeal: () => void;
  onAddFood: () => void;
  /** The plan still holds something without its last meal. */
  canRemoveLast: boolean;
  /** A schedule message asked for this meal's days. */
  pickDays: { mealId: string; ask: number } | null;
  library: ReactNode;
}) {
  const panelId = useId();
  const meals = mealsListed(content, day);
  const at = Math.max(
    0,
    meals.findIndex((meal) => meal.id === mealId),
  );
  const meal = meals[at];
  const total = content.mealPrescriptions.length;
  const full = total >= PLAN_COMPOSITION_LIMITS.meals;

  if (!meal) {
    return (
      <div className="pb-empty" data-testid="meals-empty">
        <h3>
          {total === 0
            ? "No meals yet"
            : day === "training"
              ? "No meals on training days"
              : "No meals on rest days"}
        </h3>
        <p>
          {total === 0
            ? "Add a meal, then add foods from the library."
            : "Add a meal, or change the days of one you have."}
        </p>
        <Button variant="quiet" disabled={full} onClick={onAddMeal}>
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add meal
        </Button>
      </div>
    );
  }

  const beside = (step: 1 | -1) => {
    const other = meals[at + step];
    // Time decides the order; only meals at the same time can trade places.
    if (!other || (other.localTime ?? "") !== (meal.localTime ?? "")) return null;
    return () => change((current) => swapMealOrder(current, meal.id, other.id));
  };

  function copy() {
    change((current) => {
      const next = duplicateMeal(current, meal!.id);
      const added = next.mealPrescriptions.find(
        (candidate) =>
          !current.mealPrescriptions.some((existing) => existing.id === candidate.id),
      );
      if (added) onMeal(added.id);
      return next;
    });
  }

  return (
    <>
      <WeekStrip
        items={strip(meals, sameMealsEveryDay(content))}
        value={meal.id}
        onChange={onMeal}
        label="Meals"
        tone="meal"
        controls={panelId}
      />
      <div className="pb-cols">
        <div className="pb-main">
          <div id={panelId} role="tabpanel" aria-label={meal.name} data-testid="meals-board">
            <MealEditorCard
              key={meal.id}
              meal={meal}
              change={change}
              onAddFood={onAddFood}
              onCopy={full ? null : copy}
              onRemove={
                total > 1 || canRemoveLast
                  ? () =>
                      change(
                        (current) => removeMeal(current, meal.id),
                        `${meal.name.trim() || "Meal"} removed`,
                      )
                  : null
              }
              order={{ earlier: beside(-1), later: beside(1) }}
              pickDays={pickDays?.mealId === meal.id ? pickDays.ask : undefined}
            />
          </div>
          <CaloriesByMeal meals={meals} day={day} />
        </div>
        {library}
      </div>
    </>
  );
}

/** Which meal carries the day, longest bar for the biggest one, then the day's totals. */
function CaloriesByMeal({ meals, day }: { meals: readonly MealPrescription[]; day: MealDay }) {
  const counted = tileMeals(meals, day);
  const items = counted.meals.flatMap((meal) => meal.items);
  const biggest = Math.max(1, ...meals.map((meal) => foodTotals(meal.items).kcal));
  return (
    <section className="pb-card pb-cal" aria-labelledby="pb-cal-title">
      <header className="pb-card-h">
        <div className="pb-card-t">
          <h3 id="pb-cal-title">Calories by meal</h3>
          {counted.narrowed ? (
            <p data-testid="tiles-every-day-note">Counts the meals that apply every day.</p>
          ) : null}
        </div>
        <b className="pb-cal-total" data-testid="day-total-bar">
          {kcalText(items) || `${formatNumber(0)} kcal`} {day === "all" ? "a day" : "in these meals"}
        </b>
      </header>
      <ul className="pb-bars">
        {meals.map((meal) => {
          const kcal = foodTotals(meal.items).kcal;
          return (
            <li key={meal.id}>
              <span>{meal.name}</span>
              <b>{kcalText(meal.items) || "No foods yet"}</b>
              <span className="pb-track" aria-hidden>
                <i style={{ inlineSize: `${Math.round((kcal / biggest) * 100)}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      <MacroTiles items={items} />
    </section>
  );
}

/** Every meal of the day side by side. A meal or a food opens in the meal editor. */
export function MealDayBoard({
  content,
  day,
  mealId,
  onOpen,
  onAdd,
}: {
  content: PlanContent;
  day: MealDay;
  mealId: string | null;
  onOpen: (mealId: string) => void;
  onAdd: (mealId: string) => void;
}) {
  const meals = mealsListed(content, day);
  const everyDay = sameMealsEveryDay(content);
  if (meals.length === 0) return null;
  const days = new Map(meals.map((meal) => [meal.id, weekdaysText(meal.applicableWeekdays)]));
  return (
    <PlanBoard
      columns={mealBoard(meals).map((column) => ({
        ...column,
        name: everyDay ? column.name : `${column.name} · ${days.get(column.id)}`,
      }))}
      label="Full day"
      tone="meal"
      selected={mealId ?? meals[0]!.id}
      onOpenColumn={onOpen}
      onOpenItem={(columnId) => onOpen(columnId)}
      foot={(column) => (
        <Button
          variant="ghost"
          className="pb-link"
          aria-label={`Add food, ${column.title}`}
          onClick={() => onAdd(column.id)}
        >
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add
        </Button>
      )}
    />
  );
}
