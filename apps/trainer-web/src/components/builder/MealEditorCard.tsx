import { useEffect, useId, useRef, useState } from "react";
import {
  NUTRIENT_SCALE,
  type FoodLibraryItem,
  type MealFoodItem,
  type MealPrescription,
} from "@fitbud/contracts";
import {
  foodSnapshotFromLibrary,
  formatNumber,
  formatScaledQuantity,
  materializeFoodSnapshot,
} from "@fitbud/core";
import { Copy, Plus, Utensils } from "lucide-react";
import { apiClient } from "../../lib/api";
import { OverflowMenu, type OverflowMenuItem } from "../OverflowMenu";
import {
  PLAN_COMPOSITION_LIMITS,
  moveFoodItem,
  removeFoodItem,
  updateFoodItem,
  updateMeal,
} from "../plan-composition";
import { foodKcal, kcalText, weekdaysText } from "../plan-view/planView";
import { Button, Field } from "../ui";
import { CellInput, NameInput, NoteInput, moveBetweenRows } from "./CellInput";
import { parseQuantity } from "./cells";
import type { Change } from "./change";
import { formatMealTime } from "./formatters";
import { MealDaysPicker } from "./WeekdayPickers";

const libraryCache = new Map<string, Promise<FoodLibraryItem | null>>();

/** The library food behind a plan row, for the servings it can be given in. */
function loadLibraryFood(id: string, name: string): Promise<FoodLibraryItem | null> {
  const cached = libraryCache.get(id);
  if (cached) return cached;
  const request = apiClient
    .listFoodLibrary({ q: name, limit: 25 })
    .then((page) => page.items.find((item) => item.id === id) ?? null)
    .catch(() => null);
  libraryCache.set(id, request);
  return request;
}

/** Energy of one serving: "109 kcal". */
export function kcalPerUnit(item: MealFoodItem): string | null {
  const scaled = item.calculated?.energyKcalScaled;
  if (scaled == null || item.snapshotKind !== "calculated" || item.quantityScaled <= 0) return null;
  return `${formatNumber(Math.round(scaled / item.quantityScaled))} kcal`;
}

function needsSettings(meal: MealPrescription): boolean {
  return !meal.localTime || (meal.applicableWeekdays ?? []).length === 0;
}

/** One meal as a table card: foods, quantities and servings edited where they are read. */
export function MealEditorCard({
  meal,
  change,
  onCopy,
  onRemove,
  onAddFood,
  order,
  pickDays,
}: {
  meal: MealPrescription;
  change: Change;
  /** Not given when the plan is at its meal limit. */
  onCopy: (() => void) | null;
  /** Not given when this is the last meal the plan must keep. */
  onRemove: (() => void) | null;
  onAddFood: () => void;
  /** Swaps places with another meal at the same time; time decides the rest. */
  order: { earlier: (() => void) | null; later: (() => void) | null };
  /** A schedule message asked for this meal's days; changes on every ask. */
  pickDays?: number;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const settingsId = useId();
  // A meal with no time or days opens on what it is missing.
  const [settings, setSettings] = useState(() => needsSettings(meal));
  const name = meal.name.trim() || "Meal";
  const items = meal.items ?? [];
  const full = items.length >= PLAN_COMPOSITION_LIMITS.itemsPerMeal;
  const noDays = (meal.applicableWeekdays ?? []).length === 0;
  const swaps = meal.instructions?.trim();

  useEffect(() => {
    if (pickDays) setSettings(true);
  }, [pickDays]);

  useEffect(() => {
    if (!pickDays || !settings) return;
    cardRef.current
      ?.querySelector<HTMLInputElement>('[data-schedule-focus="nutrition"] input')
      ?.focus();
  }, [pickDays, settings]);

  function focusAfterRemoving(index: number) {
    window.setTimeout(() => {
      const card = cardRef.current;
      const menus = card?.querySelectorAll<HTMLElement>(".pb-more .overflow-menu-trigger");
      (
        menus?.[Math.min(index, menus.length - 1)] ??
        card?.querySelector<HTMLElement>(".pb-card-f button")
      )?.focus();
    }, 0);
  }

  const more: OverflowMenuItem[] = [
    ...(order.earlier || order.later
      ? [
          {
            id: "earlier",
            label: "Move earlier",
            disabled: !order.earlier,
            onSelect: () => order.earlier?.(),
          },
          {
            id: "later",
            label: "Move later",
            disabled: !order.later,
            onSelect: () => order.later?.(),
          },
        ]
      : []),
    ...(onRemove
      ? [{ id: "remove", label: "Remove meal", destructive: true, onSelect: onRemove }]
      : []),
  ];

  return (
    <section ref={cardRef} className="pb-card" aria-label={name} data-testid="meal-card" data-meal={meal.id}>
      <header className="pb-card-h">
        <div className="pb-card-t">
          <h3 className="sr-only">{name}</h3>
          <NameInput
            inputRef={nameRef}
            value={meal.name}
            label="Meal name"
            maxLength={120}
            onCommit={(next) => change((current) => updateMeal(current, meal.id, { name: next }))}
          />
          <p>
            {[
              formatMealTime(meal.localTime) || "No time yet",
              noDays ? "No days yet" : weekdaysText(meal.applicableWeekdays),
              kcalText(items),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="pb-card-actions">
          <Button variant="ghost" className="pb-link" onClick={() => nameRef.current?.select()}>
            Rename
          </Button>
          <Button
            variant="ghost"
            className="pb-link"
            aria-expanded={settings}
            aria-controls={settings ? settingsId : undefined}
            onClick={() => setSettings((value) => !value)}
          >
            Meal settings
          </Button>
          {onCopy ? (
            <Button variant="secondary" onClick={onCopy}>
              <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
              Copy meal
            </Button>
          ) : null}
          {more.length > 0 ? <OverflowMenu label={`Actions for ${name}`} items={more} /> : null}
        </div>
      </header>

      {settings ? (
        <div className="pb-panel pb-settings" id={settingsId} data-testid="meal-settings">
          <Field label="Time">
            <span className="ui-input pb-time">
              <input
                type="time"
                aria-label="Time"
                value={meal.localTime ?? ""}
                onChange={(event) =>
                  change((current) =>
                    updateMeal(current, meal.id, { localTime: event.target.value || null }),
                  )
                }
              />
            </span>
          </Field>
          <MealDaysPicker meal={meal} onChange={change} />
          <div className="pb-settings-note">
            <NoteInput
              label="Swaps allowed"
              help="Clients can pick these instead without it counting as a change."
              placeholder="Bajra roti, Moong dal"
              value={meal.instructions ?? ""}
              onCommit={(instructions) =>
                change((current) => updateMeal(current, meal.id, { instructions }))
              }
            />
          </div>
          <div className="pb-panel-f">
            <Button
              variant="secondary"
              className="pb-panel-done"
              onClick={() => setSettings(false)}
            >
              Done
            </Button>
          </div>
        </div>
      ) : swaps ? (
        <p className="pb-swaps">
          <b>Swaps allowed</b> {swaps}
        </p>
      ) : null}

      {items.length > 0 ? (
        <table
          className="pb-table is-food"
          aria-label={`Foods in ${name}`}
          onKeyDown={moveBetweenRows}
        >
          <thead>
            <tr>
              <th scope="col">Food</th>
              <th scope="col">Quantity</th>
              <th scope="col">Per unit</th>
              <th scope="col">Energy</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <FoodRow
                // Foods have no id of their own; place, name and serving tell them apart.
                key={`${index}-${item.name}-${item.serving.label}`}
                item={item}
                index={index}
                count={items.length}
                mealId={meal.id}
                change={change}
                onRemoved={() => focusAfterRemoving(index)}
              />
            ))}
          </tbody>
        </table>
      ) : (
        <p className="pb-none">No foods yet. Add them from the library.</p>
      )}

      <footer className="pb-card-f">
        <Button variant="quiet" disabled={full} onClick={onAddFood}>
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add food
        </Button>
        {full ? <p>A meal holds up to {PLAN_COMPOSITION_LIMITS.itemsPerMeal} foods.</p> : null}
      </footer>
    </section>
  );
}

function FoodRow({
  item,
  index,
  count,
  mealId,
  change,
  onRemoved,
}: {
  item: MealFoodItem;
  index: number;
  count: number;
  mealId: string;
  change: Change;
  onRemoved: () => void;
}) {
  const sourceId = item.sourceFoodLibraryItemId;
  const measured = item.snapshotKind === "calculated";
  const [library, setLibrary] = useState<FoodLibraryItem | null>(null);
  useEffect(() => {
    if (!sourceId || !measured) return;
    let live = true;
    void loadLibraryFood(sourceId, item.name).then((found) => {
      if (live) setLibrary(found);
    });
    return () => {
      live = false;
    };
  }, [sourceId, item.name, measured]);
  const servings = (library?.servings ?? []).filter((s) => s.conversionScaled != null);

  function setQuantity(quantity: number) {
    if (item.snapshotKind !== "calculated") return;
    const quantityScaled = Math.max(1, Math.round(quantity * NUTRIENT_SCALE));
    change((current) =>
      updateFoodItem(current, mealId, index, materializeFoodSnapshot({ ...item, quantityScaled })),
    );
  }

  function setServing(servingId: string) {
    if (!library || item.snapshotKind !== "calculated") return;
    let next: MealFoodItem;
    try {
      next = foodSnapshotFromLibrary(library, servingId, item.quantityScaled);
    } catch {
      return; // The library no longer has that serving; the row keeps the one it has.
    }
    change((current) => updateFoodItem(current, mealId, index, next));
  }

  return (
    <tr data-testid="food-row">
      <th scope="row">
        <span className="pb-what">
          <span className="ui-tile is-meal pb-food-tile" aria-hidden>
            <Utensils strokeWidth={1.75} />
          </span>
          <span>
            <b>{item.name}</b>
          </span>
        </span>
      </th>
      <td>
        <span className="pb-qty">
          {measured ? (
            <CellInput
              col="quantity"
              label={`Quantity of ${item.name}`}
              text={formatScaledQuantity(item.quantityScaled)}
              parse={parseQuantity}
              inputMode="decimal"
              onCommit={setQuantity}
            />
          ) : null}
          {servings.length > 1 ? (
            <select
              className="pb-serving"
              aria-label={`Serving of ${item.name}`}
              value={(measured && item.sourceServingId) || servings[0]!.id}
              onChange={(event) => setServing(event.target.value)}
            >
              {servings.map((serving) => (
                <option key={serving.id} value={serving.id}>
                  {serving.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="pb-serving-one">{item.serving.label}</span>
          )}
        </span>
      </td>
      <td>{kcalPerUnit(item) ?? "–"}</td>
      <td>
        <b>{foodKcal(item) ?? "Not known"}</b>
      </td>
      <td className="pb-more">
        <OverflowMenu
          label={`Actions for ${item.name}`}
          items={[
            {
              id: "up",
              label: "Move up",
              disabled: index === 0,
              onSelect: () => change((c) => moveFoodItem(c, mealId, index, -1)),
            },
            {
              id: "down",
              label: "Move down",
              disabled: index === count - 1,
              onSelect: () => change((c) => moveFoodItem(c, mealId, index, 1)),
            },
            {
              id: "remove",
              label: "Remove",
              destructive: true,
              dividerBefore: true,
              onSelect: () => {
                change((c) => removeFoodItem(c, mealId, index), `${item.name} removed`);
                onRemoved();
              },
            },
          ]}
        />
      </td>
    </tr>
  );
}
