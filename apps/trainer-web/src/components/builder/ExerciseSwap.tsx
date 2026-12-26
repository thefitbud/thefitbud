import { useEffect, useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import type { ExerciseLibraryItem, WorkoutExercise } from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { apiClient } from "../../lib/api";
import { Button } from "../ui";
import { exerciseTargets } from "../plan-view/planView";

type State =
  | { status: "loading" }
  | { status: "ready"; items: ExerciseLibraryItem[] }
  | { status: "error"; message: string };

function equipmentLabel(equipment: readonly string[]): string {
  return equipment.length > 0
    ? equipment.map((value) => labelFor("equipment", value)).join(", ")
    : "No equipment";
}

/**
 * Swap options for one exercise (plan editor): other exercises that train the same
 * movement pattern, with their equipment. Picking one only previews it. "Use in editor"
 * applies it to the open draft; nothing is published here, and Cancel leaves the
 * exercise as it was.
 */
export function ExerciseSwap({
  exercise,
  onUse,
  onCancel,
}: {
  exercise: WorkoutExercise;
  onUse: (item: ExerciseLibraryItem) => void;
  onCancel: () => void;
}) {
  const libraryId = exercise.sourceExerciseLibraryItemId;
  const [state, setState] = useState<State>(
    libraryId ? { status: "loading" } : { status: "ready", items: [] },
  );
  const [picked, setPicked] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!libraryId) return;
    let cancelled = false;
    setState({ status: "loading" });
    apiClient
      .getExerciseAlternatives(libraryId)
      .then((result) => {
        if (!cancelled) setState({ status: "ready", items: result.items });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            message: userFacingMessage(err, {
              fallback: "Could not load swap options.",
            }),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [libraryId, attempt]);

  const sets = exercise.setTargets.length;
  // Every set's own reps when they differ, so the preview never flattens a pyramid.
  const reps = exerciseTargets(exercise).reps;
  const totalReps = exercise.setTargets.reduce((sum, target) => sum + (target.reps ?? 0), 0);
  const items = state.status === "ready" ? state.items : [];
  const chosen = items.find((item) => item.id === picked) ?? null;
  const hadLoad = exercise.setTargets.some((target) => target.loadLabel);

  return (
    <section className="builder-swap" aria-label={`Swap ${exercise.name}`}>
      <h3 className="builder-swap-title">Swap {exercise.name}</h3>
      {state.status === "loading" ? (
        <p className="muted" role="status">
          Loading swap options…
        </p>
      ) : null}
      {state.status === "error" ? (
        <p className="form-error" role="alert">
          {state.message}{" "}
          <button type="button" className="button-link" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      ) : null}
      {state.status === "ready" && items.length === 0 ? (
        <p className="muted" role="status">
          {libraryId
            ? "No other exercises share this movement."
            : "This exercise is not from the library, so there are no matches to offer."}
        </p>
      ) : null}
      {items.length > 0 ? (
        <ul className="builder-swap-list" role="radiogroup" aria-label="Swap options">
          {items.map((item) => (
            <li key={item.id}>
              <label className="builder-swap-option">
                <input
                  type="radio"
                  name="exercise-swap"
                  checked={picked === item.id}
                  onChange={() => setPicked(item.id)}
                />
                <span className="builder-swap-name">{item.name}</span>
                <span className="builder-swap-equipment">{equipmentLabel(item.equipment)}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {chosen ? (
        <div className="builder-swap-preview" role="status">
          <p>
            Keeps {sets} {sets === 1 ? "set" : "sets"}
            {reps !== null ? ` × ${reps} reps (${totalReps} reps in total)` : " with no rep target"}.
          </p>
          <p>
            {exercise.equipment.length > 0
              ? `Equipment: ${equipmentLabel(exercise.equipment)} → ${equipmentLabel(chosen.equipment)}.`
              : `Equipment: ${equipmentLabel(chosen.equipment)}.`}
          </p>
          {hadLoad ? (
            <p>The weight is cleared. Set it for {chosen.name} after you use it.</p>
          ) : null}
        </div>
      ) : null}
      <div className="builder-swap-actions">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!chosen} onClick={() => chosen && onUse(chosen)}>
          Use in editor
        </Button>
      </div>
    </section>
  );
}
