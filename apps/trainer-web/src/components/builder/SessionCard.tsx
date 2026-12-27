import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { PlanContent, WorkoutDay, WorkoutExercise } from "@fitbud/contracts";
import { Copy, Plus } from "lucide-react";
import { OverflowMenu, type OverflowMenuItem } from "../OverflowMenu";
import {
  PLAN_COMPOSITION_LIMITS,
  duplicateExercise,
  duplicateSetTarget,
  moveExercise,
  moveExerciseToDay,
  removeExercise,
  removeSetTarget,
  sortedByOrder,
  swapExerciseFromLibrary,
  updateExercise,
  updateSetTarget,
  updateWorkoutDay,
} from "../plan-composition";
import {
  count,
  daySets,
  exerciseTargets,
  exerciseWhere,
  weekdayShort,
} from "../plan-view/planView";
import { Button, LibraryThumb } from "../ui";
import { CellInput, NameInput, NoteInput, moveBetweenRows } from "./CellInput";
import { parseReps, parseRest, parseSets, parseText } from "./cells";
import { ExerciseDetailPanel } from "./ExerciseDetailPanel";
import { ExerciseSwap } from "./ExerciseSwap";
import { formatRestLabel } from "./formatters";
import { matchFirstSet, setEverySet, setSetCount } from "./prescription";
import { SetTable } from "./SetTable";
import { WorkoutWeekdayPicker } from "./WeekdayPickers";
import type { Change } from "./change";

/** What is open under an exercise's row; one at a time, so the table stays readable. */
type RowPanel = "sets" | "cue" | "move" | "swap";

const PANEL_NAME: Record<RowPanel, string> = {
  sets: "each set",
  cue: "coach cue",
  move: "move to another day",
  swap: "swap",
};

const COLUMNS = 6;

/** "RPE 8", or each set's own when they differ. Said here because it has no column. */
function rpeLine(exercise: WorkoutExercise): string | null {
  const values = sortedByOrder(exercise.setTargets).map((set) => set.rpe);
  if (values.every((value) => value == null)) return null;
  const words = values.map((value) => (value == null ? "–" : String(value)));
  return `RPE ${new Set(words).size === 1 ? words[0] : words.join(", ")}`;
}

/** One workout as a table card: every set, rep, load and rest edited where it is read. */
export function SessionCard({
  day,
  days,
  change,
  onRemove,
  onCopy,
  onMoved,
  onActive,
  onAddExercise,
  pickWeekday,
}: {
  day: WorkoutDay;
  /** Every workout in the plan: who holds which weekday, and where an exercise can move. */
  days: readonly WorkoutDay[];
  change: Change;
  /** Not given when this is the last workout the plan must keep. */
  onRemove: (() => void) | null;
  /** Not given when every weekday is taken or the plan is full. */
  onCopy: (() => void) | null;
  onMoved: (weekday: number) => void;
  /** This card has the cursor, so the library adds here. */
  onActive: () => void;
  onAddExercise: () => void;
  /** A schedule message asked for this workout's weekday; changes on every ask. */
  pickWeekday?: number;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const moveRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const moveId = useId();
  const [moving, setMoving] = useState(false);
  const [noting, setNoting] = useState(false);
  const [open, setOpen] = useState<{ exerciseId: string; panel: RowPanel } | null>(null);
  const [detail, setDetail] = useState<{ id: string; name: string } | null>(null);
  const exercises = sortedByOrder(day.exercises);
  const unplaced = day.weekday == null;
  const full = exercises.length >= PLAN_COMPOSITION_LIMITS.exercisesPerDay;
  const name = day.name.trim() || "Workout";
  const note = day.instructions?.trim();

  useEffect(() => {
    if (pickWeekday) setMoving(true);
  }, [pickWeekday]);

  useEffect(() => {
    if (!moving) return;
    const picker = cardRef.current?.querySelector('[data-schedule-focus="workout"]');
    (
      picker?.querySelector<HTMLInputElement>("input:checked") ??
      picker?.querySelector<HTMLInputElement>("input:not(:disabled)")
    )?.focus();
  }, [moving, pickWeekday]);

  function focusRowMenu(exerciseId: string | undefined) {
    const row = exerciseId ? `[data-exercise="${exerciseId}"] .pb-more .overflow-menu-trigger` : null;
    const card = cardRef.current;
    (
      (row ? card?.querySelector<HTMLElement>(row) : null) ??
      card?.querySelector<HTMLElement>(".pb-card-f button")
    )?.focus();
  }

  function closePanel(exerciseId: string) {
    setOpen(null);
    focusRowMenu(exerciseId);
  }

  /** After a row leaves, the cursor goes to its neighbour rather than to the top of the page. */
  function focusBeside(index: number) {
    const neighbour = exercises[index + 1] ?? exercises[index - 1];
    setOpen(null);
    window.setTimeout(() => focusRowMenu(neighbour?.id), 0);
  }

  return (
    <section
      ref={cardRef}
      className="pb-card"
      aria-label={name}
      data-testid="session-board"
      data-workout={day.id}
      onFocusCapture={onActive}
    >
      <header className="pb-card-h">
        <div className="pb-card-t">
          <h3 className="sr-only">{name}</h3>
          <NameInput
            inputRef={nameRef}
            value={day.name}
            label="Workout name"
            maxLength={120}
            onCommit={(next) =>
              change((current) => updateWorkoutDay(current, day.id, { name: next }))
            }
          />
          <p>
            {[count(exercises.length, "exercise"), count(daySets(day), "set")].join(" · ")}
            {day.required === false ? " · Optional" : ""}
          </p>
        </div>
        <div className="pb-card-actions">
          <Button variant="ghost" className="pb-link" onClick={() => nameRef.current?.select()}>
            Rename
          </Button>
          {unplaced ? null : (
            <button
              ref={moveRef}
              type="button"
              className="ui-btn ui-btn-ghost pb-link"
              aria-expanded={moving}
              aria-controls={moving ? moveId : undefined}
              onClick={() => setMoving((value) => !value)}
            >
              Move
            </button>
          )}
          {onCopy ? (
            <Button variant="secondary" data-testid="duplicate-day" onClick={onCopy}>
              <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
              Copy day
            </Button>
          ) : null}
          <OverflowMenu
            label={`Actions for ${name}`}
            items={[
              {
                id: "note",
                label: note ? "Edit workout note" : "Add workout note",
                onSelect: () => setNoting(true),
              },
              ...(onRemove
                ? [
                    {
                      id: "remove",
                      label: "Remove workout",
                      destructive: true,
                      dividerBefore: true,
                      onSelect: onRemove,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </header>

      {moving || unplaced ? (
        <div className="pb-panel" id={moveId}>
          <WorkoutWeekdayPicker
            day={day}
            days={days}
            onChange={change}
            onPicked={(weekday) => {
              setMoving(false);
              onMoved(weekday);
              window.setTimeout(() => moveRef.current?.focus(), 0);
            }}
          />
        </div>
      ) : null}

      {noting ? (
        <PanelBox label="Workout note" onClose={() => setNoting(false)}>
          <NoteInput
            label="Workout note"
            help="Shown to the client with this workout."
            placeholder="Push focus. Leave 1–2 reps in reserve."
            value={day.instructions ?? ""}
            onCommit={(instructions) =>
              change((current) => updateWorkoutDay(current, day.id, { instructions }))
            }
          />
          <div className="pb-panel-f">
            <Button variant="secondary" className="pb-panel-done" onClick={() => setNoting(false)}>
              Done
            </Button>
          </div>
        </PanelBox>
      ) : note ? (
        <p className="pv-cue">{note}</p>
      ) : null}

      {exercises.length > 0 ? (
        <table className="pb-table" aria-label={`Exercises in ${name}`} onKeyDown={moveBetweenRows}>
          <thead>
            <tr>
              <th scope="col">Exercise</th>
              <th scope="col">Sets</th>
              <th scope="col">Reps</th>
              <th scope="col">Load</th>
              <th scope="col">Rest</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          {exercises.map((exercise, index) => (
            <ExerciseRows
              key={exercise.id}
              day={day}
              days={days}
              exercise={exercise}
              first={index === 0}
              last={index === exercises.length - 1}
              full={full}
              panel={open?.exerciseId === exercise.id ? open.panel : null}
              onPanel={(panel) =>
                panel ? setOpen({ exerciseId: exercise.id, panel }) : closePanel(exercise.id)
              }
              onDetails={(id) => setDetail({ id, name: exercise.name })}
              onGone={() => focusBeside(index)}
              change={change}
            />
          ))}
        </table>
      ) : (
        <p className="pb-none" data-testid="session-empty">
          No exercises yet. Add them from the library.
        </p>
      )}

      <footer className="pb-card-f">
        <Button variant="quiet" disabled={full} onClick={onAddExercise}>
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add exercise
        </Button>
        {full ? (
          <p>A workout holds up to {PLAN_COMPOSITION_LIMITS.exercisesPerDay} exercises.</p>
        ) : null}
      </footer>

      <ExerciseDetailPanel
        exerciseId={detail?.id ?? null}
        exerciseName={detail?.name ?? "Exercise details"}
        onClose={() => setDetail(null)}
      />
    </section>
  );
}

function ExerciseRows({
  day,
  days,
  exercise,
  first,
  last,
  full,
  panel,
  onPanel,
  onDetails,
  onGone,
  change,
}: {
  day: WorkoutDay;
  days: readonly WorkoutDay[];
  exercise: WorkoutExercise;
  first: boolean;
  last: boolean;
  full: boolean;
  panel: RowPanel | null;
  onPanel: (panel: RowPanel | null) => void;
  onDetails: (libraryItemId: string) => void;
  /** This row is leaving the table; put the cursor somewhere that stays. */
  onGone: () => void;
  change: Change;
}) {
  const name = exercise.name || "Untitled exercise";
  const libraryId = exercise.sourceExerciseLibraryItemId;
  const targets = exerciseTargets(exercise);
  const sets = sortedByOrder(exercise.setTargets);
  const sample = sets[0];
  const extra = [
    exerciseWhere(exercise),
    rpeLine(exercise),
    sets.some((set) => set.notes?.trim()) ? "Set notes" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const cue = exercise.instructions?.trim();
  const others = days.filter((other) => other.id !== day.id);
  const edit = (update: (current: PlanContent, dayId: string, exerciseId: string) => PlanContent) =>
    change((current) => update(current, day.id, exercise.id));

  const items: OverflowMenuItem[] = [
    { id: "sets", label: "Edit each set", onSelect: () => onPanel("sets") },
    { id: "cue", label: cue ? "Edit coach cue" : "Add coach cue", onSelect: () => onPanel("cue") },
    { id: "swap", label: "Swap exercise", onSelect: () => onPanel("swap") },
    ...(libraryId
      ? [{ id: "details", label: "Exercise details", onSelect: () => onDetails(libraryId) }]
      : []),
    {
      id: "up",
      label: "Move up",
      dividerBefore: true,
      disabled: first,
      onSelect: () => edit((c, d, e) => moveExercise(c, d, e, -1)),
    },
    {
      id: "down",
      label: "Move down",
      disabled: last,
      onSelect: () => edit((c, d, e) => moveExercise(c, d, e, 1)),
    },
    ...(others.length > 0
      ? [{ id: "move", label: "Move to another day", onSelect: () => onPanel("move") }]
      : []),
    {
      id: "duplicate",
      label: "Duplicate",
      disabled: full,
      onSelect: () => edit(duplicateExercise),
    },
    {
      id: "remove",
      label: "Remove",
      destructive: true,
      dividerBefore: true,
      onSelect: () => {
        change((c) => removeExercise(c, day.id, exercise.id), `${name} removed`);
        onGone();
      },
    },
  ];

  return (
    <tbody className={panel ? "is-open" : undefined} data-exercise={exercise.id}>
      <tr data-testid="exercise-row">
        <th scope="row">
          <span className="pb-what">
            <LibraryThumb name={name} libraryItemId={libraryId} />
            <span>
              <b>{name}</b>
              {extra ? <span>{extra}</span> : null}
              {cue ? (
                <span className="pb-cue" title={cue}>
                  {cue}
                </span>
              ) : null}
            </span>
          </span>
        </th>
        <td>
          <CellInput
            col="sets"
            label={`Sets for ${name}`}
            text={String(sets.length)}
            parse={parseSets}
            inputMode="numeric"
            // "1" on the way to "10" must not drop the other sets.
            keepOnPause={(value) => value >= sets.length}
            onCommit={(value) => edit((c, d, e) => setSetCount(c, d, e, value))}
          />
        </td>
        <td>
          <SharedCell
            col="reps"
            what="Reps"
            exerciseName={name}
            values={sets.map((set) => (set.reps == null ? "" : String(set.reps)))}
            text={targets.reps}
            onEachSet={() => onPanel("sets")}
          >
            <CellInput
              col="reps"
              label={`Reps for ${name}`}
              text={sample?.reps == null ? "" : String(sample.reps)}
              parse={parseReps}
              inputMode="numeric"
              onCommit={(reps) => edit((c, d, e) => setEverySet(c, d, e, { reps }))}
            />
          </SharedCell>
        </td>
        <td>
          <SharedCell
            col="load"
            what="Load"
            exerciseName={name}
            values={sets.map((set) => set.loadLabel?.trim() ?? "")}
            text={targets.load}
            onEachSet={() => onPanel("sets")}
          >
            <CellInput
              col="load"
              label={`Load for ${name}`}
              text={sample?.loadLabel ?? ""}
              parse={parseText}
              hint="40 kg"
              maxLength={80}
              onCommit={(loadLabel) => edit((c, d, e) => setEverySet(c, d, e, { loadLabel }))}
            />
          </SharedCell>
        </td>
        <td>
          <SharedCell
            col="rest"
            what="Rest"
            exerciseName={name}
            values={sets.map((set) => formatRestLabel(set.restSeconds))}
            text={targets.rest}
            onEachSet={() => onPanel("sets")}
          >
            <CellInput
              col="rest"
              label={`Rest for ${name}`}
              text={formatRestLabel(sample?.restSeconds)}
              parse={parseRest}
              hint="90 s"
              maxLength={40}
              onCommit={(restSeconds) => edit((c, d, e) => setEverySet(c, d, e, { restSeconds }))}
            />
          </SharedCell>
        </td>
        <td className="pb-more">
          <OverflowMenu label={`Actions for ${name}`} items={items} />
        </td>
      </tr>
      {panel ? (
        <tr className="pb-detail">
          <td colSpan={COLUMNS}>
            <PanelBox key={panel} label={`${name}, ${PANEL_NAME[panel]}`} onClose={() => onPanel(null)}>
              {panel === "sets" ? (
                <>
                  <SetTable
                    sets={exercise.setTargets}
                    exerciseName={name}
                    onUpdate={(setId, patch) => edit((c, d, e) => updateSetTarget(c, d, e, setId, patch))}
                    onDuplicate={(setId) => edit((c, d, e) => duplicateSetTarget(c, d, e, setId))}
                    onRemove={(setId) => edit((c, d, e) => removeSetTarget(c, d, e, setId))}
                  />
                  <div className="pb-panel-f">
                    <Button
                      variant="quiet"
                      disabled={sets.length >= PLAN_COMPOSITION_LIMITS.setsPerExercise}
                      onClick={() => edit((c, d, e) => setSetCount(c, d, e, sets.length + 1))}
                    >
                      <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
                      Add set
                    </Button>
                    {sets.length > 1 ? (
                      <Button variant="ghost" onClick={() => edit(matchFirstSet)}>
                        Make every set like set 1
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      className="pb-panel-done"
                      onClick={() => onPanel(null)}
                    >
                      Done
                    </Button>
                  </div>
                </>
              ) : null}
              {panel === "cue" ? (
                <>
                  <NoteInput
                    label="Coach cue"
                    help="Shown on the client's set screen."
                    placeholder="Brace, sit between the hips, knees out."
                    value={exercise.instructions ?? ""}
                    onCommit={(instructions) =>
                      edit((c, d, e) => updateExercise(c, d, e, { instructions }))
                    }
                  />
                  <div className="pb-panel-f">
                    <Button
                      variant="secondary"
                      className="pb-panel-done"
                      onClick={() => onPanel(null)}
                    >
                      Done
                    </Button>
                  </div>
                </>
              ) : null}
              {panel === "swap" ? (
                <ExerciseSwap
                  exercise={exercise}
                  onCancel={() => onPanel(null)}
                  onUse={(item) => {
                    edit((c, d, e) => swapExerciseFromLibrary(c, d, e, item));
                    onPanel(null);
                  }}
                />
              ) : null}
              {panel === "move" ? (
                <div className="pb-move">
                  <p className="pb-panel-t">Move {name} to</p>
                  <ul>
                    {others.map((other) => {
                      const where = [
                        other.weekday == null ? "No day yet" : weekdayShort(other.weekday),
                        other.name.trim() || "Workout",
                      ].join(" · ");
                      const taken =
                        other.exercises.length >= PLAN_COMPOSITION_LIMITS.exercisesPerDay;
                      return (
                        <li key={other.id}>
                          <Button
                            variant="secondary"
                            disabled={taken}
                            onClick={() => {
                              change(
                                (c) => moveExerciseToDay(c, day.id, exercise.id, other.id),
                                `${name} moved to ${where}`,
                              );
                              onGone();
                            }}
                          >
                            {where}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="pb-panel-f">
                    <Button
                      variant="ghost"
                      className="pb-panel-done"
                      onClick={() => onPanel(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
            </PanelBox>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

/**
 * The cell for a target every set shares. When the sets differ it shows each one and
 * opens them, so typing here can never flatten a pyramid into one number.
 */
function SharedCell({
  col,
  what,
  exerciseName,
  values,
  text,
  onEachSet,
  children,
}: {
  col: string;
  what: string;
  exerciseName: string;
  values: readonly string[];
  text: string | null;
  onEachSet: () => void;
  children: ReactNode;
}) {
  if (new Set(values).size <= 1) return <>{children}</>;
  return (
    <button
      type="button"
      className="pb-in pb-in-each"
      data-col={col}
      aria-label={`${what} for ${exerciseName}: ${text ?? ""}. Edit each set`}
      title="The sets differ. Open to edit each one."
      onClick={onEachSet}
    >
      {text}
    </button>
  );
}

/** Opens in the card with the cursor in it. Escape closes it. */
function PanelBox({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    (node?.querySelector<HTMLElement>("input, textarea, button") ?? node)?.focus();
  }, []);
  return (
    <div
      ref={ref}
      className="pb-panel"
      role="group"
      aria-label={label}
      tabIndex={-1}
      data-testid="builder-panel"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      {children}
    </div>
  );
}
