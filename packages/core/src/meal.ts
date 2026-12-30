import type {
  MealAssignmentStatus,
  MealComplianceOutcome,
  MealPhotoRequirement,
} from "@fitbud/contracts";

const TERMINAL_OUTCOMES: ReadonlySet<MealComplianceOutcome> = new Set([
  "confirmed",
  "modified",
  "skipped",
]);

export function isTerminalMealCompliance(
  outcome: MealComplianceOutcome | null | undefined,
): boolean {
  return outcome != null && TERMINAL_OUTCOMES.has(outcome);
}

export function canRecordMealCompliance(input: {
  hasCompliance: boolean;
}): boolean {
  return !input.hasCompliance;
}

/**
 * Resolve whether a meal photo is required from coaching config + prescription.
 */
export function resolveMealPhotoRequired(input: {
  photoRequirement: MealPhotoRequirement;
  prescriptionPhotoRequired: boolean;
}): boolean {
  if (input.photoRequirement === "none") return false;
  if (input.photoRequirement === "all_meals") return true;
  return input.prescriptionPhotoRequired;
}

/**
 * Derive assignment status from window + compliance.
 * Pending / Logged Later / Overdue are never written by the client.
 */
export function deriveMealAssignmentStatus(input: {
  nowIso: string;
  windowEndsAt: string;
  complianceOutcome: MealComplianceOutcome | null;
  loggedAt: string | null;
}): MealAssignmentStatus {
  const { complianceOutcome, loggedAt } = input;
  if (complianceOutcome && loggedAt) {
    if (loggedAt > input.windowEndsAt) {
      return "logged_later";
    }
    return complianceOutcome;
  }

  if (input.nowIso > input.windowEndsAt) {
    return "overdue";
  }
  return "pending";
}
