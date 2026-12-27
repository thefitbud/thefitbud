import { useId, type ReactNode } from "react";
import type { PlanContent, WorkoutDay } from "@fitbud/contracts";
import { Plus } from "lucide-react";
import {
  PLAN_COMPOSITION_LIMITS,
  duplicateWorkoutDay,
  removeWorkoutDay,
  sortedByOrder,
} from "../plan-composition";
import { PlanBoard, type BoardColumn } from "../plan-view/PlanBoard";
import { UNPLACED, trainingBoard, trainingStrip } from "../plan-view/PlanReadView";
import { WeekStrip, type StripItem } from "../plan-view/WeekStrip";
import {
  WEEK_ORDER,
  count,
  daySets,
  exerciseLine,
  unplacedWorkouts,
  weekdayLong,
  workoutsOn,
} from "../plan-view/planView";
import { Button } from "../ui";
import { SessionCard } from "./SessionCard";
import type { Change } from "./change";

/** The workouts behind one strip card: a weekday's, or the ones with no weekday. */
export function workoutsFor(content: PlanContent, card: string): WorkoutDay[] {
  return card === UNPLACED
    ? sortedByOrder(unplacedWorkouts(content))
    : workoutsOn(content, Number(card));
}

/** Where the builder opens: the first training day, else the workouts with no day, else Monday. */
export function firstTrainingCard(content: PlanContent): string {
  const weekday = WEEK_ORDER.find((value) => workoutsOn(content, value).length > 0);
  if (weekday !== undefined) return String(weekday);
  return unplacedWorkouts(content).length > 0 ? UNPLACED : String(WEEK_ORDER[0]);
}

export function cardOf(day: Pick<WorkoutDay, "weekday">): string {
  return day.weekday == null ? UNPLACED : String(day.weekday);
}

function strip(content: PlanContent): StripItem[] {
  return trainingStrip(content).map((item) => {
    const empty = workoutsFor(content, item.id).filter((day) => day.exercises.length === 0);
    const flag =
      item.id === UNPLACED
        ? "Won't be scheduled"
        : empty.length > 0
          ? "No exercises yet"
          : undefined;
    return flag ? { ...item, flag } : item;
  });
}

function board(content: PlanContent): BoardColumn[] {
  const loose = workoutsFor(content, UNPLACED);
  const columns = trainingBoard(content).map((column) => ({
    ...column,
    // "Rest" is already in the column's head; a workout with nothing in it is not a rest day.
    empty: column.name === "Rest" ? undefined : "No exercises yet",
  }));
  if (loose.length === 0) return columns;
  return [
    ...columns,
    {
      id: UNPLACED,
      title: "No day yet",
      name: loose.map((day) => day.name).join(" + "),
      meta: count(
        loose.reduce((sum, day) => sum + daySets(day), 0),
        "set",
      ),
      empty: "No exercises yet",
      items: loose.flatMap((day) =>
        sortedByOrder(day.exercises).map((exercise) => ({
          id: exercise.id,
          title: exercise.name,
          meta: exerciseLine(exercise),
        })),
      ),
    },
  ];
}

/** The week as cards, and the chosen day as tables to type into. */
export function TrainingDayEditor({
  content,
  card,
  onCard,
  change,
  onActive,
  onAddWorkout,
  onAddExercise,
  canRemoveLast,
  pickWeekday,
  library,
}: {
  content: PlanContent;
  /** The strip card that is open: a weekday, or "unplaced". */
  card: string;
  onCard: (card: string) => void;
  change: Change;
  onActive: (dayId: string) => void;
  onAddWorkout: (weekday: number) => void;
  onAddExercise: (dayId: string) => void;
  /** The plan still holds something without its last workout. */
  canRemoveLast: boolean;
  /** A schedule message asked for this workout's weekday. */
  pickWeekday: { dayId: string; ask: number } | null;
  library: ReactNode;
}) {
  const panelId = useId();
  const sessions = workoutsFor(content, card);
  const total = content.workoutDays.length;
  const atLimit = total >= PLAN_COMPOSITION_LIMITS.workoutDays;
  // A copy lands on the next free weekday, so the week can always show it.
  const canCopy =
    !atLimit && WEEK_ORDER.some((weekday) => workoutsOn(content, weekday).length === 0);
  const dayName = card === UNPLACED ? "Workouts with no day" : weekdayLong(Number(card));

  function copy(day: WorkoutDay) {
    change((current) => {
      const next = duplicateWorkoutDay(current, day.id);
      const added = next.workoutDays.find(
        (candidate) => !current.workoutDays.some((existing) => existing.id === candidate.id),
      );
      if (added) {
        onCard(cardOf(added));
        onActive(added.id);
      }
      return next;
    });
  }

  return (
    <>
      <WeekStrip
        items={strip(content)}
        value={card}
        onChange={onCard}
        label="Day of the week"
        controls={panelId}
      />
      <div className="pb-cols">
        <div
          id={panelId}
          className="pb-main"
          role="tabpanel"
          aria-label={dayName}
          data-testid="day-editor"
        >
          {sessions.map((day) => (
            <SessionCard
              key={day.id}
              day={day}
              days={content.workoutDays}
              change={change}
              onActive={() => onActive(day.id)}
              onAddExercise={() => onAddExercise(day.id)}
              onCopy={canCopy ? () => copy(day) : null}
              onRemove={
                total > 1 || canRemoveLast
                  ? () =>
                      change(
                        (current) => removeWorkoutDay(current, day.id),
                        `${day.name.trim() || "Workout"} removed`,
                      )
                  : null
              }
              onMoved={(weekday) => {
                onCard(String(weekday));
                onActive(day.id);
              }}
              pickWeekday={pickWeekday?.dayId === day.id ? pickWeekday.ask : undefined}
            />
          ))}
          {sessions.length === 0 ? (
            <div className="pb-empty" data-testid="rest-day">
              <h3>{dayName} is a rest day</h3>
              <Button
                variant="quiet"
                disabled={atLimit}
                onClick={() => onAddWorkout(Number(card))}
              >
                <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
                Add a workout
              </Button>
              {atLimit ? (
                <p>A plan holds up to {PLAN_COMPOSITION_LIMITS.workoutDays} workouts.</p>
              ) : null}
            </div>
          ) : null}
        </div>
        {library}
      </div>
    </>
  );
}

/** Every day side by side. A day or an exercise opens in the day editor. */
export function TrainingWeek({
  content,
  card,
  onOpen,
  onAdd,
}: {
  content: PlanContent;
  card: string;
  onOpen: (card: string, exerciseId?: string) => void;
  onAdd: (card: string) => void;
}) {
  return (
    <PlanBoard
      columns={board(content)}
      label="Full week"
      selected={card}
      onOpenColumn={(id) => onOpen(id)}
      onOpenItem={(columnId, itemId) => onOpen(columnId, itemId)}
      foot={(column) => (
        <Button
          variant="ghost"
          className="pb-link"
          aria-label={
            workoutsFor(content, column.id).length > 0
              ? `Add exercise, ${column.title}`
              : `Add a workout, ${column.title}`
          }
          onClick={() => onAdd(column.id)}
        >
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add
        </Button>
      )}
    />
  );
}
