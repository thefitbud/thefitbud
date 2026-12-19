import { z } from "zod";
import { isoDateTimeSchema, uuidSchema } from "./identity.js";

/**
 * One planned or logged set value, as the trainee sees it: the reps and the
 * load label ("12 kg"). Either side may be null when the plan or the log left
 * it out (a bodyweight set has no load).
 */
export const activitySetValueSchema = z.object({
  reps: z.number().int().nullable(),
  load: z.string().nullable(),
});
export type ActivitySetValue = z.infer<typeof activitySetValueSchema>;

/**
 * On a `workout_set_changed` event (a finished set whose logged reps or load
 * differ from the assigned target): the target next to what was logged, and the
 * workout it belongs to, so the trainer can open the session. Derived from the
 * set record on read; nothing extra is stored.
 */
export const activitySetChangeSchema = z.object({
  workoutExecutionId: uuidSchema,
  /** The set record itself; optional feedback is anchored to it (note `subjectId`). */
  setExecutionId: uuidSchema,
  /** The assigned session, so the trainer can open it (the Activity panel keys on it). */
  assignmentId: uuidSchema,
  /** The session's workout day in the plan; "Adjust plan" opens the draft on it. */
  workoutDayId: uuidSchema,
  /** Local date of the session, in the client's timezone, for date headings. */
  localDate: z.string(),
  exerciseName: z.string(),
  setOrder: z.number().int(),
  planned: activitySetValueSchema,
  logged: activitySetValueSchema,
});
export type ActivitySetChange = z.infer<typeof activitySetChangeSchema>;

/**
 * On `workout_skipped`, `workout_missed` and `workout_note` events: the session
 * they are about, so the trainer can open it. `note` is the client's own note
 * (only on `workout_note`); the summary never carries it.
 */
export const activityWorkoutRefSchema = z.object({
  assignmentId: uuidSchema,
  workoutDayId: uuidSchema,
  localDate: z.string(),
  workoutName: z.string(),
  note: z.string().nullable().optional(),
});
export type ActivityWorkoutRef = z.infer<typeof activityWorkoutRefSchema>;

/** On `meal_changed` events: the meal the client logged differently or skipped. */
export const activityMealRefSchema = z.object({
  assignmentId: uuidSchema,
  mealName: z.string(),
  localDate: z.string(),
  outcome: z.enum(["modified", "skipped"]),
});
export type ActivityMealRef = z.infer<typeof activityMealRefSchema>;

export const activityFeedEventSchema = z.object({
  id: z.string(),
  relationshipId: uuidSchema,
  traineeDisplayName: z.string().nullable(),
  type: z.string(),
  subtype: z.string().nullable(),
  occurredAt: isoDateTimeSchema,
  traineeLocalTime: z.string().nullable(),
  summary: z.string(),
  kcal: z.number().int().nullable().optional(),
  link: z.string().nullable().optional(),
  /**
   * Z14-11 / D-W14-23: on a client's own edit or removal of a meal log
   * (`type` `client_edited` or `client_removed`), the meal entry it is about,
   * its day and the entry's previous kcal, so the trainer surfaces can open the
   * meal and show "Edited"/"Removed" without a new endpoint.
   */
  entryId: uuidSchema.nullable().optional(),
  mealDate: z.string().nullable().optional(),
  previousKcal: z.number().int().nullable().optional(),
  /**
   * Z14-33: on the same meal edit/removal events only. `previousAteOut` is true
   * when the entry's previous deviation kind was `restaurant`; `unread` is true
   * while the trainer's inbox row for this entry is unread, and `notificationId`
   * (that row's id, only while unread) lets the app mark it read.
   */
  previousAteOut: z.boolean().optional(),
  unread: z.boolean().optional(),
  notificationId: uuidSchema.optional(),
  /** Only on `workout_set_changed` events. */
  setChange: activitySetChangeSchema.optional(),
  /** Only on `workout_skipped`, `workout_missed` and `workout_note` events. */
  workout: activityWorkoutRefSchema.optional(),
  /** Only on `meal_changed` events. */
  meal: activityMealRefSchema.optional(),
});
export type ActivityFeedEvent = z.infer<typeof activityFeedEventSchema>;
export const activityFeedResponseSchema = z.object({
  events: z.array(activityFeedEventSchema),
  nextCursor: z.string().nullable(),
});
