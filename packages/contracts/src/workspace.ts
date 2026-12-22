import { z } from "zod";
import { adherenceStateSchema } from "./adherence.js";
import { checkinSchema, checkinStatusSchema } from "./checkin.js";
import { coachingConfigurationSchema } from "./configuration.js";
import { activeExceptionSummarySchema } from "./exception.js";
import { cursorPageSchema, isoDateTimeSchema, uuidSchema } from "./identity.js";
import { mealAssignmentStatusSchema, mealComplianceSchema } from "./meal.js";
import { effectivePlanResponseSchema } from "./plan.js";
import { progressSummarySchema } from "./progress.js";
import {
  onboardingStatusSchema,
  pendingReactivationSchema,
} from "./relationship.js";
import { renewalStateSchema, subscriptionSchema } from "./subscription.js";
import { localDateSchema, workoutAssignmentStatusSchema } from "./workout.js";

/** The slice of a meal log the Activity row renders (TWL-10a). */
export const mealActivityComplianceSchema = mealComplianceSchema.pick({
  id: true,
  outcome: true,
  notes: true,
  deviationKind: true,
  mediaAssetId: true,
  loggedItems: true,
  loggedTotals: true,
  lastEditedByRole: true,
});
export type MealActivityCompliance = z.infer<typeof mealActivityComplianceSchema>;

export const workspaceActivityTypeSchema = z.enum(["workout", "meal", "checkin"]);
export type WorkspaceActivityType = z.infer<typeof workspaceActivityTypeSchema>;

const activityIdentitySchema = {
  id: uuidSchema,
  occurredAt: isoDateTimeSchema,
  localDate: localDateSchema,
  title: z.string().min(1).max(200),
};

/**
 * One workout, meal, or check-in row.
 * `planVersionId` is the version stored on that execution or assignment.
 */
export const workspaceActivityItemSchema = z.discriminatedUnion("type", [
  z.object({
    ...activityIdentitySchema,
    type: z.literal("workout"),
    state: workoutAssignmentStatusSchema,
    planVersionId: uuidSchema,
  }),
  z.object({
    ...activityIdentitySchema,
    type: z.literal("meal"),
    state: mealAssignmentStatusSchema,
    planVersionId: uuidSchema,
    /**
     * TWL-10a (D-TWLAT-7, additive): what the Activity meal row shows, so the
     * web need not fetch each assignment. `title` is the meal name.
     * Absent from older servers; `null` when nothing is logged yet.
     */
    compliance: mealActivityComplianceSchema.nullable().optional(),
    /** Planned energy of the meal's prescription, in kcal (derived server-side). */
    plannedEnergyKcal: z.number().int().nonnegative().optional(),
  }),
  z.object({
    ...activityIdentitySchema,
    type: z.literal("checkin"),
    state: checkinStatusSchema,
    planVersionId: z.null(),
  }),
]);
export type WorkspaceActivityItem = z.infer<typeof workspaceActivityItemSchema>;

export const workspaceActivityListResponseSchema = cursorPageSchema(
  workspaceActivityItemSchema,
);
export type WorkspaceActivityListResponse = z.infer<
  typeof workspaceActivityListResponseSchema
>;

export const workspaceActivityQuerySchema = z
  .object({
    type: workspaceActivityTypeSchema,
    state: z.string().min(1).optional(),
    occurredFrom: localDateSchema.optional(),
    occurredTo: localDateSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.state) return;
    const allowed =
      value.type === "workout"
        ? workoutAssignmentStatusSchema
        : value.type === "meal"
          ? mealAssignmentStatusSchema
          : checkinStatusSchema;
    if (!allowed.safeParse(value.state).success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["state"],
        message: "State does not belong to the requested activity type.",
      });
    }
  });
export type WorkspaceActivityQuery = z.infer<typeof workspaceActivityQuerySchema>;

export const workspaceEffectivePlanSummarySchema = z.object({
  id: uuidSchema,
  title: z.string().min(1).max(160),
  effectiveFrom: isoDateTimeSchema.nullable(),
});
export type WorkspaceEffectivePlanSummary = z.infer<
  typeof workspaceEffectivePlanSummarySchema
>;

export const workspaceTraineeProfileSchema = z.object({
  displayName: z.string().min(1).max(120),
  age: z.number().int().nonnegative().nullable(),
  gender: z.string().max(64).nullable(),
});
export type WorkspaceTraineeProfile = z.infer<
  typeof workspaceTraineeProfileSchema
>;

export const workspaceHeaderSchema = z.object({
  relationshipId: uuidSchema,
  traineeDisplayName: z.string().min(1).max(120),
  onboardingStatus: onboardingStatusSchema,
  effectivePlan: workspaceEffectivePlanSummarySchema.nullable(),
  goalShort: z.string().max(120).nullable(),
  renewalState: renewalStateSchema.nullable(),
  /** Subscription renewal date (civil) for the header renewal chip. */
  renewsOn: localDateSchema.nullable().optional(),
  /** Coaching relationship start (ISO instant) for "Week N". */
  startedAt: isoDateTimeSchema.nullable().optional(),
  adherenceState: adherenceStateSchema,
  traineeProfile: workspaceTraineeProfileSchema,
  traineeTimezone: z.string().min(1).max(64),
  hasCustomMealTimes: z.boolean(),
  /** Client-set meal time overrides (read-only for trainers). */
  mealTimeOverrides: z
    .array(
      z.object({
        slotKey: z.string(),
        dayPattern: z.string(),
        time: z.string(),
        updatedAt: z.string().optional(),
      }),
    )
    .optional(),
  trainerWhatsappE164: z.string().nullable(),
  /** Client WhatsApp for trainer→client wa.me links. Null when unknown. */
  clientWhatsappE164: z.string().nullable(),
  /** When coaching ended (ISO instant). */
  endedAt: isoDateTimeSchema.nullable().optional(),
  /** When the trainer paused this client; null or absent when not paused. */
  pausedAt: isoDateTimeSchema.nullable().optional(),
  /** Trainer-only note given when pausing; null when none or not paused. */
  pausedReason: z.string().nullable().optional(),
  /** Pending trainee confirmation for reactivation (ended relationships only). */
  pendingReactivation: pendingReactivationSchema.nullable().optional(),
});
export type WorkspaceHeader = z.infer<typeof workspaceHeaderSchema>;

export const workspaceOverviewSchema = z.object({
  openException: activeExceptionSummarySchema.nullable(),
  /** Next scheduled (draft) check-in — never a past submitted one. */
  nextCheckin: checkinSchema.nullable(),
  /** Submitted check-in awaiting review, if any. */
  pendingReviewCheckin: checkinSchema.nullable().optional(),
  recentActivity: z.array(workspaceActivityItemSchema).max(5),
  progress: progressSummarySchema,
});
export type WorkspaceOverview = z.infer<typeof workspaceOverviewSchema>;

export const workspaceConfigurationSectionSchema = z.object({
  configuration: coachingConfigurationSchema.nullable(),
  subscription: subscriptionSchema.nullable(),
});
export type WorkspaceConfigurationSection = z.infer<
  typeof workspaceConfigurationSectionSchema
>;

export const clientWorkspaceSchema = z.object({
  header: workspaceHeaderSchema,
  overview: workspaceOverviewSchema,
  plan: effectivePlanResponseSchema,
  configuration: workspaceConfigurationSectionSchema,
  history: z.object({
    relationshipId: uuidSchema,
  }),
});
export type ClientWorkspace = z.infer<typeof clientWorkspaceSchema>;
