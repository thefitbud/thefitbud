/**
 * TM-11 session detail helpers: metrics, finished-early, plan lines, set rows.
 */
import type {
  ExerciseExecution,
  SetExecution,
  WorkoutAssignment,
  WorkoutExecution,
} from "@fitbud/contracts";
import { formatClockTime, formatCivilDate, formatNumber } from "@fitbud/core";
import { durationMinutesFromExecution } from "../../trainee/workoutDuration";
import {
  sessionSetCounts,
  sessionVolumeKg,
} from "../../trainee/workoutSession";

export type SessionMetric = {
  id: "duration" | "volume" | "sets" | "effort";
  value: string;
  label: string;
};

export type SessionStatusKind = "finished" | "finished_early" | "modified";

export type SessionSetKind =
  | "as_planned"
  | "changed"
  | "added"
  | "skipped"
  | "not_logged";

export type SessionSetRow = {
  order: number;
  /** "10 × 8 kg" from the plan snapshot; null for an added set. */
  planned: string | null;
  /** What was done, or "Skipped" / "Not logged". */
  logged: string;
  kind: SessionSetKind;
};

export type SessionExerciseCard = {
  id: string;
  name: string;
  plan: string | null;
  askedYou?: boolean;
  skippedAll?: boolean;
  skippedAllLabel?: string;
  sets: SessionSetRow[];
  done: number;
  total: number;
};

export function finishedEarly(execution: WorkoutExecution): boolean {
  const counts = sessionSetCounts(execution);
  if (counts.total === 0) return false;
  return counts.skipped > 0 || counts.done < counts.total;
}

export function sessionStatus(execution: WorkoutExecution): SessionStatusKind {
  if (finishedEarly(execution)) return "finished_early";
  if (execution.status === "modified") return "modified";
  return "finished";
}

export function sessionStatusLabel(kind: SessionStatusKind): string {
  if (kind === "finished_early") return "Finished early";
  if (kind === "modified") return "Modified";
  return "Finished";
}

export function sessionMetrics(execution: WorkoutExecution): SessionMetric[] {
  const minutes = durationMinutesFromExecution(execution);
  const volume = sessionVolumeKg(execution);
  const counts = sessionSetCounts(execution);
  const rpe = execution.sessionRpe;
  return [
    {
      id: "duration",
      value: minutes != null ? `${minutes} min` : "—",
      label: "Duration",
    },
    {
      id: "volume",
      value: volume != null ? `${formatNumber(volume)} kg` : "—",
      label: "Volume",
    },
    {
      id: "sets",
      value: counts.total > 0 ? `${counts.done} / ${counts.total}` : "—",
      label: "Sets",
    },
    {
      id: "effort",
      value: rpe != null ? `${rpe} / 10` : "—",
      label: "Effort",
    },
  ];
}

/**
 * The trainee's note on this workout, trimmed; null when there is none
 * (nothing is shown for an empty note, Z14-32).
 */
export function sessionNoteText(execution: WorkoutExecution): string | null {
  const text = (execution.sessionNote ?? "").trim();
  return text === "" ? null : text;
}

/** "Lower body B · today 6:31–7:23 pm" / "Lower body A · Sat 7 Nov · 31 min". */
export function sessionSubtitle(input: {
  dayName: string;
  localDate: string;
  today: string;
  zone: string;
  execution: WorkoutExecution;
}): string {
  const minutes = durationMinutesFromExecution(input.execution);
  const start = formatClockTime(input.execution.startedAt, input.zone);
  const end = input.execution.completedAt
    ? formatClockTime(input.execution.completedAt, input.zone)
    : null;
  if (input.localDate === input.today && start && end) {
    return `${input.dayName} · today ${start}–${end}`;
  }
  const day = formatCivilDate(input.localDate);
  if (minutes != null) return `${input.dayName} · ${day} · ${minutes} min`;
  return `${input.dayName} · ${day}`;
}

/** "10 × 8 kg": reps first, then the load as it was written. */
function setText(reps: number | null, load: string | null): string {
  const weight = load?.trim() ?? "";
  // A bare number is kilograms.
  const shown = /^\d+(\.\d+)?$/.test(weight) ? `${weight} kg` : weight;
  if (reps != null && shown) return `${reps} × ${shown}`;
  if (reps != null) return `${reps} reps`;
  return shown || "—";
}

function sameLoad(a: string, b: string): boolean {
  return a.replace(/\s*kg$/i, "").trim() === b.replace(/\s*kg$/i, "").trim();
}

function setRow(set: SetExecution, plannedCount: number): SessionSetRow {
  const planned = setText(set.prescribedReps, set.prescribedLoadLabel);
  if (set.status === "skipped") {
    return { order: set.order, planned, logged: "Skipped", kind: "skipped" };
  }
  if (set.status === "pending") {
    return { order: set.order, planned, logged: "Not logged", kind: "not_logged" };
  }
  const reps = set.actualReps ?? set.prescribedReps;
  const load = set.actualLoadLabel ?? set.prescribedLoadLabel;
  const logged = setText(reps, load);
  if (plannedCount > 0 && set.order > plannedCount) {
    return { order: set.order, planned: null, logged, kind: "added" };
  }
  const changed =
    (set.prescribedReps != null && reps !== set.prescribedReps) ||
    (set.prescribedLoadLabel != null &&
      load != null &&
      !sameLoad(load, set.prescribedLoadLabel));
  return {
    order: set.order,
    planned,
    logged,
    kind: changed ? "changed" : "as_planned",
  };
}

function planForExercise(
  assignment: WorkoutAssignment | null,
  exercise: ExerciseExecution,
): string | null {
  const planned = assignment?.workoutDay?.exercises?.find(
    (ex) => ex.id === exercise.exerciseId,
  );
  const targets = [...(planned?.setTargets ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  if (targets.length === 0) {
    const fromExec = [...exercise.sets].sort((a, b) => a.order - b.order);
    if (fromExec.length === 0) return null;
    const reps = fromExec
      .map((s) => s.prescribedReps)
      .filter((r): r is number => r != null);
    const load = fromExec[0]?.prescribedLoadLabel?.replace(/\s*kg$/i, "").trim();
    const count = fromExec.length;
    if (reps.length === 0) return `Plan ${count} sets`;
    const min = Math.min(...reps);
    const max = Math.max(...reps);
    const repPart = min === max ? `${min}` : `${min}–${max}`;
    return load
      ? `Plan ${count} × ${repPart} · ${load} kg`
      : `Plan ${count} × ${repPart}`;
  }
  const reps = targets
    .map((t) => t.reps)
    .filter((r): r is number => r != null);
  const load = targets[0]?.loadLabel?.replace(/\s*kg$/i, "").trim();
  const count = targets.length;
  if (reps.length === 0) return `Plan ${count} sets`;
  const min = Math.min(...reps);
  const max = Math.max(...reps);
  const repPart = min === max ? `${min}` : `${min}–${max}`;
  return load
    ? `Plan ${count} × ${repPart} · ${load} kg`
    : `Plan ${count} × ${repPart}`;
}

export function sessionExerciseCards(
  execution: WorkoutExecution,
  assignment: WorkoutAssignment | null,
  askExerciseIds: ReadonlySet<string> = new Set(),
): SessionExerciseCard[] {
  const plannedById = new Map(
    (assignment?.workoutDay?.exercises ?? []).map((ex) => [ex.id, ex] as const),
  );
  return [...execution.exercises]
    .sort((a, b) => a.order - b.order)
    .map((exercise) => {
      const planned = plannedById.get(exercise.exerciseId);
      const plannedCount = planned?.setTargets?.length ?? exercise.sets.length;
      const sets = [...exercise.sets].sort((a, b) => a.order - b.order);
      const allSkipped =
        sets.length > 0 && sets.every((s) => s.status === "skipped");
      const rows = allSkipped
        ? []
        : sets.map((set) => setRow(set, plannedCount));
      return {
        id: exercise.id,
        name: exercise.name,
        plan: planForExercise(assignment, exercise),
        askedYou:
          askExerciseIds.has(exercise.id) ||
          askExerciseIds.has(exercise.exerciseId) ||
          undefined,
        skippedAll: allSkipped || undefined,
        skippedAllLabel: allSkipped
          ? `Skipped all ${sets.length} ${sets.length === 1 ? "set" : "sets"}`
          : undefined,
        sets: rows,
        done: sets.filter(
          (set) => set.status === "completed" || set.status === "modified",
        ).length,
        total: sets.length,
      };
    });
}

export function earlyFinishBanner(
  execution: WorkoutExecution,
  firstName: string,
): string | null {
  if (!finishedEarly(execution)) return null;
  const counts = sessionSetCounts(execution);
  const missing = Math.max(0, counts.total - counts.done);
  const skippedNames = [...execution.exercises]
    .filter(
      (ex) =>
        ex.status === "skipped" ||
        ex.sets.every((s) => s.status === "skipped"),
    )
    .map((ex) => ex.name);
  if (skippedNames.length >= 2) {
    const last = skippedNames[skippedNames.length - 1]!;
    const head = skippedNames.slice(0, -1).join(", ");
    return `${missing} sets weren’t logged. ${firstName} finished early and skipped ${head} and ${last}.`;
  }
  if (skippedNames.length === 1) {
    return `${missing} sets weren’t logged. ${firstName} finished early and skipped ${skippedNames[0]}.`;
  }
  return `${missing} sets weren’t logged. ${firstName} finished early.`;
}
