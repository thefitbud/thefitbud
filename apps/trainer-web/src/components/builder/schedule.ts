import type { PlanContent, WorkoutDay } from "@fitbud/contracts";
import { planScheduleGaps } from "@fitbud/core";

export type ScheduleProblem = {
  tab: "workout" | "nutrition";
  message: string;
  /** Publishing is refused (D-WEB-10); otherwise it is a warning. */
  blocking: boolean;
  dayId?: string;
  mealId?: string;
};

function listNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The warning when some, but not all, workouts have no weekday. */
export function unscheduledWorkoutsNote(days: readonly WorkoutDay[]): string | null {
  const missing = days.filter((day) => day.weekday == null);
  if (missing.length === 0 || missing.length === days.length) return null;
  const names = listNames(missing.map((day) => day.name.trim() || "Untitled workout"));
  return `${names} ${missing.length === 1 ? "has" : "have"} no weekday, so ${
    missing.length === 1 ? "it won't" : "they won't"
  } be scheduled.`;
}

/** What would not reach the client: blocks first, then warnings. */
export function scheduleProblems(content: PlanContent): ScheduleProblem[] {
  const problems: ScheduleProblem[] = [];
  const gaps = planScheduleGaps(content);
  const ordered = [...content.workoutDays].sort((a, b) => a.order - b.order);
  const firstDay = ordered.find((day) => day.weekday == null);
  if (gaps.workouts) {
    problems.push({
      tab: "workout",
      message: "Pick a weekday for at least one workout.",
      blocking: true,
      dayId: firstDay?.id,
    });
  }
  if (gaps.meals) {
    problems.push({
      tab: "nutrition",
      message: "Pick days for at least one meal.",
      blocking: true,
      mealId: content.mealPrescriptions[0]?.id,
    });
  }
  const note = unscheduledWorkoutsNote(ordered);
  if (note) {
    problems.push({ tab: "workout", message: note, blocking: false, dayId: firstDay?.id });
  }
  return problems;
}
