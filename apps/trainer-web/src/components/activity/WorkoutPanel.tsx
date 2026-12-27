import type { SetExecution, WorkoutAssignment, WorkoutExecution } from "@fitbud/contracts";
import { Link, useOutletContext, useParams } from "react-router-dom";
import {
  formatCivilDate,
  formatInstant,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import { isWithinWindow } from "../../pages/log-workout/logWorkoutModel";
import type { WorkspaceOutletContext } from "../../pages/workspaceContext";
import { formatSetValue } from "./changeLine";
import { windowLine, workoutChipLabel } from "./activityUtils";
import { FeedbackForm, type FeedbackAbout } from "./feedback";

/** "Logged by coach" / "Edited by coach · Mon 2 Nov"; null for the client's own entry. */
export function coachTag(
  execution: WorkoutExecution,
  clientTimezone: string,
): string | null {
  if (execution.loggedByRole === "coach") return "Logged by coach";
  if (execution.lastEditedByRole === "coach") {
    const day = formatLocalDate(new Date(execution.updatedAt), clientTimezone);
    return `Edited by coach · ${formatCivilDate(day)}`;
  }
  return null;
}

const isDone = (set: SetExecution) => set.status === "completed" || set.status === "modified";

export function WorkoutPanel({
  assignment,
  execution,
  clientTimezone,
  setId = null,
}: {
  assignment: WorkoutAssignment;
  execution: WorkoutExecution | null;
  clientTimezone: string;
  /** The changed set the panel was opened for. */
  setId?: string | null;
}) {
  const prescribed = assignment.workoutDay.exercises ?? [];
  const { relationshipId = assignment.coachingRelationshipId } = useParams();
  const outlet = useOutletContext<WorkspaceOutletContext | undefined>();
  const ended = outlet?.ended ?? false;
  const today = formatLocalDate(new Date(), clientTimezone);
  const tag = execution ? coachTag(execution, clientTimezone) : null;
  const finished =
    execution?.status === "completed" || execution?.status === "modified";
  const entryDay = execution
    ? formatLocalDate(
        new Date(execution.completedAt ?? execution.startedAt),
        clientTimezone,
      )
    : null;
  const canEdit =
    !ended &&
    finished &&
    entryDay !== null &&
    isWithinWindow(entryDay, today) &&
    isWithinWindow(assignment.localDate, today);
  const canLog =
    !ended &&
    !execution &&
    assignment.scheduleStatus === "scheduled" &&
    isWithinWindow(assignment.localDate, today);

  const status = execution?.status ?? assignment.status;
  const tone =
    status === "completed"
      ? "positive"
      : status === "modified"
        ? "info"
        : status === "missed"
          ? "attention"
          : "neutral";
  const when = execution
    ? execution.completedAt
      ? `Logged ${formatInstant(execution.completedAt, clientTimezone)}`
      : `Started ${formatInstant(execution.startedAt, clientTimezone)}`
    : windowLine(assignment.windowEndsAt, clientTimezone);
  const firstName =
    outlet?.workspace?.header.traineeDisplayName.trim().split(/\s+/)[0] || "The client";

  // Opened for one set: feedback is about that set, else about the session.
  const openedFor = execution?.exercises
    .flatMap((exercise) => exercise.sets.map((set) => ({ exercise, set })))
    .find(({ set }) => set.id === setId);
  const about: FeedbackAbout = openedFor
    ? {
        subjectType: "workout_set",
        subjectId: openedFor.set.id,
        label: `${openedFor.exercise.name}, set ${openedFor.set.order}`,
      }
    : { subjectType: "workout_session", subjectId: assignment.id, label: assignment.workoutDayName };

  return (
    <div className="activity-panel" data-testid="workout-panel">
      <div className="act-panel-top">
        <span className={`activity-status activity-status-${tone}`}>
          {workoutChipLabel(status) ??
            labelFor("workout_assignment_status", status === "started" ? "in_progress" : status)}
        </span>
        <span className="muted">{when}</span>
        {execution?.sessionRpe != null ? (
          <span className="muted">RPE {execution.sessionRpe} of 10</span>
        ) : null}
      </div>

      {tag ? (
        <p className="activity-panel-tag" data-testid="workout-coach-tag">
          <strong>{tag}</strong>
        </p>
      ) : null}

      {execution?.sessionNote?.trim() ? (
        <div className="act-words">
          <h3>{firstName}&apos;s note</h3>
          <blockquote>{execution.sessionNote.trim()}</blockquote>
        </div>
      ) : null}

      {execution && execution.exercises.length > 0 ? (
        <ul className="act-exercises">
          {execution.exercises.map((exercise) => {
            // A set logged differently is still a set done.
            const done = exercise.sets.filter(isDone).length;
            return (
              <li key={exercise.id}>
                <p>
                  <b>{exercise.name}</b>
                  <span>
                    {done} of {exercise.sets.length} {exercise.sets.length === 1 ? "set" : "sets"}
                  </span>
                </p>
                <ul className="act-sets" aria-label={`${exercise.name} sets`}>
                  {exercise.sets.map((set) => {
                    const planned = formatSetValue({
                      reps: set.prescribedReps,
                      load: set.prescribedLoadLabel,
                    });
                    const changed = set.status === "modified";
                    return (
                      <li
                        key={set.id}
                        className={`${isDone(set) ? "" : "is-open"}${changed ? " is-changed" : ""}${
                          set.id === setId ? " is-here" : ""
                        }`}
                      >
                        <span>Set {set.order}</span>
                        <b>
                          {isDone(set)
                            ? formatSetValue({
                                reps: set.actualReps ?? set.prescribedReps,
                                load: set.actualLoadLabel ?? set.prescribedLoadLabel,
                              })
                            : "Not done"}
                        </b>
                        {changed || !isDone(set) ? <span>Plan {planned}</span> : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      ) : !execution && prescribed.length > 0 ? (
        <div className="act-planned">
          <p className="muted">
            {assignment.status === "missed" ? "Nothing was logged." : "Nothing logged yet."} The plan
            was:
          </p>
          <ul>
            {prescribed.map((exercise) => (
              <li key={exercise.id}>
                <b>{exercise.name}</b>
                <span>
                  {exercise.setTargets.length} {exercise.setTargets.length === 1 ? "set" : "sets"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="muted">
          {assignment.status === "completed" ? "No sets were logged." : "Nothing logged yet."}
        </p>
      )}

      {!ended && (execution || assignment.status === "missed") ? (
        <FeedbackForm key={about.subjectId} relationshipId={relationshipId} about={about} />
      ) : null}

      {!ended ? (
        <div className="activity-panel-actions">
          <Link
            className="ui-btn ui-btn-secondary"
            to={`/clients/${relationshipId}/plan?adjust=${encodeURIComponent(assignment.workoutDayId)}`}
          >
            Adjust plan
          </Link>
          {canEdit && execution ? (
            <Link
              className="ui-btn ui-btn-secondary"
              to={`/clients/${relationshipId}/workouts/${execution.id}/edit`}
            >
              Edit workout
            </Link>
          ) : null}
          {canLog ? (
            <Link
              className="ui-btn ui-btn-secondary"
              to={`/clients/${relationshipId}/log-workout/${assignment.id}`}
            >
              Log workout
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
