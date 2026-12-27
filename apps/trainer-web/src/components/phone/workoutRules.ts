import type { WorkoutDay } from "@fitbud/contracts";

/**
 * The client app's own workout rules (apps/mobile/src/trainee: workoutSession, workoutDisplay,
 * workout/shared/setEntry), kept to what the phone preview shows. Change both together.
 */

export type PhoneSet = {
  id: string;
  reps: number | null;
  load: string | null;
  restSeconds: number | null;
  status: "pending" | "done" | "skipped";
  actualReps: number | null;
  actualLoad: string | null;
};

export type PhoneExercise = {
  id: string;
  name: string;
  note: string | null;
  sets: PhoneSet[];
};

export type PhoneSession = { startedAt: number; exercises: PhoneExercise[] };

export type SetDraft = { load: string; reps: string; bodyweight: boolean };
export type SetField = "load" | "reps";

const byOrder = <T extends { order: number }>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => a.order - b.order);

export function exercisesOf(day: Pick<WorkoutDay, "exercises">): PhoneExercise[] {
  return byOrder(day.exercises).map((exercise) => ({
    id: exercise.id,
    name: exercise.name,
    note: exercise.instructions?.trim() || null,
    sets: byOrder(exercise.setTargets).map((set) => ({
      id: set.id,
      reps: set.reps,
      load: set.loadLabel,
      restSeconds: set.restSeconds ?? null,
      status: "pending",
      actualReps: null,
      actualLoad: null,
    })),
  }));
}

/* ---------------------------------------------------------------- loads */

export function isBodyweight(label: string | null | undefined): boolean {
  const raw = label?.trim() ?? "";
  return raw === "" || /^(body\s*weight|bw)$/i.test(raw);
}

/** "22.5 kg" → "22.5". Anything that is not one plain weight ("RPE 7") → "". */
export function plainKg(label: string | null | undefined): string {
  const match = (label ?? "").match(/^\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:kg|kgs)?\s*$/i);
  return match ? match[1]!.replace(",", ".") : "";
}

/** "BW", a plain kg number, or the raw label ("RPE 7"). */
export function loadText(label: string | null | undefined): string {
  if (isBodyweight(label)) return "BW";
  return plainKg(label) || label!.trim();
}

const kgOf = (label: string | null): number | null => {
  const match = label?.trim().match(/^(\d+(?:\.\d+)?)\s*kg$/i);
  return match ? Number(match[1]) : null;
};

const loadOf = (set: PhoneSet) => set.actualLoad ?? set.load;
const repsOf = (set: PhoneSet) => set.actualReps ?? set.reps;

/* ---------------------------------------------------------------- lines */

function repsRange(exercise: PhoneExercise): string {
  const sets = exercise.sets.length;
  const reps = exercise.sets.flatMap((set) => (set.reps == null ? [] : [set.reps]));
  if (reps.length === 0) return sets === 1 ? "1 set" : `${sets} sets`;
  const low = Math.min(...reps);
  const high = Math.max(...reps);
  return `${sets} × ${low === high ? low : `${low}–${high}`}`;
}

/** The row on the Workout tab: "3 × 8–10 · 40 kg". */
export function prescriptionLine(exercise: PhoneExercise): string {
  const load = exercise.sets[0]?.load?.trim();
  return load ? `${repsRange(exercise)} · ${load}` : repsRange(exercise);
}

/** The row on the workout's own page: "3 × 8 · 40 kg · Rest 90 s". */
export function overviewLine(exercise: PhoneExercise): string {
  const first = exercise.sets[0];
  const sets = exercise.sets.length;
  const eachLeg = /each leg|per leg/i.test(exercise.name) ? " each leg" : "";
  return [
    first?.reps == null ? `${sets} ${sets === 1 ? "set" : "sets"}` : `${sets} × ${first.reps}${eachLeg}`,
    first ? first.load?.trim() || "Bodyweight" : null,
    first?.restSeconds ? `Rest ${first.restSeconds} s` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The chip over the set table: the load only when every set shares it. */
export function planChip(exercise: PhoneExercise): string {
  if (exercise.sets.length === 0) return "";
  const loads = new Set(
    exercise.sets.map((set) => {
      const kg = kgOf(set.load);
      return kg == null ? (set.load?.trim() ?? "") : `${kg} kg`;
    }),
  );
  const load = loads.size === 1 ? [...loads][0]! : "";
  const sets = exercise.sets.length;
  const reps = exercise.sets.every((set) => set.reps != null)
    ? repsRange(exercise)
    : `${sets} ${sets === 1 ? "set" : "sets"}`;
  return isBodyweight(load) ? reps : `${reps} · ${load}`;
}

function pair(load: string | null, reps: number | null): string {
  const text = loadText(load?.match(/([\d.]+)/)?.[1] ?? load);
  if (reps == null) return text === "BW" ? "BW" : `${text} kg`;
  return text === "BW" ? `${reps} reps` : `${text} × ${reps}`;
}

/** The Previous column. This client has no earlier session, so nothing is made up. */
export function previousText(exercise: PhoneExercise, index: number): string {
  const prior = exercise.sets[index - 1];
  if (!prior) return "— first";
  return prior.status === "pending"
    ? pair(prior.load, prior.reps)
    : pair(loadOf(prior), repsOf(prior));
}

/** "4 sets · best 16 kg × 12", "2 of 3 sets", "Skipped". */
export function doneLine(exercise: PhoneExercise): string {
  const logged = exercise.sets.filter((set) => set.status === "done");
  const total = exercise.sets.length;
  if (logged.length === 0) return "Skipped";
  const count =
    logged.length === total ? `${total} ${total === 1 ? "set" : "sets"}` : `${logged.length} of ${total} sets`;
  const best = logged.reduce<PhoneSet | null>(
    (top, set) => ((kgOf(loadOf(set)) ?? -1) > (top ? kgOf(loadOf(top))! : -1) ? set : top),
    null,
  );
  if (!best) return count;
  const reps = repsOf(best);
  return `${count} · best ${kgOf(loadOf(best))} kg${reps == null ? "" : ` × ${reps}`}`;
}

/** "1:30" for 90 s; also the running rest and the workout clock. */
export function clock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** 45 s a set plus the planned rests; null when a rest is missing, never a guess. */
export function estimateMinutes(exercises: readonly PhoneExercise[]): number | null {
  let seconds = 0;
  let sets = 0;
  for (const exercise of exercises) {
    for (const [index, set] of exercise.sets.entries()) {
      sets += 1;
      seconds += 45;
      if (index === exercise.sets.length - 1) continue;
      if (set.restSeconds == null) return null;
      seconds += set.restSeconds;
    }
  }
  if (sets === 0) return null;
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes > 240 ? null : minutes;
}

/* -------------------------------------------------------------- session */

export function setCounts(exercises: readonly PhoneExercise[]): { done: number; total: number } {
  const sets = exercises.flatMap((exercise) => exercise.sets);
  return { done: sets.filter((set) => set.status === "done").length, total: sets.length };
}

/** kg × reps over the logged sets. Bodyweight sets add nothing. */
export function volumeKg(exercises: readonly PhoneExercise[]): number {
  const total = exercises
    .flatMap((exercise) => exercise.sets)
    .filter((set) => set.status === "done")
    .reduce((sum, set) => sum + (kgOf(loadOf(set)) ?? 0) * (repsOf(set) ?? 0), 0);
  return Math.round(total * 10) / 10;
}

export type SetPlace = { exercise: PhoneExercise; set: PhoneSet; index: number };

function pendingFrom(exercise: PhoneExercise): SetPlace | null {
  const index = exercise.sets.findIndex((set) => set.status === "pending");
  return index < 0 ? null : { exercise, set: exercise.sets[index]!, index };
}

/** The set in hand: the next one of the exercise just used, else down the list, else the first left. */
export function currentSet(
  exercises: readonly PhoneExercise[],
  pickedId: string | null,
): SetPlace | null {
  const at = exercises.findIndex((exercise) => exercise.sets.some((set) => set.id === pickedId));
  if (at >= 0) {
    const exercise = exercises[at]!;
    const picked = exercise.sets.findIndex((set) => set.id === pickedId);
    const index = exercise.sets.findIndex((set, i) => i >= picked && set.status === "pending");
    if (index >= 0) return { exercise, set: exercise.sets[index]!, index };
  }
  const order = at < 0 ? exercises : [...exercises.slice(at), ...exercises.slice(0, at)];
  return order.map(pendingFrom).find(Boolean) ?? null;
}

export function updateSet(session: PhoneSession, setId: string, patch: Partial<PhoneSet>): PhoneSession {
  return {
    ...session,
    exercises: session.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)),
    })),
  };
}

export function skipSets(session: PhoneSession, ids: ReadonlySet<string>): PhoneSession {
  return {
    ...session,
    exercises: session.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) =>
        ids.has(set.id) && set.status === "pending" ? { ...set, status: "skipped" as const } : set,
      ),
    })),
  };
}

/** What "Finish early?" lists: "Set 3", "Sets 2, 3", "3 sets". */
export function unlogged(exercises: readonly PhoneExercise[]): Array<{ id: string; name: string; detail: string }> {
  return exercises.flatMap((exercise) => {
    const left = exercise.sets.flatMap((set, i) => (set.status === "done" ? [] : [i + 1]));
    if (left.length === 0) return [];
    const total = exercise.sets.length;
    const detail =
      left.length === total
        ? `${total} ${total === 1 ? "set" : "sets"}`
        : `${left.length === 1 ? "Set" : "Sets"} ${left.join(", ")}`;
    const skipped = exercise.sets.filter((set) => set.status !== "done").every((set) => set.status === "skipped");
    return [{ id: exercise.id, name: exercise.name, detail: skipped ? `${detail} · skipped` : detail }];
  });
}

export type PlanChange = { id: string; name: string; detail: string; value: string; skipped?: boolean };

/** "Changed from the plan" on the summary. */
export function planChanges(exercises: readonly PhoneExercise[]): PlanChange[] {
  const sets = (numbers: number[]) => `${numbers.length === 1 ? "Set" : "Sets"} ${numbers.join(", ")}`;
  return exercises.flatMap((exercise) => {
    const at = (test: (set: PhoneSet) => boolean) =>
      exercise.sets.flatMap((set, i) => (test(set) ? [i + 1] : []));
    const loads = at((set) => set.status === "done" && set.actualLoad != null && set.actualLoad !== set.load);
    const reps = at((set) => set.status === "done" && set.actualReps != null && set.reps != null && set.actualReps !== set.reps);
    const skipped = at((set) => set.status === "skipped");
    const rows: PlanChange[] = [];
    if (loads.length > 0) {
      const set = exercise.sets[loads[0]! - 1]!;
      rows.push({
        id: `${exercise.id}-load`,
        name: exercise.name,
        detail: sets(loads),
        value: `${set.load?.trim() || "—"} → ${set.actualLoad}`,
      });
    } else if (reps.length > 0) {
      const set = exercise.sets[reps[0]! - 1]!;
      rows.push({
        id: `${exercise.id}-reps`,
        name: exercise.name,
        detail: `Set ${reps[0]}`,
        value: `${set.reps} → ${set.actualReps} reps`,
      });
    }
    if (skipped.length > 0) {
      rows.push({ id: `${exercise.id}-skip`, name: exercise.name, detail: sets(skipped), value: "Skipped", skipped: true });
    }
    return rows;
  });
}

/* --------------------------------------------------------------- entry */

export function draftOf(set: PhoneSet, drafts: Record<string, SetDraft>): SetDraft {
  return (
    drafts[set.id] ?? {
      load: plainKg(set.load),
      reps: set.reps == null ? "" : String(set.reps),
      bodyweight: isBodyweight(set.load),
    }
  );
}

export function isChanged(set: PhoneSet, draft: SetDraft): boolean {
  const plan = draftOf(set, {});
  return (
    draft.bodyweight !== plan.bodyweight ||
    (!draft.bodyweight && draft.load.trim() !== "" && Number(draft.load) !== Number(plan.load)) ||
    (draft.reps.trim() !== "" && draft.reps !== plan.reps)
  );
}

/** What a tick writes down. An untouched load keeps the coach's own wording. */
export function loggedValues(set: PhoneSet, draft: SetDraft): Partial<PhoneSet> {
  const plan = draftOf(set, {});
  const sameLoad = draft.bodyweight === plan.bodyweight && (draft.bodyweight || draft.load === plan.load);
  const kg = Number.parseFloat(draft.load);
  return {
    status: "done",
    actualReps: draft.reps.trim() === "" ? null : Number(draft.reps),
    actualLoad: sameLoad ? null : draft.bodyweight ? "Bodyweight" : Number.isFinite(kg) ? `${kg} kg` : null,
  };
}

const MAX = { load: 500, reps: 100 } as const;

export function pressKey(current: string, key: string, field: SetField, replace: boolean): string {
  const base = replace ? "" : current;
  if (key === ".") {
    if (field === "reps" || base.includes(".")) return current;
    return base === "" ? "0." : `${base}.`;
  }
  const next = base === "0" ? key : base + key;
  if (field === "reps" && next === "0") return current;
  if ((next.split(".")[1] ?? "").length > 2) return current;
  return Number(next) > MAX[field] ? current : next;
}

/** ±2.5 kg or ±1 rep, kept inside what the app allows. */
export function stepValue(current: string, direction: 1 | -1, field: SetField): string {
  const from = Number.parseFloat(current) || 0;
  const next = from + direction * (field === "load" ? 2.5 : 1);
  const low = field === "load" ? 0 : 1;
  return String(Math.round(Math.min(MAX[field], Math.max(low, next)) * 100) / 100);
}
