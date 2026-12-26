import type { WorkoutSetTarget } from "@fitbud/contracts";
import { OverflowMenu } from "../OverflowMenu";
import { PLAN_COMPOSITION_LIMITS, sortedByOrder } from "../plan-composition";
import { CellInput, moveBetweenRows } from "./CellInput";
import { parseReps, parseRest, parseRpe, parseText } from "./cells";
import { formatRestLabel } from "./formatters";

type SetPatch = Partial<
  Pick<WorkoutSetTarget, "reps" | "loadLabel" | "rpe" | "restSeconds" | "notes">
>;

/** One row per set, for an exercise whose sets are not all the same. */
export function SetTable({
  sets,
  exerciseName,
  onUpdate,
  onDuplicate,
  onRemove,
}: {
  sets: WorkoutSetTarget[];
  exerciseName: string;
  onUpdate: (setId: string, patch: SetPatch) => void;
  onDuplicate: (setId: string) => void;
  onRemove: (setId: string) => void;
}) {
  const rows = sortedByOrder(sets);
  const full = rows.length >= PLAN_COMPOSITION_LIMITS.setsPerExercise;
  return (
    <table
      className="pb-sets"
      aria-label={`Sets for ${exerciseName || "exercise"}`}
      onKeyDown={moveBetweenRows}
    >
      <thead>
        <tr>
          <th scope="col">Set</th>
          <th scope="col">Reps</th>
          <th scope="col">Load</th>
          <th scope="col">RPE</th>
          <th scope="col">Rest</th>
          <th scope="col">Note</th>
          <th scope="col">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((set) => (
          <tr
            key={set.id}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
                event.preventDefault();
                if (!full) onDuplicate(set.id);
              }
            }}
          >
            <th scope="row">{set.order}</th>
            <td>
              <CellInput
                col="set-reps"
                label={`Set ${set.order} reps`}
                text={set.reps == null ? "" : String(set.reps)}
                parse={parseReps}
                inputMode="numeric"
                onCommit={(reps) => onUpdate(set.id, { reps })}
              />
            </td>
            <td>
              <CellInput
                col="set-load"
                label={`Set ${set.order} load`}
                text={set.loadLabel ?? ""}
                parse={parseText}
                hint="40 kg"
                maxLength={80}
                onCommit={(loadLabel) => onUpdate(set.id, { loadLabel })}
              />
            </td>
            <td>
              <CellInput
                col="set-rpe"
                label={`Set ${set.order} RPE`}
                text={set.rpe == null ? "" : String(set.rpe)}
                parse={parseRpe}
                inputMode="decimal"
                onCommit={(rpe) => onUpdate(set.id, { rpe })}
              />
            </td>
            <td>
              <CellInput
                col="set-rest"
                label={`Set ${set.order} rest`}
                text={formatRestLabel(set.restSeconds)}
                parse={parseRest}
                hint="90 s"
                maxLength={40}
                onCommit={(restSeconds) => onUpdate(set.id, { restSeconds })}
              />
            </td>
            <td className="pb-sets-note">
              <CellInput
                col="set-note"
                label={`Set ${set.order} note`}
                text={set.notes ?? ""}
                parse={parseText}
                maxLength={200}
                wide
                onCommit={(notes) => onUpdate(set.id, { notes })}
              />
            </td>
            <td className="pb-more">
              <OverflowMenu
                label={`Set ${set.order} actions`}
                items={[
                  {
                    id: "duplicate",
                    label: "Duplicate set",
                    disabled: full,
                    onSelect: () => onDuplicate(set.id),
                  },
                  {
                    id: "delete",
                    label: "Remove set",
                    destructive: true,
                    disabled: rows.length <= 1,
                    onSelect: () => onRemove(set.id),
                  },
                ]}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
