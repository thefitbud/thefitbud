import { useEffect, useState } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import type { MealAssignment, WorkoutAssignment, WorkoutExecution } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { apiClient } from "../../lib/api";
import { LoadingBlock } from "../StatePanels";
import { ErrorState, SidePanel } from "../ui";
import { MealPanel } from "./MealPanel";
import { WorkoutPanel } from "./WorkoutPanel";

type PanelTarget =
  | { type: "meal"; id: string }
  | { type: "workout"; id: string }
  | null;

/** The session or meal behind a line, beside the page: planned next to logged. */
export function ActivityDrawer({
  target,
  setId = null,
  clientTimezone,
  onClose,
}: {
  target: PanelTarget;
  /** The changed set the panel was opened for; it is marked, and feedback is about it. */
  setId?: string | null;
  clientTimezone: string;
  onClose: () => void;
}) {
  const [meal, setMeal] = useState<MealAssignment | null>(null);
  const [workout, setWorkout] = useState<WorkoutAssignment | null>(null);
  const [execution, setExecution] = useState<WorkoutExecution | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const type = target?.type ?? null;
  const id = target?.id ?? null;
  useEffect(() => {
    if (!type || !id) {
      setMeal(null);
      setWorkout(null);
      setExecution(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMeal(null);
    setWorkout(null);
    setExecution(null);
    void (async () => {
      try {
        if (type === "meal") {
          const result = await apiClient.getMealAssignment(id);
          if (!cancelled) setMeal(result);
        } else {
          const assignment = await apiClient.getWorkoutAssignment(id);
          if (!cancelled) setWorkout(assignment);
          if (assignment.execution?.id) {
            const full = await apiClient.getWorkoutExecution(
              assignment.execution.id,
            );
            if (!cancelled) setExecution(full);
          } else if (!cancelled) {
            setExecution(null);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            userFacingMessage(err, { fallback: "Could not load details." }),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [type, id, attempt]);

  if (!target) return null;

  const shown = type === "meal" ? meal : workout;
  return (
    <SidePanel
      open
      scrim
      onClose={onClose}
      testId="activity-drawer"
      title={
        (type === "meal" ? meal?.mealName : workout?.workoutDayName) ??
        (type === "meal" ? "Meal" : "Workout")
      }
      sub={shown ? formatCivilDate(shown.localDate) : undefined}
    >
      {loading ? <LoadingBlock label="Loading details…" /> : null}
      {error ? (
        <ErrorState onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorState>
      ) : null}
      {!loading && !error && type === "meal" && meal ? (
        <MealPanel assignment={meal} clientTimezone={clientTimezone} />
      ) : null}
      {!loading && !error && type === "workout" && workout ? (
        <WorkoutPanel
          assignment={workout}
          execution={execution}
          clientTimezone={clientTimezone}
          setId={setId}
        />
      ) : null}
    </SidePanel>
  );
}
