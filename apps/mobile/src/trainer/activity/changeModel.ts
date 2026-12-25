/**
 * What the client did differently from the plan, as a row and a sheet:
 * a set logged with other reps or kg, a skipped or missed workout, a note on
 * a workout, a meal logged differently or skipped.
 */
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatCivilDate, formatKcal } from "@fitbud/core";
import type { GlyphName } from "../../components/Glyph";

export type ChangeEvent = Pick<
  ActivityFeedEvent,
  "id" | "type" | "summary" | "kcal" | "entryId" | "setChange" | "workout" | "meal"
>;

export type ChangeShape = {
  icon: GlyphName;
  title: string;
  /** "10 × 8 kg → 9 × 8 kg", or what was planned. */
  line: string;
  /** The day the plan had it on. */
  localDate: string;
  compare: { planned: string; logged: string } | null;
  /** The client's own words. */
  quote: string | null;
  /** What feedback on it is attached to. */
  about: { subjectType: string; subjectId: string; label: string };
  /** The finished session it belongs to; a missed workout has none. */
  executionId: string | null;
  workoutDayId: string | null;
};

/** "10 × 12 kg", "10 reps" or "12 kg". */
export function setValueText(value: { reps: number | null; load: string | null }): string {
  if (value.reps != null && value.load) return `${value.reps} × ${value.load}`;
  if (value.reps != null) return `${value.reps} reps`;
  return value.load ?? "No target";
}

/** Null for anything that is not a change from the plan. */
export function changeShape(event: ChangeEvent): ChangeShape | null {
  const { setChange, workout, meal } = event;
  if (event.type === "workout_set_changed" && setChange) {
    const planned = setValueText(setChange.planned);
    const logged = setValueText(setChange.logged);
    return {
      icon: "lift",
      title: `${setChange.exerciseName} · Set ${setChange.setOrder}`,
      line: `${planned} → ${logged}`,
      localDate: setChange.localDate,
      compare: { planned, logged },
      quote: null,
      about: {
        subjectType: "workout_set",
        subjectId: setChange.setExecutionId,
        label: `${setChange.exerciseName}, set ${setChange.setOrder}`,
      },
      executionId: setChange.workoutExecutionId,
      workoutDayId: setChange.workoutDayId,
    };
  }
  if (workout && ["workout_missed", "workout_skipped", "workout_note"].includes(event.type)) {
    const missed = event.type === "workout_missed";
    const note = event.type === "workout_note";
    const planned = `planned ${formatCivilDate(workout.localDate)}`;
    return {
      icon: note ? "note" : missed ? "alert" : "skip",
      title: note
        ? `Note on ${workout.workoutName}`
        : missed
          ? "Missed workout"
          : "Skipped workout",
      line: note && workout.note ? `“${workout.note}”` : `${workout.workoutName} · ${planned}`,
      localDate: workout.localDate,
      compare: note
        ? null
        : { planned: workout.workoutName, logged: missed ? "Nothing logged" : "Skipped" },
      quote: note ? (workout.note ?? null) : null,
      about: {
        subjectType: "workout_session",
        subjectId: workout.assignmentId,
        label: workout.workoutName,
      },
      executionId: missed ? null : (event.entryId ?? null),
      workoutDayId: workout.workoutDayId,
    };
  }
  if (event.type === "meal_changed" && meal) {
    const skipped = meal.outcome === "skipped";
    return {
      icon: "meal",
      title: `${meal.mealName} ${skipped ? "skipped" : "changed"}`,
      line: skipped
        ? "Nothing eaten from the plan"
        : event.kcal != null
          ? `${formatKcal(event.kcal)} logged, different from the plan`
          : "Logged differently from the plan",
      localDate: meal.localDate,
      compare: null,
      quote: null,
      about: { subjectType: "meal", subjectId: meal.assignmentId, label: meal.mealName },
      executionId: null,
      workoutDayId: null,
    };
  }
  return null;
}
