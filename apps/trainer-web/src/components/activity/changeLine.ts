import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatCivilDate, formatKcal, mealRemovedActivityLine } from "@fitbud/core";
import {
  CalendarX2,
  Dumbbell,
  MessageSquare,
  Pencil,
  SkipForward,
  Trash2,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { TileTone } from "../card/Card";

/** "10 × 12 kg", "10 reps" or "12 kg"; "No target" when the side has neither. */
export function formatSetValue(value: { reps: number | null; load: string | null }): string {
  if (value.reps != null && value.load) return `${value.reps} × ${value.load}`;
  if (value.reps != null) return `${value.reps} reps`;
  return value.load ?? "No target";
}

export type ChangeLine = {
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  /** The day the plan had it on; null when the change names none. */
  date: string | null;
  detail: string | null;
  /** The client's own words. */
  quote?: string;
  planned?: string;
  got: string;
  /** Opens the session or meal beside the page; null when nothing is left to open. */
  to: string | null;
};

/**
 * One thing the client did differently, read the same way on the Overview and in
 * Activity: what it is on the left, planned → done on the right. Null for a type
 * with nothing to show.
 */
export function changeLine(
  event: ActivityFeedEvent,
  relationshipId: string,
  clientName: string | null = null,
): ChangeLine | null {
  const base = `/clients/${relationshipId}/activity`;
  const { setChange: set, workout, meal } = event;
  if (event.type === "workout_set_changed" && set) {
    return {
      icon: Dumbbell,
      tone: "workout",
      title: set.exerciseName,
      date: set.localDate,
      detail: `Set ${set.setOrder}`,
      planned: `Planned ${formatSetValue(set.planned)}`,
      got: `Logged ${formatSetValue(set.logged)}`,
      to: `${base}?item=workout:${set.assignmentId}&set=${set.setExecutionId}`,
    };
  }
  if (workout && (event.type === "workout_missed" || event.type === "workout_skipped")) {
    const missed = event.type === "workout_missed";
    return {
      icon: missed ? CalendarX2 : SkipForward,
      tone: "workout",
      title: workout.workoutName,
      date: workout.localDate,
      detail: missed ? "Nothing logged" : null,
      got: missed ? "Missed" : "Skipped",
      to: `${base}?item=workout:${workout.assignmentId}`,
    };
  }
  if (workout && event.type === "workout_note") {
    return {
      icon: MessageSquare,
      tone: "workout",
      title: `Note on ${workout.workoutName}`,
      date: workout.localDate,
      detail: null,
      ...(workout.note ? { quote: workout.note } : {}),
      got: "",
      to: `${base}?item=workout:${workout.assignmentId}`,
    };
  }
  if (meal && event.type === "meal_changed") {
    const skipped = meal.outcome === "skipped";
    return {
      icon: skipped ? SkipForward : Utensils,
      tone: "meal",
      title: meal.mealName,
      date: meal.localDate,
      detail: null,
      got: skipped ? "Skipped" : "Changed",
      ...(!skipped && event.kcal != null ? { planned: `${formatKcal(event.kcal)} logged` } : {}),
      to: `${base}?item=meal:${meal.assignmentId}`,
    };
  }
  if (event.type === "client_edited") {
    return {
      icon: Pencil,
      tone: "meal",
      title: event.summary,
      date: event.mealDate ?? null,
      detail: null,
      ...(event.previousKcal != null ? { planned: `Was ${formatKcal(event.previousKcal)}` } : {}),
      got: "Edited",
      to:
        event.mealDate && event.entryId
          ? `${base}?type=meal&date=${event.mealDate}&entry=${event.entryId}`
          : null,
    };
  }
  if (event.type === "client_removed") {
    return {
      icon: Trash2,
      tone: "neutral",
      title: mealRemovedActivityLine({
        clientName,
        summary: event.summary,
        mealDate: event.mealDate ?? null,
        previousKcal: event.previousKcal ?? null,
        previousAteOut: event.previousAteOut,
      }),
      date: null,
      detail: null,
      got: "Removed",
      to: null,
    };
  }
  return null;
}

/** "Fri 25 Dec · Set 2", with the client's words after it. */
export function changeSub(line: ChangeLine): string {
  return [line.date ? formatCivilDate(line.date) : null, line.detail, line.quote ? `“${line.quote}”` : null]
    .filter(Boolean)
    .join(" · ");
}
