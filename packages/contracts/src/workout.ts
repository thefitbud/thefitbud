import { z } from "zod";
import { cursorPageSchema, isoDateTimeSchema, uuidSchema } from "./identity.js";
import {
  assignmentScheduleStatusSchema,
  assignmentWindowModeSchema,
  workoutDaySchema,
} from "./plan.js";

/** Calendar date in the trainee's timezone (YYYY-MM-DD). */
export const localDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
export type LocalDate = z.infer<typeof localDateSchema>;

/** Persisted execution lifecycle. Missed is never stored here. */
export const workoutExecutionStatusSchema = z.enum([
  "started",
  "paused",
  "completed",
  "modified",
  "skipped",
]);
export type WorkoutExecutionStatus = z.infer<
  typeof workoutExecutionStatusSchema
>;

/** Assignment view status including server-derived Missed. */
export const workoutAssignmentStatusSchema = z.enum([
  "assigned",
  "in_progress",
  "paused",
  "completed",
  "modified",
  "skipped",
  "missed",
]);
export type WorkoutAssignmentStatus = z.infer<
  typeof workoutAssignmentStatusSchema
>;

export const setExecutionStatusSchema = z.enum([
  "pending",
  "completed",
  "modified",
  "skipped",
]);
export type SetExecutionStatus = z.infer<typeof setExecutionStatusSchema>;

export const exerciseExecutionStatusSchema = z.enum([
  "pending",
  "completed",
  "skipped",
]);
export type ExerciseExecutionStatus = z.infer<
  typeof exerciseExecutionStatusSchema
>;

export const setExecutionSchema = z.object({
  id: uuidSchema,
  exerciseExecutionId: uuidSchema,
  setTargetId: uuidSchema,
  order: z.number().int().min(1).max(50),
  status: setExecutionStatusSchema,
  prescribedReps: z.number().int().min(1).max(100).nullable(),
  prescribedLoadLabel: z.string().max(80).nullable(),
  actualReps: z.number().int().min(1).max(100).nullable(),
  actualLoadLabel: z.string().max(80).nullable(),
  completedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type SetExecution = z.infer<typeof setExecutionSchema>;

export const exerciseExecutionSchema = z.object({
  id: uuidSchema,
  workoutExecutionId: uuidSchema,
  exerciseId: uuidSchema,
  name: z.string().min(1).max(120),
  order: z.number().int().min(1).max(100),
  status: exerciseExecutionStatusSchema,
  sets: z.array(setExecutionSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type ExerciseExecution = z.infer<typeof exerciseExecutionSchema>;

export const workoutExecutionSchema = z.object({
  id: uuidSchema,
  assignmentId: uuidSchema,
  coachingRelationshipId: uuidSchema,
  planVersionId: uuidSchema,
  traineeUserId: uuidSchema,
  status: workoutExecutionStatusSchema,
  recordVersion: z.number().int().nonnegative(),
  startedAt: isoDateTimeSchema,
  pausedAt: isoDateTimeSchema.nullable(),
  completedAt: isoDateTimeSchema.nullable(),
  sessionRpe: z.number().min(1).max(10).nullable(),
  /**
   * Z14-31 (D-W14-34): the trainee's note on the finished workout (null when
   * none), set with the rating and editable for 48 h. The API always sends it
   * (REST reads, trainer reads and sync pull payloads); optional so older
   * fixtures parse.
   */
  sessionNote: z.string().nullable().optional(),
  requireSessionRpe: z.boolean(),
  /**
   * Who logged the entry (Z6-19, R1): `coach` entries are read-only to the
   * trainee ("Logged by your coach"). The API always sends it (REST reads and
   * sync pull payloads, D-W6-36); optional so older clients' fixtures parse.
   */
  loggedByRole: z.enum(["trainee", "coach"]).optional(),
  /** Set when a coach edited the entry ("Edited by your coach"). */
  lastEditedByRole: z.enum(["trainee", "coach"]).nullable().optional(),
  /**
   * Z14-7: only on a trainee write's response. `true` when the workout had
   * already been finished that way (a repeated finish, or a repeated skip),
   * so nothing was written and this is the stored execution. Absent otherwise.
   * A finish or skip that conflicts with how the workout was finished is
   * refused with 409 `WORKOUT_ALREADY_FINISHED` instead.
   */
  alreadyCompleted: z.boolean().optional(),
  /**
   * Z14-11 / D-W14-20: the instant the trainee's 48 h rating window closes
   * (`completedAt` + 48 h); null when the workout is not finished or was logged
   * by the coach. Present on trainee reads; the app never computes the rule.
   */
  feedbackEditableUntil: isoDateTimeSchema.nullable().optional(),
  exercises: z.array(exerciseExecutionSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type WorkoutExecution = z.infer<typeof workoutExecutionSchema>;

export const workoutExecutionSummarySchema = workoutExecutionSchema.omit({
  exercises: true,
});
export type WorkoutExecutionSummary = z.infer<
  typeof workoutExecutionSummarySchema
>;

export const workoutAssignmentSchema = z.object({
  id: uuidSchema,
  coachingRelationshipId: uuidSchema,
  planId: uuidSchema,
  planVersionId: uuidSchema,
  workoutDayId: uuidSchema,
  workoutDayName: z.string().min(1).max(120),
  localDate: localDateSchema,
  windowStartsAt: isoDateTimeSchema,
  windowEndsAt: isoDateTimeSchema,
  /** Derived for UI; Missed is never client-written. */
  status: workoutAssignmentStatusSchema,
  scheduleStatus: assignmentScheduleStatusSchema.default("scheduled"),
  supersededAt: isoDateTimeSchema.nullable().optional(),
  supersededByPlanVersionId: uuidSchema.nullable().optional(),
  workoutDay: workoutDaySchema,
  execution: workoutExecutionSummarySchema.nullable(),
  /**
   * The coach's setup asks for an effort rating to finish a workout. Sent with
   * the list the phone keeps, for one started with no connection (D-MFX1-42).
   */
  requireSessionRpe: z.boolean().optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type WorkoutAssignment = z.infer<typeof workoutAssignmentSchema>;

export const workoutAssignmentListResponseSchema = cursorPageSchema(
  workoutAssignmentSchema,
);
export type WorkoutAssignmentListResponse = z.infer<
  typeof workoutAssignmentListResponseSchema
>;

export const generateWorkoutAssignmentsRequestSchema = z.object({
  window: assignmentWindowModeSchema.optional(),
  fromDate: localDateSchema.optional(),
  toDate: localDateSchema.optional(),
});
export type GenerateWorkoutAssignmentsRequest = z.infer<
  typeof generateWorkoutAssignmentsRequestSchema
>;

export const generateWorkoutAssignmentsResponseSchema = z.object({
  created: z.number().int().nonnegative(),
  assignments: z.array(workoutAssignmentSchema),
});
export type GenerateWorkoutAssignmentsResponse = z.infer<
  typeof generateWorkoutAssignmentsResponseSchema
>;

export const completeSetRequestSchema = z.object({
  /** Omit or null to keep prescribed values (no re-entry). */
  actualReps: z.number().int().min(1).max(100).nullable().optional(),
  actualLoadLabel: z.string().trim().max(80).nullable().optional(),
  /**
   * Numeric load in kg (Z6-15, D-W6-21). When sent it wins over the label
   * and the stored label is formatted from it ("40 kg").
   */
  actualLoadKg: z
    .number()
    .min(0)
    .max(500)
    .refine((kg) => Math.abs(kg * 100 - Math.round(kg * 100)) < 1e-6, {
      message: "At most 2 decimals.",
    })
    .optional(),
});
export type CompleteSetRequest = z.infer<typeof completeSetRequestSchema>;

export const completeWorkoutRequestSchema = z.object({
  sessionRpe: z.number().min(1).max(10).nullable().optional(),
});
/** Z14-31 (D-W14-34): longest workout note, counted after trimming. */
export const WORKOUT_SESSION_NOTE_MAX_LENGTH = 500;

/**
 * A workout note as sent: trimmed, at most 500 characters (longer is refused,
 * never cut). An empty or whitespace-only note parses to `null` (clear it).
 */
export const workoutSessionNoteInputSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().max(WORKOUT_SESSION_NOTE_MAX_LENGTH))
  .transform((value) => (value === "" ? null : value));

/**
 * `PATCH /workouts/executions/:id/feedback` (trainee, Idempotency-Key): sets or
 * clears the session RPE and the note of the trainee's own finished workout for
 * 48 h after it finished (Z14-11, D-W14-20, Z14-31 / D-W14-34). `recordVersion`
 * is the version edited. An omitted `rpe` or `note` means "unchanged"; `null`
 * clears it (for the note, `""` and whitespace-only clear it too). At least one
 * of the two must be sent. The old `{ rpe, recordVersion }` body still works.
 */
export const traineeWorkoutFeedbackRequestSchema = z
  .object({
    rpe: z.number().int().min(1).max(10).nullable().optional(),
    note: workoutSessionNoteInputSchema.nullable().optional(),
    recordVersion: z.number().int().nonnegative(),
  })
  // Strict: any other key is refused, never silently dropped.
  .strict()
  .refine((body) => body.rpe !== undefined || body.note !== undefined, {
    message: "Send a rating or a note.",
  });
export type TraineeWorkoutFeedbackRequest = z.infer<
  typeof traineeWorkoutFeedbackRequestSchema
>;

export type CompleteWorkoutRequest = z.infer<typeof completeWorkoutRequestSchema>;

/**
 * Optional body for POST .../assignments/:id/start (Z7-20).
 * The whole body may be omitted; existing clients keep working.
 */
export const startWorkoutRequestSchema = z.object({
  /**
   * When the trainee started, for an offline or near-midnight submit.
   * Omitted: the server receive time is used.
   */
  clientLoggedAt: isoDateTimeSchema.optional(),
});
export type StartWorkoutRequest = z.infer<typeof startWorkoutRequestSchema>;

/**
 * Optional body for POST .../assignments/:id/skip (Z7-20).
 * The whole body may be omitted; existing clients keep working.
 */
export const skipWorkoutRequestSchema = z.object({
  /**
   * When the trainee skipped, for an offline or near-midnight submit.
   * Omitted: the server receive time is used, and today's skip rules apply.
   */
  clientLoggedAt: isoDateTimeSchema.optional(),
});
export type SkipWorkoutRequest = z.infer<typeof skipWorkoutRequestSchema>;

export const workoutAdherenceItemSchema = z.object({
  assignmentId: uuidSchema,
  localDate: localDateSchema,
  workoutDayName: z.string().min(1).max(120),
  status: workoutAssignmentStatusSchema,
  planVersionId: uuidSchema,
  startedAt: isoDateTimeSchema.nullable(),
  completedAt: isoDateTimeSchema.nullable(),
  sessionRpe: z.number().min(1).max(10).nullable(),
});
export type WorkoutAdherenceItem = z.infer<typeof workoutAdherenceItemSchema>;

export const workoutAdherenceResponseSchema = z.object({
  items: z.array(workoutAdherenceItemSchema),
  totals: z.object({
    assigned: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    modified: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    missed: z.number().int().nonnegative(),
    inProgress: z.number().int().nonnegative(),
  }),
});
export type WorkoutAdherenceResponse = z.infer<
  typeof workoutAdherenceResponseSchema
>;
