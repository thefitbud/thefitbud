import { parseTrainerCategoriesJson } from "./trainer-categories.js";
import {
  checkinFormDefinitionSchema,
  mealPrescriptionSchema,
  onboardingAnswersSchema,
  onboardingFormDefinitionSchema,
  planContentSchema,
  type Checkin,
  type CheckinDraftAnswers,
  type CheckinFormTemplateDetail,
  type CheckinFormVersion,
  type CheckinReview,
  type CoachingConfiguration,
  type CoachingRelationship,
  type ExerciseExecution,
  type Invitation,
  type OnboardingFormResponse,
  type OnboardingFormTemplateDetail,
  type OnboardingFormVersion,
  type MealAssignment,
  type MealCompliance,
  type MealComplianceLoggedItem,
  type MealPhotoIntent,
  type MealPrescription,
  type OnboardingReview,
  type OnboardingStatus,
  type Plan,
  type PlanContent,
  type PlanVersion,
  type PlanVersionSummary,
  type SetExecution,
  type TrainerNote,
  type WorkoutAssignment,
  type WorkoutDay,
  type WorkoutExecution,
  type WorkoutExecutionSummary,
  type Exception,
  type ExceptionAction,
  type ExceptionClosedReason,
  type Intervention,
  type ActiveExceptionSummary,
  exceptionClosedReasonSchema,
  type Measurement,
  type MediaAsset,
  type ProgressEntry,
  type PlanTemplate,
  type PlanTemplateSummary,
  type ExerciseLibraryItem,
  type FoodLibraryItem,
  type NotificationType,
} from "@fitbud/contracts";
import {
  deriveCheckinStatus,
  deriveClientOnboardingStatus,
  deriveMealAssignmentStatus,
  deriveWorkoutAssignmentStatus,
  labelFor,
  materializePlanContent,
  missingConfigurationSections,
  notificationInboxRoute,
  unscaleNutrient,
} from "@fitbud/core";
import type {
  checkinFormTemplates,
  checkinFormVersions,
  checkinReviews,
  checkinSchedules,
  checkins,
  clientInvitations,
  coachingConfigurations,
  coachingRelationships,
  exerciseExecutions,
  onboardingFormResponses,
  onboardingFormTemplates,
  onboardingFormVersions,
  mealAssignments,
  mealCompliance,
  mediaAssets,
  measurements,
  nutritionExpectations,
  onboardingReviews,
  plans,
  planVersions,
  progressEntries,
  setExecutions,
  trackingRequirements,
  trainerNotes,
  workoutAssignments,
  workoutExecutions,
  workoutExpectations,
  exceptionActions,
  exceptions,
  interventions,
  planTemplates,
  exerciseLibraryItems,
  foodLibraryItems,
  foodLibraryServings,
} from "../db/schema";
import { readableInterventionSummary } from "./intervention-summary";

type InvitationRow = typeof clientInvitations.$inferSelect;
type RelationshipRow = typeof coachingRelationships.$inferSelect;
type OnboardingFormTemplateRow = typeof onboardingFormTemplates.$inferSelect;
type OnboardingFormVersionRow = typeof onboardingFormVersions.$inferSelect;
type OnboardingFormResponseRow = typeof onboardingFormResponses.$inferSelect;
type OnboardingReviewRow = typeof onboardingReviews.$inferSelect;
type ConfigurationRow = typeof coachingConfigurations.$inferSelect;
type WorkoutExpectationRow = typeof workoutExpectations.$inferSelect;
type NutritionExpectationRow = typeof nutritionExpectations.$inferSelect;
type CheckinScheduleRow = typeof checkinSchedules.$inferSelect;
type TrackingRequirementRow = typeof trackingRequirements.$inferSelect;
type PlanRow = typeof plans.$inferSelect;
type PlanVersionRow = typeof planVersions.$inferSelect;
type PlanTemplateRow = typeof planTemplates.$inferSelect;
type ExerciseLibraryItemRow = typeof exerciseLibraryItems.$inferSelect;
type FoodLibraryItemRow = typeof foodLibraryItems.$inferSelect;
type FoodLibraryServingRow = typeof foodLibraryServings.$inferSelect;
type WorkoutAssignmentRow = typeof workoutAssignments.$inferSelect;
type WorkoutExecutionRow = typeof workoutExecutions.$inferSelect;
type ExerciseExecutionRow = typeof exerciseExecutions.$inferSelect;
type SetExecutionRow = typeof setExecutions.$inferSelect;
type MealAssignmentRow = typeof mealAssignments.$inferSelect;
type MealComplianceRow = typeof mealCompliance.$inferSelect;
type ExceptionRow = typeof exceptions.$inferSelect;
type ExceptionActionRow = typeof exceptionActions.$inferSelect;
type InterventionRow = typeof interventions.$inferSelect;
type CheckinFormTemplateRow = typeof checkinFormTemplates.$inferSelect;
type CheckinFormVersionRow = typeof checkinFormVersions.$inferSelect;
type CheckinRow = typeof checkins.$inferSelect;
type CheckinReviewRow = typeof checkinReviews.$inferSelect;
type TrainerNoteRow = typeof trainerNotes.$inferSelect;
type MediaAssetRow = typeof mediaAssets.$inferSelect;
type MeasurementRow = typeof measurements.$inferSelect;
type ProgressEntryRow = typeof progressEntries.$inferSelect;

export function mapInvitation(
  row: InvitationRow,
  linked?: {
    coachingRelationshipId: string;
    onboardingStatus: OnboardingStatus;
  } | null,
): Invitation {
  const onboardingStatus: OnboardingStatus =
    linked?.onboardingStatus ??
    (row.status === "pending"
      ? (deriveClientOnboardingStatus({
          relationshipStatus: null,
          invitationPending: true,
          hasSubmittedResponse: false,
          hasCoachingReadyReview: false,
          hasActiveConfiguration: false,
        }) ?? "invited")
      : row.status === "accepted"
        ? "onboarding_pending"
        : "invited");

  return {
    id: row.id,
    trainerUserId: row.trainerUserId,
    recipientEmail: row.recipientEmail,
    recipientDisplayName: row.recipientDisplayName,
    recipientWhatsappE164: row.recipientWhatsappE164 ?? null,
    status: row.status,
    expiresAt: row.expiresAt,
    acceptedUserId: row.acceptedUserId,
    coachingRelationshipId: linked?.coachingRelationshipId ?? null,
    onboardingFormTemplateVersionId: row.onboardingFormTemplateVersionId,
    onboardingStatus,
    emailSentAt: row.emailSentAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapRelationship(
  row: RelationshipRow,
  onboardingStatus: OnboardingStatus,
  extras?: {
    trainerDisplayName?: string | null;
    trainerWhatsappE164?: string | null;
  },
): CoachingRelationship {
  return {
    id: row.id,
    trainerUserId: row.trainerUserId,
    traineeUserId: row.traineeUserId,
    status: row.status,
    onboardingStatus,
    invitationId: row.invitationId,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    pausedAt: row.pausedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    // A coach who has not finished Welcome has an empty name: send null, which
    // every reader already turns into "Your coach" (the schema rejects "").
    trainerDisplayName: extras?.trainerDisplayName || null,
    trainerWhatsappE164: extras?.trainerWhatsappE164 ?? null,
  };
}

export function mapOnboardingFormVersion(
  row: OnboardingFormVersionRow,
): OnboardingFormVersion {
  const stored = JSON.parse(row.schemaJson) as { fields?: unknown };
  const definition = onboardingFormDefinitionSchema.parse({
    fields: stored.fields ?? [],
  });
  return {
    id: row.id,
    templateId: row.templateId,
    key: row.key,
    version: row.version,
    scope: row.scope,
    fields: definition.fields,
    createdAt: row.createdAt,
  };
}

export function mapOnboardingFormTemplateDetail(
  template: OnboardingFormTemplateRow,
  versions: OnboardingFormVersionRow[],
): OnboardingFormTemplateDetail {
  const ordered = [...versions].sort((left, right) => left.version - right.version);
  const latest = ordered[ordered.length - 1]!;
  return {
    id: template.id,
    ownership: template.ownership,
    trainerUserId: template.trainerUserId,
    name: template.name,
    description: template.description,
    latestVersionId: latest.id,
    latestVersionNumber: latest.version,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    versions: ordered.map(mapOnboardingFormVersion),
  };
}

export function mapOnboardingFormResponse(
  row: OnboardingFormResponseRow,
): OnboardingFormResponse {
  const answers = onboardingAnswersSchema.parse(JSON.parse(row.answersJson));
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    onboardingFormVersionId: row.onboardingFormVersionId,
    traineeUserId: row.traineeUserId,
    status: row.status,
    answers,
    version: row.version,
    submittedAt: row.submittedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapOnboardingReview(row: OnboardingReviewRow): OnboardingReview {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    onboardingFormResponseId: row.onboardingFormResponseId,
    trainerUserId: row.trainerUserId,
    outcome: row.outcome,
    createdAt: row.createdAt,
  };
}

export function mapCoachingConfiguration(input: {
  configuration: ConfigurationRow;
  workout: WorkoutExpectationRow;
  nutrition: NutritionExpectationRow;
  checkin: CheckinScheduleRow;
  tracking: TrackingRequirementRow;
}): CoachingConfiguration {
  const { configuration, workout, nutrition, checkin, tracking } = input;
  const mappedWorkout = {
    sessionsPerWeek: workout.sessionsPerWeek,
    completionWindowHours: workout.completionWindowHours,
  };
  const mappedNutrition = {
    mealsPerDay: nutrition.mealsPerDay,
    confirmationWindowHours: nutrition.confirmationWindowHours,
    photoRequirement: nutrition.photoRequirement,
  };
  const mappedCheckin = {
    cadence: checkin.cadence,
    dueWindowHours: checkin.dueWindowHours,
    formVersionId: checkin.preferredCheckinFormVersionId ?? null,
  };
  const mappedTracking = {
    requireBodyWeight: tracking.requireBodyWeight,
    requireProgressPhotos: tracking.requireProgressPhotos,
    requireSessionRpe: tracking.requireSessionRpe,
  };
  const status = configuration.status;
  const missingSections =
    status === "draft"
      ? missingConfigurationSections({
          goalShort: configuration.goalShort,
          workout: mappedWorkout,
          nutrition: mappedNutrition,
          checkin: mappedCheckin,
          tracking: mappedTracking,
        })
      : [];
  return {
    id: configuration.id,
    coachingRelationshipId: configuration.coachingRelationshipId,
    status,
    versionNumber: configuration.versionNumber,
    recordVersion: configuration.recordVersion,
    goalShort: configuration.goalShort,
    goalDescription: configuration.goalDescription,
    notes: configuration.notes,
    workout: mappedWorkout,
    nutrition: mappedNutrition,
    checkin: mappedCheckin,
    tracking: mappedTracking,
    missingSections,
    configuredAt: null,
    activatedAt: configuration.activatedAt,
    createdAt: configuration.createdAt,
    updatedAt: configuration.updatedAt,
  };
}

export function mapPlan(row: PlanRow): Plan {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function withMealItems(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const content = value as { mealPrescriptions?: unknown };
  if (!Array.isArray(content.mealPrescriptions)) return value;
  return {
    ...content,
    mealPrescriptions: content.mealPrescriptions.map((meal) => {
      if (!meal || typeof meal !== "object") return meal;
      const row = meal as { items?: unknown };
      return {
        ...row,
        items: Array.isArray(row.items) ? row.items : [],
      };
    }),
  };
}

export function parsePlanContentJson(contentJson: string): PlanContent {
  return materializePlanContent(
    planContentSchema.parse(withMealItems(JSON.parse(contentJson))),
  );
}

export function mapPlanVersion(row: PlanVersionRow): PlanVersion {
  return {
    id: row.id,
    planId: row.planId,
    versionNumber: row.versionNumber,
    status: row.status,
    recordVersion: row.recordVersion,
    content: parsePlanContentJson(row.contentJson),
    creationSource: row.creationSource,
    sourceTemplateId: row.sourceTemplateId,
    publishedAt: row.publishedAt,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: row.effectiveTo,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapPlanVersionSummary(row: PlanVersionRow): PlanVersionSummary {
  return {
    id: row.id,
    planId: row.planId,
    versionNumber: row.versionNumber,
    status: row.status,
    recordVersion: row.recordVersion,
    creationSource: row.creationSource,
    sourceTemplateId: row.sourceTemplateId,
    publishedAt: row.publishedAt,
    effectiveFrom: row.effectiveFrom,
    effectiveTo: row.effectiveTo,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapPlanTemplate(row: PlanTemplateRow): PlanTemplate {
  return {
    id: row.id,
    ownership: row.ownership,
    trainerUserId: row.trainerUserId,
    title: row.title,
    templateType: row.templateType,
    content: parsePlanContentJson(row.contentJson),
    recordVersion: row.recordVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapPlanTemplateSummary(
  row: PlanTemplateRow,
): PlanTemplateSummary {
  return {
    id: row.id,
    ownership: row.ownership,
    trainerUserId: row.trainerUserId,
    title: row.title,
    templateType: row.templateType,
    recordVersion: row.recordVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function parseLabelList(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

/**
 * The most muscles or pieces of equipment an exercise answers with, as the contract says.
 * Two of the starter exercises name 13 and 14 muscles. Whole, they failed every list and
 * search they were part of, and an app already installed refuses a longer list too.
 */
const MAX_EXERCISE_LABELS = 12;

function exerciseLabels(value: string | null | undefined): string[] {
  return parseLabelList(value).slice(0, MAX_EXERCISE_LABELS);
}

const EXERCISE_DIFFICULTIES = new Set([
  "beginner",
  "intermediate",
  "advanced",
]);

/**
 * The list contract caps instructions at 2000 characters. One base exercise is
 * longer, which failed the whole page it was on; cut it at a word instead.
 */
function capInstructions(text: string | null): string | null {
  if (text == null || text.length <= 2000) return text;
  return `${text.slice(0, 1999).replace(/\s+\S*$/, "")}…`;
}

export function mapExerciseLibraryItem(
  row: ExerciseLibraryItemRow,
): ExerciseLibraryItem {
  const difficulty =
    row.difficulty && EXERCISE_DIFFICULTIES.has(row.difficulty)
      ? row.difficulty
      : null;
  return {
    id: row.id,
    ownership: row.ownership,
    trainerUserId: row.trainerUserId,
    name: row.name,
    instructions: capInstructions(row.instructions),
    primaryMuscles: exerciseLabels(row.primaryMusclesJson),
    secondaryMuscles: exerciseLabels(row.secondaryMusclesJson),
    equipment: exerciseLabels(row.equipmentJson),
    difficulty,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const FOOD_CLASSIFICATIONS = new Set([
  "raw_ingredient",
  "generic_food",
  "prepared_food",
  "branded_product",
]);
const NUTRITION_BASES = new Set(["per_100_g", "per_100_ml"]);
const FOOD_CUISINE_REGIONS = new Set(["indian", "indian_pantry", "global"]);

function mapFoodCuisineRegion(
  row: FoodLibraryItemRow,
): FoodLibraryItem["cuisineRegion"] {
  if (FOOD_CUISINE_REGIONS.has(row.cuisineRegion)) {
    return row.cuisineRegion as FoodLibraryItem["cuisineRegion"];
  }
  if (row.cuisine && FOOD_CUISINE_REGIONS.has(row.cuisine)) {
    return row.cuisine as FoodLibraryItem["cuisineRegion"];
  }
  return "indian";
}

/** The most servings a food answers with, as the contract says; a melon has 19. */
const MAX_FOOD_SERVINGS = 12;

/** In their own order, the usual one always among them. */
export function offeredServings(
  row: FoodLibraryItemRow,
  servings: FoodLibraryServingRow[],
): FoodLibraryServingRow[] {
  const ordered = servings.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  if (ordered.length <= MAX_FOOD_SERVINGS) return ordered;
  const kept = ordered.slice(0, MAX_FOOD_SERVINGS);
  const usual =
    ordered.find((serving) => serving.id === row.defaultServingId) ??
    ordered.find((serving) => serving.isDefault);
  return !usual || kept.includes(usual) ? kept : [...kept.slice(0, -1), usual];
}

export function mapFoodLibraryItem(
  row: FoodLibraryItemRow,
  servings: FoodLibraryServingRow[],
): FoodLibraryItem {
  const classification =
    row.classification && FOOD_CLASSIFICATIONS.has(row.classification)
      ? row.classification
      : null;
  const basis =
    row.nutritionBasis && NUTRITION_BASES.has(row.nutritionBasis)
      ? row.nutritionBasis
      : null;
  return {
    id: row.id,
    ownership: row.ownership,
    trainerUserId: row.trainerUserId,
    name: row.name,
    cuisineRegion: mapFoodCuisineRegion(row),
    classification,
    basis,
    energyKcalScaled: row.energyKcalScaled,
    proteinScaled: row.proteinScaled,
    carbsScaled: row.carbsScaled,
    fatScaled: row.fatScaled,
    servings: offeredServings(row, servings).map((serving) => ({
      id: serving.id,
      label: serving.label,
      unit: serving.unit,
      conversionScaled: serving.conversionScaled,
    })),
    notes: row.notes,
    description: row.description,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function parseWorkoutDayJson(workoutDayJson: string): WorkoutDay {
  return JSON.parse(workoutDayJson) as WorkoutDay;
}

export function mapSetExecution(row: SetExecutionRow): SetExecution {
  return {
    id: row.id,
    exerciseExecutionId: row.exerciseExecutionId,
    setTargetId: row.setTargetId,
    order: row.order,
    status: row.status,
    prescribedReps: row.prescribedReps,
    prescribedLoadLabel: row.prescribedLoadLabel,
    actualReps: row.actualReps,
    actualLoadLabel: row.actualLoadLabel,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapExerciseExecution(
  row: ExerciseExecutionRow,
  sets: SetExecutionRow[],
): ExerciseExecution {
  return {
    id: row.id,
    workoutExecutionId: row.workoutExecutionId,
    exerciseId: row.exerciseId,
    name: row.name,
    order: row.order,
    status: row.status,
    sets: sets
      .filter((set) => set.exerciseExecutionId === row.id)
      .sort((a, b) => a.order - b.order)
      .map(mapSetExecution),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapWorkoutExecutionSummary(
  row: WorkoutExecutionRow,
): WorkoutExecutionSummary {
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    coachingRelationshipId: row.coachingRelationshipId,
    planVersionId: row.planVersionId,
    traineeUserId: row.traineeUserId,
    status: row.status,
    recordVersion: row.recordVersion,
    startedAt: row.startedAt,
    pausedAt: row.pausedAt,
    completedAt: row.completedAt,
    sessionRpe: row.sessionRpe,
    // Z14-31 (D-W14-34): REST reads, trainer reads and sync pull carry the note.
    sessionNote: row.sessionNote ?? null,
    requireSessionRpe: row.requireSessionRpe,
    // Z6-19 (R1, D-W6-36): REST reads and sync pull payloads both carry authorship.
    loggedByRole: row.loggedByRole,
    lastEditedByRole: row.lastEditedByRole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapWorkoutExecution(
  row: WorkoutExecutionRow,
  exercises: ExerciseExecutionRow[],
  sets: SetExecutionRow[],
): WorkoutExecution {
  return {
    ...mapWorkoutExecutionSummary(row),
    exercises: exercises
      .filter((exercise) => exercise.workoutExecutionId === row.id)
      .sort((a, b) => a.order - b.order)
      .map((exercise) => mapExerciseExecution(exercise, sets)),
  };
}

export function mapWorkoutAssignment(
  row: WorkoutAssignmentRow,
  execution: WorkoutExecutionRow | null,
  nowIso: string,
): WorkoutAssignment {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    planId: row.planId,
    planVersionId: row.planVersionId,
    workoutDayId: row.workoutDayId,
    workoutDayName: row.workoutDayName,
    localDate: row.localDate,
    windowStartsAt: row.windowStartsAt,
    windowEndsAt: row.windowEndsAt,
    status: deriveWorkoutAssignmentStatus({
      nowIso,
      windowEndsAt: row.windowEndsAt,
      executionStatus: execution?.status ?? null,
    }),
    scheduleStatus: row.scheduleStatus,
    supersededAt: row.supersededAt,
    supersededByPlanVersionId: row.supersededByPlanVersionId,
    workoutDay: parseWorkoutDayJson(row.workoutDayJson),
    execution: execution ? mapWorkoutExecutionSummary(execution) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function parseMealPrescriptionJson(
  mealPrescriptionJson: string,
): MealPrescription {
  const parsed = JSON.parse(mealPrescriptionJson) as { items?: unknown };
  return mealPrescriptionSchema.parse({
    ...parsed,
    items: Array.isArray(parsed.items) ? parsed.items : [],
  });
}

export function parseMealPhotoIntentJson(
  photoIntentJson: string | null,
): MealPhotoIntent | null {
  if (!photoIntentJson) return null;
  return JSON.parse(photoIntentJson) as MealPhotoIntent;
}

function parseLoggedMealItems(
  itemsJson: string | null,
): MealComplianceLoggedItem[] {
  if (!itemsJson) return [];
  try {
    const raw = JSON.parse(itemsJson) as unknown;
    if (!Array.isArray(raw)) return [];
    const out: MealComplianceLoggedItem[] = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") continue;
      const row = entry as Record<string, unknown>;
      const custom =
        row.customFood && typeof row.customFood === "object"
          ? (row.customFood as Record<string, unknown>)
          : null;
      const nameFromCustom =
        typeof custom?.name === "string" ? custom.name.trim() : "";
      const nameFromRow =
        typeof row.name === "string"
          ? row.name.trim()
          : typeof row.foodName === "string"
            ? row.foodName.trim()
            : "";
      const name = nameFromCustom || nameFromRow;
      if (!name) continue;
      const quantity =
        typeof row.quantity === "number"
          ? row.quantity
          : typeof custom?.quantity === "number"
            ? custom.quantity
            : null;
      const servingLabel =
        typeof row.servingLabel === "string"
          ? row.servingLabel
          : typeof custom?.servingLabel === "string"
            ? custom.servingLabel
            : null;
      const energyKcal =
        typeof custom?.kcal === "number"
          ? custom.kcal
          : typeof row.kcal === "number"
            ? row.kcal
            : typeof row.energyKcal === "number"
              ? row.energyKcal
              : null;
      out.push({
        name,
        quantity,
        servingLabel,
        energyKcal,
        proteinG:
          typeof custom?.protein === "number"
            ? custom.protein
            : typeof row.protein === "number"
              ? row.protein
              : null,
        carbsG:
          typeof custom?.carbs === "number"
            ? custom.carbs
            : typeof row.carbs === "number"
              ? row.carbs
              : null,
        fatG:
          typeof custom?.fat === "number"
            ? custom.fat
            : typeof row.fat === "number"
              ? row.fat
              : null,
        custom: Boolean(custom) || row.custom === true,
        foodId: typeof row.foodId === "string" ? row.foodId : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function mapMealCompliance(row: MealComplianceRow): MealCompliance {
  const photoIntent = parseMealPhotoIntentJson(row.photoIntentJson);
  const loggedItems = parseLoggedMealItems(row.itemsJson);
  const hasScaled =
    row.kcalScaled != null ||
    row.proteinScaled != null ||
    row.carbsScaled != null ||
    row.fatScaled != null;
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    coachingRelationshipId: row.coachingRelationshipId,
    planVersionId: row.planVersionId,
    traineeUserId: row.traineeUserId,
    outcome: row.outcome,
    recordVersion: row.recordVersion,
    loggedAt: row.loggedAt,
    deviationKind: row.deviationKind,
    notes: row.notes,
    photoRequired: row.photoRequired,
    photoIntent:
      photoIntent ??
      (row.mediaAssetId
        ? {
            notedAt: row.loggedAt,
            mediaAssetId: row.mediaAssetId,
          }
        : null),
    mediaAssetId: row.mediaAssetId ?? null,
    ...(loggedItems.length > 0 ? { loggedItems } : {}),
    ...(hasScaled
      ? {
          loggedTotals: {
            energyKcal:
              row.kcalScaled != null ? unscaleNutrient(row.kcalScaled) : null,
            proteinG:
              row.proteinScaled != null
                ? unscaleNutrient(row.proteinScaled)
                : null,
            carbsG:
              row.carbsScaled != null ? unscaleNutrient(row.carbsScaled) : null,
            fatG:
              row.fatScaled != null ? unscaleNutrient(row.fatScaled) : null,
          },
        }
      : {}),
    loggedByRole: row.loggedByRole,
    lastEditedByRole: row.lastEditedByRole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapMealAssignment(
  row: MealAssignmentRow,
  compliance: MealComplianceRow | null,
  nowIso: string,
  lock?: { locked: boolean; reason: string | null },
): MealAssignment {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    planId: row.planId,
    planVersionId: row.planVersionId,
    mealPrescriptionId: row.mealPrescriptionId,
    mealName: row.mealName,
    localDate: row.localDate,
    windowStartsAt: row.windowStartsAt,
    windowEndsAt: row.windowEndsAt,
    photoRequired: row.photoRequired,
    status: deriveMealAssignmentStatus({
      nowIso,
      windowEndsAt: row.windowEndsAt,
      complianceOutcome: compliance?.outcome ?? null,
      loggedAt: compliance?.loggedAt ?? null,
    }),
    scheduleStatus: row.scheduleStatus,
    supersededAt: row.supersededAt,
    supersededByPlanVersionId: row.supersededByPlanVersionId,
    prescription: parseMealPrescriptionJson(row.mealPrescriptionJson),
    compliance: compliance ? mapMealCompliance(compliance) : null,
    loggingLocked: lock?.locked ?? false,
    loggingLockReason: lock?.reason ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function parseCheckinAnswersJson(
  answersJson: string | null,
): CheckinDraftAnswers | null {
  if (!answersJson) return null;
  return JSON.parse(answersJson) as CheckinDraftAnswers;
}

export function mapCheckinFormVersion(
  row: CheckinFormVersionRow,
): CheckinFormVersion {
  const stored = JSON.parse(row.schemaJson) as { fields?: unknown };
  const definition = checkinFormDefinitionSchema.parse({
    fields: stored.fields ?? [],
  });
  return {
    id: row.id,
    templateId: row.templateId,
    key: row.key,
    version: row.version,
    scope: row.scope,
    fields: definition.fields,
    createdAt: row.createdAt,
  };
}

export function mapCheckinFormTemplateDetail(
  template: CheckinFormTemplateRow,
  versions: CheckinFormVersionRow[],
): CheckinFormTemplateDetail {
  const ordered = [...versions].sort((left, right) => left.version - right.version);
  const latest = ordered[ordered.length - 1]!;
  return {
    id: template.id,
    ownership: template.ownership,
    trainerUserId: template.trainerUserId,
    name: template.name,
    description: template.description,
    latestVersionId: latest.id,
    latestVersionNumber: latest.version,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    versions: ordered.map(mapCheckinFormVersion),
  };
}

export function mapCheckinReview(row: CheckinReviewRow): CheckinReview {
  return {
    id: row.id,
    checkinId: row.checkinId,
    coachingRelationshipId: row.coachingRelationshipId,
    trainerUserId: row.trainerUserId,
    outcome: row.outcome,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapCheckin(
  row: CheckinRow,
  review: CheckinReviewRow | null,
  nowIso: string,
): Checkin {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    checkinScheduleId: row.checkinScheduleId,
    localDate: row.localDate,
    windowStartsAt: row.windowStartsAt,
    windowEndsAt: row.windowEndsAt,
    recordStatus: row.recordStatus,
    recordVersion: row.recordVersion,
    definitionVersion: row.definitionVersion,
    checkinFormVersionId: row.checkinFormVersionId,
    answers: parseCheckinAnswersJson(row.answersJson),
    submittedAt: row.submittedAt,
    status: deriveCheckinStatus({
      nowIso,
      windowStartsAt: row.windowStartsAt,
      windowEndsAt: row.windowEndsAt,
      recordStatus: row.recordStatus,
      hasReview: Boolean(review),
    }),
    review: review ? mapCheckinReview(review) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapTrainerNote(row: TrainerNoteRow): TrainerNote {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    trainerUserId: row.trainerUserId,
    checkinId: row.checkinId,
    body: row.body,
    visibility: row.visibility,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    sharedAt: row.sharedAt,
    seenAt: row.seenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function parseExceptionDetailsJson(
  detailsJson: string | null,
): Record<string, unknown> | null {
  if (!detailsJson) return null;
  return JSON.parse(detailsJson) as Record<string, unknown>;
}

/**
 * Coerce date-only (`YYYY-MM-DD`) or partial timestamps into full ISO instants
 * so Zod `datetime({ offset: true })` accepts seed/legacy rows.
 */
export function coerceIsoInstant(
  value: string | null | undefined,
): string | null {
  if (value == null || value === "") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T00:00:00.000Z`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) {
    return `${value}${value.includes("Z") || /[+-]\d{2}:\d{2}$/.test(value) ? "" : "Z"}`;
  }
  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString();
  }
  return value;
}

function requireIsoInstant(value: string): string {
  return coerceIsoInstant(value) ?? value;
}

function mapClosedReason(
  value: string | null | undefined,
): ExceptionClosedReason | null {
  if (value == null || value === "") return null;
  const parsed = exceptionClosedReasonSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function mapException(row: ExceptionRow): Exception {
  const typeLabel = labelFor("exception_type", row.type);
  const summary =
    !row.summary || row.summary === row.type ? typeLabel : row.summary;
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    type: row.type,
    severity: row.severity,
    status: row.status,
    ruleVersion: row.ruleVersion,
    sourceEntityType: row.sourceEntityType,
    sourceEntityId: row.sourceEntityId,
    summary,
    details: parseExceptionDetailsJson(row.detailsJson),
    detectedAt: requireIsoInstant(row.detectedAt),
    activatedAt: coerceIsoInstant(row.activatedAt),
    acknowledgedAt: coerceIsoInstant(row.acknowledgedAt),
    resolvedAt: coerceIsoInstant(row.resolvedAt),
    closedReason: mapClosedReason(row.closedReason),
    createdAt: requireIsoInstant(row.createdAt),
    updatedAt: requireIsoInstant(row.updatedAt),
  };
}

export function mapExceptionAction(row: ExceptionActionRow): ExceptionAction {
  return {
    id: row.id,
    exceptionId: row.exceptionId,
    trainerUserId: row.trainerUserId,
    action: row.action,
    note: row.note,
    createdAt: row.createdAt,
  };
}

export function mapIntervention(row: InterventionRow): Intervention {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    trainerUserId: row.trainerUserId,
    exceptionId: row.exceptionId,
    checkinId: row.checkinId,
    kind: row.kind,
    summary: readableInterventionSummary(row),
    resultingPlanVersionId: row.resultingPlanVersionId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapActiveExceptionSummary(
  row: ExceptionRow,
): ActiveExceptionSummary {
  return {
    id: row.id,
    type: row.type,
    severity: row.severity,
    status: row.status,
    summary: row.summary,
    sourceEntityType: row.sourceEntityType,
    sourceEntityId: row.sourceEntityId,
    detectedAt: row.detectedAt,
  };
}

/** Public media metadata only — object keys are never returned. */
export function mapMediaAsset(row: MediaAssetRow): MediaAsset {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    uploaderUserId: row.uploaderUserId,
    mediaType: row.mediaType,
    status: row.status,
    contentType: row.contentType,
    byteSize: row.byteSize,
    originalFilename: row.originalFilename,
    domainEntityType: row.domainEntityType,
    domainEntityId: row.domainEntityId,
    recordVersion: row.recordVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    uploadedAt: row.uploadedAt,
  };
}

export function mapMeasurement(row: MeasurementRow): Measurement {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    traineeUserId: row.traineeUserId,
    type: row.type,
    value: row.value,
    unit: row.unit,
    observedAt: row.observedAt,
    source: row.source,
    checkinId: row.checkinId,
    mediaAssetId: row.mediaAssetId,
    recordVersion: row.recordVersion,
    loggedByRole: row.loggedByRole,
    lastEditedByRole: row.lastEditedByRole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapProgressEntry(row: ProgressEntryRow): ProgressEntry {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    traineeUserId: row.traineeUserId,
    entryType: row.entryType,
    title: row.title,
    body: row.body,
    observedAt: row.observedAt,
    mediaAssetId: row.mediaAssetId,
    recordVersion: row.recordVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function mapDeviceToken(row: {
  id: string;
  userId: string;
  platform: "ios" | "android" | "web";
  provider: "fcm";
  status: "active" | "revoked";
  token: string;
  installationId: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}) {
  return {
    id: row.id,
    userId: row.userId,
    platform: row.platform,
    provider: row.provider,
    status: row.status,
    token: row.token,
    installationId: row.installationId,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapNotificationPreferences(
  row: {
    userId: string;
    pushEnabled: boolean;
    workoutReminder: boolean;
    mealReminder: boolean;
    checkinReminder: boolean;
    subscriptionRenewalReminder: boolean;
    dailySummaryReminder: boolean;
    channelPreference: string;
    whatsappOptInGranted: boolean;
    whatsappOptInAt: string | null;
    whatsappOptInSource: string | null;
    whatsappOptInTextVersion: string | null;
    trainerCategoriesJson: string;
    preferredWorkoutTime: string | null;
    locale: string | null;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
    coachLogUpdates: boolean;
    updatedAt: string;
  },
  userTimezone: string | null,
) {
  const channelPreference =
    row.channelPreference === "app_and_whatsapp" ? "app_and_whatsapp" : "app";
  return {
    userId: row.userId,
    pushEnabled: row.pushEnabled,
    categories: {
      workoutReminder: row.workoutReminder,
      mealReminder: row.mealReminder,
      checkinReminder: row.checkinReminder,
      subscriptionRenewalReminder: row.subscriptionRenewalReminder,
      dailySummaryReminder: row.dailySummaryReminder,
    },
    channelPreference,
    whatsappOptIn: {
      granted: row.whatsappOptInGranted,
      at: row.whatsappOptInAt,
      source: row.whatsappOptInSource,
      textVersion: row.whatsappOptInTextVersion,
    },
    traineeTimezone: userTimezone,
    locale: row.locale,
    trainerCategories: parseTrainerCategoriesJson(row.trainerCategoriesJson),
    coachLogUpdates: row.coachLogUpdates,
    preferredWorkoutTime: row.preferredWorkoutTime,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
    updatedAt: row.updatedAt,
  };
}

export function mapReminderRule(row: {
  id: string;
  coachingRelationshipId: string;
  reminderType:
    | "workout_reminder"
    | "meal_reminder"
    | "checkin_reminder"
    | "subscription_renewal_reminder";
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}) {
  return {
    id: row.id,
    coachingRelationshipId: row.coachingRelationshipId,
    reminderType: row.reminderType,
    enabled: row.enabled,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapNotification(row: {
  id: string;
  recipientUserId: string;
  coachingRelationshipId: string | null;
  notificationType: NotificationType;
  domainEntityType:
    | "workout_assignment"
    | "meal_assignment"
    | "checkin"
    | "coaching_relationship";
  domainEntityId: string;
  state:
    | "pending"
    | "queued"
    | "delivered"
    | "read"
    | "failed"
    | "suppressed"
    | "deferred";
  dedupeKey: string;
  createdAt: string;
  readAt: string | null;
}) {
  return {
    id: row.id,
    recipientUserId: row.recipientUserId,
    coachingRelationshipId: row.coachingRelationshipId,
    type: row.notificationType,
    notificationType: row.notificationType,
    domainEntityType: row.domainEntityType,
    domainEntityId: row.domainEntityId,
    state: row.state,
    dedupeKey: row.dedupeKey,
    createdAt: row.createdAt,
    readAt: row.readAt,
    routing: {
      notificationId: row.id,
      notificationType: row.notificationType,
      domainEntityType: row.domainEntityType,
      domainEntityId: row.domainEntityId,
      createdAt: row.createdAt,
    },
    route: notificationInboxRoute({
      notificationId: row.id,
      notificationType: row.notificationType,
      domainEntityType: row.domainEntityType,
      domainEntityId: row.domainEntityId,
      createdAt: row.createdAt,
    }),
  };
}
