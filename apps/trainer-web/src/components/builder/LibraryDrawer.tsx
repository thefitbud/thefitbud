import { useEffect, type RefObject } from "react";
import type {
  ExerciseLibraryItem,
  FoodLibraryItem,
  MealPrescription,
  WorkoutDay,
} from "@fitbud/contracts";
import { X } from "lucide-react";
import { Button } from "../ui";
import { BuilderExerciseLibrary, BuilderFoodLibrary } from "./BuilderLibraryList";

/**
 * The library beside the day: a card with its own list from 1280 up, a drawer over
 * the page below that. The drawer stays open while exercises are added one by one.
 */
export function LibraryDrawer({
  kind,
  day,
  startsOn,
  meal,
  target,
  added,
  error,
  onAddExercise,
  onAddFood,
  searchRef,
  overlay = false,
  onClose,
  usedExerciseIds,
}: {
  kind: "workout" | "nutrition";
  day: WorkoutDay | null;
  /** The chosen rest day; adding an exercise starts a workout on it. */
  startsOn?: string;
  meal: MealPrescription | null;
  /** The workout or meal "+" adds to, when the page alone does not make it plain. */
  target: string | null;
  /** What the last "+" did, for the drawer, which covers the table. */
  added: string | null;
  error: string | null;
  onAddExercise: (item: ExerciseLibraryItem) => void;
  onAddFood: (item: FoodLibraryItem, servingId: string) => void;
  searchRef: RefObject<HTMLInputElement>;
  overlay?: boolean;
  onClose?: () => void;
  usedExerciseIds?: string[];
}) {
  const heading = kind === "workout" ? "Exercises" : "Foods";
  useEffect(() => {
    if (!overlay || !onClose) return;
    function onKey(event: KeyboardEvent) {
      // An exercise's details open over the drawer and take their own Escape.
      if (event.key === "Escape" && !event.defaultPrevented) onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlay, onClose]);

  return (
    <aside
      className={overlay ? "pb-lib is-drawer" : "pb-lib"}
      aria-label={heading}
      data-testid="library-drawer"
    >
      <header className="pb-lib-h">
        <div>
          <h2>{heading}</h2>
          {target ? <p>Adds to {target}</p> : null}
        </div>
        {overlay ? (
          <Button variant="ghost" onClick={onClose}>
            <X className="ui-i" strokeWidth={1.75} aria-hidden />
            Close
          </Button>
        ) : null}
      </header>
      {error ? (
        <p className="pb-lib-note is-error" role="alert">
          {error}
        </p>
      ) : null}
      <p className={overlay && added ? "pb-lib-note" : "sr-only"} role="status">
        {added}
      </p>
      {kind === "workout" ? (
        <BuilderExerciseLibrary
          day={day}
          startsOn={startsOn}
          onAdd={onAddExercise}
          searchRef={searchRef}
          usedIds={usedExerciseIds}
        />
      ) : (
        <BuilderFoodLibrary meal={meal} onAdd={onAddFood} searchRef={searchRef} />
      )}
    </aside>
  );
}
