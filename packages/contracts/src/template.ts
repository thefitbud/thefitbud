import { z } from "zod";
import { cursorPageSchema, isoDateTimeSchema, uuidSchema } from "./identity.js";
import {
  decimalNutrientSchema,
  exerciseDifficultySchema,
  foodClassificationSchema,
  libraryItemStatusSchema,
  nutritionBasisSchema,
} from "./nutrition.js";
import {
  createPlanResponseSchema,
  planContentSchema,
} from "./plan.js";

export { exerciseDifficultySchema } from "./nutrition.js";

export const planTemplateTypeSchema = z.enum([
  "workout",
  "nutrition",
  "combined",
]);
export type PlanTemplateType = z.infer<typeof planTemplateTypeSchema>;

export const libraryOwnershipSchema = z.enum(["global", "trainer"]);
export type LibraryOwnership = z.infer<typeof libraryOwnershipSchema>;

const planTemplateObjectSchema = z.object({
  id: uuidSchema,
  ownership: libraryOwnershipSchema,
  trainerUserId: uuidSchema.nullable(),
  title: z.string().min(1).max(160),
  templateType: planTemplateTypeSchema,
  content: planContentSchema,
  recordVersion: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

function refinePlanTemplateOwnership(
  value: { ownership: "global" | "trainer"; trainerUserId: string | null },
  ctx: z.RefinementCtx,
) {
  const trainerMissing = value.trainerUserId == null;
  if (value.ownership === "global" ? !trainerMissing : trainerMissing) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "A global template has no trainer. A trainer template requires a trainer.",
      path: ["trainerUserId"],
    });
  }
}

export const planTemplateSchema = planTemplateObjectSchema.superRefine(
  refinePlanTemplateOwnership,
);
export type PlanTemplate = z.infer<typeof planTemplateSchema>;

export const planTemplateSummarySchema = planTemplateObjectSchema
  .omit({ content: true })
  .superRefine(refinePlanTemplateOwnership);
export type PlanTemplateSummary = z.infer<typeof planTemplateSummarySchema>;

/**
 * Clients whose current effective plan came from this template.
 * `clientIds` are coaching relationship ids, sorted ascending, at most three.
 * `count` is the full number, which may be larger than `clientIds`.
 */
export const templateUsedBySchema = z.object({
  count: z.number().int().nonnegative(),
  clientIds: z.array(uuidSchema).max(3),
});
export type TemplateUsedBy = z.infer<typeof templateUsedBySchema>;

/** Days can differ (rest days with fewer meals), so a per-day total is a range. */
const templateDayRangeSchema = z.object({
  min: z.number().int().nonnegative(),
  max: z.number().int().nonnegative(),
});

/** Counts behind the Templates hub row; derived server-side from content. */
export const templateStructureSummarySchema = z.object({
  workoutDays: z.number().int().nonnegative(),
  exercises: z.number().int().nonnegative(),
  meals: z.number().int().nonnegative(),
  /** Optional and additive (D-WEB-23): older API builds omit the fields below. */
  sets: z.number().int().nonnegative().optional(),
  /** Weekdays with a workout, 0 Sunday to 6 Saturday; empty when none is on a weekday. */
  trainingWeekdays: z.array(z.number().int().min(0).max(6)).optional(),
  /** Lowest and highest number of meals on a day that has meals. Null without meals. */
  mealsPerDay: templateDayRangeSchema.nullable().optional(),
  /** Planned kcal on a day that has meals. Null when a food's energy is not known. */
  kcalPerDay: templateDayRangeSchema.nullable().optional(),
});
export type TemplateStructureSummary = z.infer<
  typeof templateStructureSummarySchema
>;

export const planTemplateListItemSchema = planTemplateObjectSchema
  .omit({ content: true })
  .extend({
    usedBy: templateUsedBySchema,
    /** Optional and additive (D-TWLAT-7): older API builds omit it. */
    structureSummary: templateStructureSummarySchema.optional(),
  })
  .superRefine(refinePlanTemplateOwnership);
export type PlanTemplateListItem = z.infer<typeof planTemplateListItemSchema>;

export const planTemplateListResponseSchema = cursorPageSchema(
  planTemplateListItemSchema,
);
export type PlanTemplateListResponse = z.infer<
  typeof planTemplateListResponseSchema
>;

export const createPlanTemplateRequestSchema = z.object({
  title: z.string().trim().min(1).max(160),
  templateType: planTemplateTypeSchema,
  content: planContentSchema,
});
export type CreatePlanTemplateRequest = z.infer<
  typeof createPlanTemplateRequestSchema
>;

export const createPlanTemplateFromVersionRequestSchema = z.object({
  planId: uuidSchema,
  versionId: uuidSchema,
  title: z.string().trim().min(1).max(160),
  templateType: planTemplateTypeSchema,
});
export type CreatePlanTemplateFromVersionRequest = z.infer<
  typeof createPlanTemplateFromVersionRequestSchema
>;

export const updatePlanTemplateRequestSchema = z.object({
  expectedRecordVersion: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(160).optional(),
  templateType: planTemplateTypeSchema.optional(),
  content: planContentSchema,
});

/** Explicit copy of a global base into a new trainer-owned template. */
export const forkPlanTemplateRequestSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
});
export type ForkPlanTemplateRequest = z.infer<
  typeof forkPlanTemplateRequestSchema
>;
export type UpdatePlanTemplateRequest = z.infer<
  typeof updatePlanTemplateRequestSchema
>;

/** Create a new client plan draft by copying template JSON (never aliases). */
export const applyPlanTemplateRequestSchema = z.object({
  templateId: uuidSchema,
  title: z.string().trim().min(1).max(160).optional(),
  expectedRecordVersion: z.number().int().nonnegative().optional(),
});
export type ApplyPlanTemplateRequest = z.infer<
  typeof applyPlanTemplateRequestSchema
>;

export const applyPlanTemplateResponseSchema = createPlanResponseSchema.extend({
  updatedExistingDraft: z.boolean(),
});
export type ApplyPlanTemplateResponse = z.infer<
  typeof applyPlanTemplateResponseSchema
>;

export type ExerciseDifficulty = z.infer<typeof exerciseDifficultySchema>;

const libraryLabelSchema = z.string().trim().min(1).max(80);

/**
 * One drawing of a library exercise (Z14-48). No storage key is exposed: `url` is a
 * short-lived signed API path an `<img>` tag can load, and the credit travels with it.
 */
export const exerciseLibraryMediaSchema = z.object({
  id: uuidSchema,
  frame: z.string().nullable(),
  author: z.string().nullable(),
  licence: z.string(),
  licenceUrl: z.string().nullable(),
  attribution: z.string(),
  url: z.string(),
});
export type ExerciseLibraryMedia = z.infer<typeof exerciseLibraryMediaSchema>;

export const exerciseLibraryItemSchema = z.object({
  id: uuidSchema,
  ownership: libraryOwnershipSchema,
  trainerUserId: uuidSchema.nullable(),
  name: z.string().min(1).max(120),
  instructions: z.string().max(2000).nullable(),
  primaryMuscles: z.array(libraryLabelSchema).max(12),
  secondaryMuscles: z.array(libraryLabelSchema).max(12),
  equipment: z.array(libraryLabelSchema).max(12),
  difficulty: exerciseDifficultySchema.nullable(),
  status: libraryItemStatusSchema,
  /**
   * Drawings in display order; the API always sends the array (empty when the exercise has
   * none). Optional in the type only so a payload from a server older than Z14-48 still parses.
   */
  media: z.array(exerciseLibraryMediaSchema).optional(),
  /** Id of the first illustration, or null. */
  thumbnailMediaId: uuidSchema.nullable().optional(),
  /** Signed API path of the first illustration, or null. */
  thumbnailUrl: z.string().nullable().optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type ExerciseLibraryItem = z.infer<typeof exerciseLibraryItemSchema>;

export const exerciseLibraryListResponseSchema = cursorPageSchema(
  exerciseLibraryItemSchema,
);
export type ExerciseLibraryListResponse = z.infer<
  typeof exerciseLibraryListResponseSchema
>;

/** One related exercise on the detail page (Z14-51). */
export const exerciseLibraryRelatedSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(120),
  thumbnailUrl: z.string().nullable(),
});
export type ExerciseLibraryRelated = z.infer<typeof exerciseLibraryRelatedSchema>;

/**
 * Exercises that train the same movement pattern as one exercise, with their
 * equipment, for swapping it inside a plan editor. Empty when the exercise has no
 * movement pattern or nothing else shares it.
 */
export const exerciseLibraryAlternativesResponseSchema = z.object({
  items: z.array(exerciseLibraryItemSchema).max(30),
});
export type ExerciseLibraryAlternativesResponse = z.infer<
  typeof exerciseLibraryAlternativesResponseSchema
>;

/**
 * Everything the exercise detail page shows, in one response (Z14-51). Empty arrays
 * mean the exercise has no such content; clients hide the section.
 */
export const exerciseLibraryDetailResponseSchema = z.object({
  item: exerciseLibraryItemSchema,
  /** Short exercise description for the About section (D-W14-55); null when none. */
  description: z.string().nullable(),
  steps: z.array(z.string()),
  cues: z.array(z.string()),
  mistakes: z.array(z.string()),
  related: z.object({
    easier: z.array(exerciseLibraryRelatedSchema),
    harder: z.array(exerciseLibraryRelatedSchema),
    swapFor: z.array(exerciseLibraryRelatedSchema),
  }),
});
export type ExerciseLibraryDetailResponse = z.infer<
  typeof exerciseLibraryDetailResponseSchema
>;

export const createExerciseLibraryItemRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  instructions: z.string().trim().max(2000).nullable().optional(),
  primaryMuscles: z.array(libraryLabelSchema).max(12).optional(),
  secondaryMuscles: z.array(libraryLabelSchema).max(12).optional(),
  equipment: z.array(libraryLabelSchema).max(12).optional(),
  difficulty: exerciseDifficultySchema.nullable().optional(),
});
export type CreateExerciseLibraryItemRequest = z.infer<
  typeof createExerciseLibraryItemRequestSchema
>;

export const updateExerciseLibraryItemRequestSchema =
  createExerciseLibraryItemRequestSchema;
export type UpdateExerciseLibraryItemRequest = z.infer<
  typeof updateExerciseLibraryItemRequestSchema
>;

export const foodLibraryServingSchema = z.object({
  id: uuidSchema,
  label: z.string().min(1).max(120),
  unit: z.string().min(1).max(40),
  conversionScaled: z.number().int().positive().nullable(),
});
export type FoodLibraryServing = z.infer<typeof foodLibraryServingSchema>;

export const foodLibraryItemSchema = z.object({
  id: uuidSchema,
  ownership: libraryOwnershipSchema,
  trainerUserId: uuidSchema.nullable(),
  name: z.string().min(1).max(120),
  cuisineRegion: z.enum(["indian", "indian_pantry", "global"]),
  classification: foodClassificationSchema.nullable(),
  basis: nutritionBasisSchema.nullable(),
  energyKcalScaled: z.number().int().nonnegative().nullable(),
  proteinScaled: z.number().int().nonnegative().nullable(),
  carbsScaled: z.number().int().nonnegative().nullable(),
  fatScaled: z.number().int().nonnegative().nullable(),
  servings: z.array(foodLibraryServingSchema).max(12),
  notes: z.string().max(2000).nullable(),
  description: z.string().max(2000).nullable(),
  status: libraryItemStatusSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type FoodLibraryItem = z.infer<typeof foodLibraryItemSchema>;

export const foodLibraryListResponseSchema = cursorPageSchema(
  foodLibraryItemSchema,
);
export type FoodLibraryListResponse = z.infer<
  typeof foodLibraryListResponseSchema
>;

export const createFoodLibraryServingRequestSchema = z.object({
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(40),
  /** Grams or millilitres represented by one serving of this food. */
  conversion: decimalNutrientSchema(5000),
});

export const createFoodLibraryItemRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  classification: foodClassificationSchema,
  basis: nutritionBasisSchema,
  notes: z.string().trim().max(2000).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  energyKcal: decimalNutrientSchema(2000).nullable().optional(),
  proteinGrams: decimalNutrientSchema(100).nullable().optional(),
  carbsGrams: decimalNutrientSchema(100).nullable().optional(),
  fatGrams: decimalNutrientSchema(100).nullable().optional(),
  servings: z.array(createFoodLibraryServingRequestSchema).min(1).max(12),
});
export type CreateFoodLibraryItemRequest = z.infer<
  typeof createFoodLibraryItemRequestSchema
>;

export const updateFoodLibraryItemRequestSchema =
  createFoodLibraryItemRequestSchema;
export type UpdateFoodLibraryItemRequest = z.infer<
  typeof updateFoodLibraryItemRequestSchema
>;
