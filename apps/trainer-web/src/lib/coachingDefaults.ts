import {
  checkinCadenceSchema,
  mealPhotoRequirementSchema,
  type CheckinCadence,
  type MealPhotoRequirement,
} from "@fitbud/contracts";

/**
 * Trainer preferences that pre-fill the coaching setup of a client who has no
 * configuration yet. Individual edits stay with that client, and clients that
 * are already configured are never touched. Kept in this browser, like Units
 * (no server record, so nothing here is coaching history).
 */
export type CoachingDefaults = {
  goalShort: string;
  cadence: CheckinCadence;
  requireSessionRpe: boolean;
  photoRequirement: MealPhotoRequirement;
  requireBodyWeight: boolean;
};

export const GOAL_SHORT_MAX = 120;

function storageKey(userId: string): string {
  return `fitbud.trainer.coaching-defaults.${userId}`;
}

/** Null when the trainer has not saved any defaults. */
export function readCoachingDefaults(userId: string): Partial<CoachingDefaults> | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<CoachingDefaults> = {};
    if (typeof parsed.goalShort === "string") {
      out.goalShort = parsed.goalShort.trim().slice(0, GOAL_SHORT_MAX);
    }
    const cadence = checkinCadenceSchema.safeParse(parsed.cadence);
    if (cadence.success) out.cadence = cadence.data;
    const photo = mealPhotoRequirementSchema.safeParse(parsed.photoRequirement);
    if (photo.success) out.photoRequirement = photo.data;
    if (typeof parsed.requireSessionRpe === "boolean") {
      out.requireSessionRpe = parsed.requireSessionRpe;
    }
    if (typeof parsed.requireBodyWeight === "boolean") {
      out.requireBodyWeight = parsed.requireBodyWeight;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function writeCoachingDefaults(userId: string, value: CoachingDefaults): void {
  localStorage.setItem(
    storageKey(userId),
    JSON.stringify({ ...value, goalShort: value.goalShort.trim() }),
  );
}
