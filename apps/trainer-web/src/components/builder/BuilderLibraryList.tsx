import { useEffect, useRef, useState, type RefObject } from "react";
import {
  NUTRIENT_SCALE,
  type ExerciseLibraryItem,
  type FoodLibraryItem,
  type MealPrescription,
  type WorkoutDay,
} from "@fitbud/contracts";
import { calculateServingNutrients, formatNumber, labelFor } from "@fitbud/core";
import { Info, Plus, Search } from "lucide-react";
import { apiClient } from "../../lib/api";
import { Chip, EndlessRows, LibraryThumb } from "../ui";
import { rememberExerciseThumbnails } from "../ui/LibraryThumb";
import { ExerciseDetailPanel } from "./ExerciseDetailPanel";
import { PLAN_COMPOSITION_LIMITS } from "../plan-composition";
import { useCursorPage, useDebounced } from "../../pages/templates/useCursorPage";
import { exerciseMetaLine } from "./formatters";

const PAGE_SIZE = 50;

/** Default serving meta for a food library row: `portion · kcal`. */
export function foodLibraryMetaLine(item: FoodLibraryItem): string {
  const serving = item.servings.find((candidate) => candidate.conversionScaled != null);
  if (!serving || serving.conversionScaled == null) {
    return "Needs a serving conversion";
  }
  const calculated = calculateServingNutrients(
    {
      energyKcalScaled: item.energyKcalScaled,
      proteinScaled: item.proteinScaled,
      carbsScaled: item.carbsScaled,
      fatScaled: item.fatScaled,
    },
    serving.conversionScaled,
    NUTRIENT_SCALE,
  );
  const kcal =
    calculated.energyKcalScaled != null
      ? `${formatNumber(Math.round(calculated.energyKcalScaled / NUTRIENT_SCALE))} kcal`
      : null;
  return [serving.label, kcal].filter(Boolean).join(" · ");
}

/**
 * Muscle filter chips (W-152's chip row). Values are the stored muscle keys
 * the library API matches on (primary or secondary); the set is the most
 * common primary muscles in the exercise library, kept short so the row fits
 * the 300 px pane in two lines.
 */
export const LIBRARY_MUSCLE_CHIPS = [
  "chest",
  "upper_back",
  "shoulders",
  "quads",
  "abs",
] as const;

function defaultFoodServingId(item: FoodLibraryItem): string | null {
  return item.servings.find((serving) => serving.conversionScaled != null)?.id ?? null;
}

export function BuilderExerciseLibrary({
  day,
  startsOn,
  onAdd,
  searchRef,
  usedIds,
}: {
  day: WorkoutDay | null;
  /** The chosen rest day, "Wednesday": the first exercise added starts a workout on it. */
  startsOn?: string;
  onAdd: (item: ExerciseLibraryItem) => void;
  searchRef: RefObject<HTMLInputElement>;
  /** Library ids already in this plan; browsing lists them early. */
  usedIds?: string[];
}) {
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState("");
  const nameQuery = useDebounced(q);
  /** The used ids the first page was sorted by: later pages continue that same order. */
  const usedAtStart = useRef(usedIds);
  const page = useCursorPage(JSON.stringify({ q: nameQuery.trim(), muscle }), (cursor) => {
    if (!cursor) usedAtStart.current = usedIds;
    return apiClient.listExerciseLibrary({
      cursor,
      limit: PAGE_SIZE,
      q: nameQuery.trim() || undefined,
      muscleGroup: muscle || undefined,
      // Browsing: own and already used exercises first. A search keeps its order.
      ...(nameQuery.trim()
        ? {}
        : { sort: "suggested" as const, used: usedAtStart.current }),
    });
  });
  const [detailItem, setDetailItem] = useState<{ id: string; name: string } | null>(null);
  // Plan rows reuse the drawings this list already holds instead of asking again.
  useEffect(() => {
    rememberExerciseThumbnails(page.items);
  }, [page.items]);
  const atLimit =
    day != null && day.exercises.length >= PLAN_COMPOSITION_LIMITS.exercisesPerDay;
  const canAdd = Boolean(day || startsOn) && !atLimit;

  return (
    <div className="builder-library-pane" data-testid="builder-exercise-library">
      <label className="builder-library-search ui-input is-search">
        <Search className="ui-i" strokeWidth={1.75} aria-hidden />
        <span className="sr-only">Search exercises</span>
        <input
          ref={searchRef}
          type="search"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            // Only what the list shows for this search, never the list before it.
            const first = q === nameQuery && !page.loading ? page.items[0] : undefined;
            if (event.key === "Enter" && first && canAdd) {
              event.preventDefault();
              onAdd(first);
            }
          }}
          placeholder="Search exercises"
          autoComplete="off"
        />
      </label>
      <div
        className="builder-library-chips"
        role="group"
        aria-label="Muscle group"
        data-testid="builder-library-chips"
      >
        <Chip selected={muscle === ""} onClick={() => setMuscle("")}>
          All
        </Chip>
        {LIBRARY_MUSCLE_CHIPS.map((value) => (
          <Chip key={value} selected={muscle === value} onClick={() => setMuscle(value)}>
            {labelFor("body_part", value)}
          </Chip>
        ))}
      </div>
      {!day ? (
        <p className="muted">
          {startsOn
            ? `Adding an exercise starts a workout on ${startsOn}.`
            : "Choose a workout to add exercises to."}
        </p>
      ) : null}
      {atLimit ? (
        <p className="muted">
          This workout is full. It holds up to {PLAN_COMPOSITION_LIMITS.exercisesPerDay} exercises.
        </p>
      ) : null}
      {page.error && !page.moreError ? (
        <p className="form-error" role="alert">
          {page.error}{" "}
          <button type="button" className="button-link" onClick={page.reload}>
            Retry
          </button>
        </p>
      ) : null}
      {page.loading ? (
        <p className="muted" aria-busy="true">
          Searching exercises…
        </p>
      ) : page.items.length === 0 ? (
        <p className="muted" role="status">
          {muscle ? "No exercises match that search and muscle." : "No exercises match that search."}
        </p>
      ) : (
        <div className="builder-library-list">
        <ul className="builder-library-rows">
          {page.items.map((item) => {
            const meta = exerciseMetaLine(item);
            return (
              <li key={item.id} className="builder-library-row">
                <button
                  type="button"
                  className="builder-library-info"
                  aria-label={`Details for ${item.name}`}
                  title="Details"
                  onClick={(event) => {
                    event.currentTarget.focus();
                    setDetailItem({ id: item.id, name: item.name });
                  }}
                >
                  <LibraryThumb name={item.name} thumbnailUrl={item.thumbnailUrl ?? null} />
                  <Info className="pb-info" size={15} strokeWidth={2} aria-hidden />
                </button>
                <button
                  type="button"
                  className="builder-library-card"
                  disabled={!canAdd}
                  onClick={() => onAdd(item)}
                  aria-label={
                    meta ? `Add ${item.name}, ${meta}` : `Add ${item.name}`
                  }
                >
                  <span className="builder-library-copy">
                    <span className="builder-library-name">{item.name}</span>
                    {meta ? (
                      <span className="builder-library-meta">{meta}</span>
                    ) : null}
                  </span>
                  <span className="builder-library-add" aria-hidden="true">
                    <Plus className="ui-i" strokeWidth={1.75} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <EndlessRows
          more={Boolean(page.nextCursor)}
          loading={page.loadingMore}
          onMore={page.loadMore}
          error={page.moreError}
          end={page.items.length > PAGE_SIZE ? `All ${page.items.length} exercises` : undefined}
          noun="exercises"
        />
        </div>
      )}
      <ExerciseDetailPanel
        exerciseId={detailItem?.id ?? null}
        exerciseName={detailItem?.name ?? "Exercise details"}
        onClose={() => setDetailItem(null)}
      />
    </div>
  );
}

export function BuilderFoodLibrary({
  meal,
  onAdd,
  searchRef,
}: {
  meal: MealPrescription | null;
  onAdd: (item: FoodLibraryItem, servingId: string) => void;
  searchRef: RefObject<HTMLInputElement>;
}) {
  const [q, setQ] = useState("");
  const nameQuery = useDebounced(q);
  const page = useCursorPage(nameQuery.trim(), (cursor) =>
    apiClient.listFoodLibrary({
      cursor,
      limit: PAGE_SIZE,
      q: nameQuery.trim() || undefined,
    }),
  );
  const atLimit =
    meal != null && (meal.items ?? []).length >= PLAN_COMPOSITION_LIMITS.itemsPerMeal;
  const canAdd = Boolean(meal) && !atLimit;

  return (
    <div className="builder-library-pane" data-testid="builder-food-library">
      <label className="builder-library-search ui-input is-search">
        <Search className="ui-i" strokeWidth={1.75} aria-hidden />
        <span className="sr-only">Search foods</span>
        <input
          ref={searchRef}
          type="search"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            // Only what the list shows for this search, never the list before it.
            const first = q === nameQuery && !page.loading ? page.items[0] : undefined;
            const servingId = first ? defaultFoodServingId(first) : null;
            if (event.key === "Enter" && first && servingId && canAdd) {
              event.preventDefault();
              onAdd(first, servingId);
            }
          }}
          placeholder="Search foods"
          autoComplete="off"
        />
      </label>
      {!meal ? <p className="muted">Add a meal first, then its foods.</p> : null}
      {atLimit ? (
        <p className="muted">
          This meal is full. It holds up to {PLAN_COMPOSITION_LIMITS.itemsPerMeal} foods.
        </p>
      ) : null}
      {page.error && !page.moreError ? (
        <p className="form-error" role="alert">
          {page.error}{" "}
          <button type="button" className="button-link" onClick={page.reload}>
            Retry
          </button>
        </p>
      ) : null}
      {page.loading ? (
        <p className="muted" aria-busy="true">
          Searching foods…
        </p>
      ) : page.items.length === 0 ? (
        <p className="muted" role="status">
          No foods match that search.
        </p>
      ) : (
        <div className="builder-library-list">
        <ul className="builder-library-rows">
          {page.items.map((item) => {
            const servingId = defaultFoodServingId(item);
            const meta = foodLibraryMetaLine(item);
            const disabled = !canAdd || !servingId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="builder-library-card"
                  disabled={disabled}
                  onClick={() => {
                    if (servingId) onAdd(item, servingId);
                  }}
                  aria-label={
                    meta ? `Add ${item.name}, ${meta}` : `Add ${item.name}`
                  }
                >
                  <span className="builder-library-copy">
                    <span className="builder-library-name">{item.name}</span>
                    <span className="builder-library-meta">{meta}</span>
                  </span>
                  <span className="builder-library-add" aria-hidden="true">
                    <Plus className="ui-i" strokeWidth={1.75} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <EndlessRows
          more={Boolean(page.nextCursor)}
          loading={page.loadingMore}
          onMore={page.loadMore}
          error={page.moreError}
          end={page.items.length > PAGE_SIZE ? `All ${page.items.length} foods` : undefined}
          noun="foods"
        />
        </div>
      )}
    </div>
  );
}
