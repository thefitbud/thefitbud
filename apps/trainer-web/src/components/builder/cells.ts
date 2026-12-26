import { parseRestLabel } from "./formatters";
import { REPS_MAX, REPS_MIN, REST_MAX_SECONDS, RPE_MAX, RPE_MIN } from "./prescription";
import { PLAN_COMPOSITION_LIMITS } from "../plan-composition";

/** What a typed cell means, or a short line saying what it takes. */
export type Parsed<T> = { value: T } | { error: string };

function numberFrom(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  return /^\d*\.?\d+$|^\d+\.$/.test(text) ? Number(text) : null;
}

export function parseSets(raw: string): Parsed<number> {
  const max = PLAN_COMPOSITION_LIMITS.setsPerExercise;
  const n = numberFrom(raw);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= max
    ? { value: n }
    : { error: `1 to ${max}` };
}

/** Blank means no rep target. */
export function parseReps(raw: string): Parsed<number | null> {
  if (!raw.trim()) return { value: null };
  const n = numberFrom(raw);
  return n !== null && Number.isInteger(n) && n >= REPS_MIN && n <= REPS_MAX
    ? { value: n }
    : { error: `${REPS_MIN} to ${REPS_MAX}` };
}

export function parseRpe(raw: string): Parsed<number | null> {
  if (!raw.trim()) return { value: null };
  const n = numberFrom(raw);
  return n !== null && n >= RPE_MIN && n <= RPE_MAX
    ? { value: n }
    : { error: `${RPE_MIN} to ${RPE_MAX}` };
}

export function parseText(raw: string): Parsed<string | null> {
  return { value: raw.trim() || null };
}

export function parseRest(raw: string): Parsed<number | null> {
  if (!raw.trim()) return { value: null };
  const seconds = parseRestLabel(raw);
  if (seconds === null) return { error: "90 s or 2 min" };
  return seconds <= REST_MAX_SECONDS ? { value: seconds } : { error: "Up to 60 min" };
}

export function parseQuantity(raw: string): Parsed<number> {
  const n = numberFrom(raw);
  return n !== null && n > 0 && n <= 100 ? { value: n } : { error: "Above 0, up to 100" };
}
