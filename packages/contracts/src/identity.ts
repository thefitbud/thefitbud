import { z } from "zod";

/** Product roles supported in the MVP. */
export const roleSchema = z.enum(["trainer", "trainee"]);
export type Role = z.infer<typeof roleSchema>;

/** Surfaces that may select a role. */
export const surfaceSchema = z.enum(["trainer_web", "mobile"]);
export type Surface = z.infer<typeof surfaceSchema>;

/** `archived`: deleted by the user, kept for 6 months, reactivated by signing in (Z6-14, D-W6-7). */
export const accountStateSchema = z.enum(["active", "disabled", "archived"]);
export type AccountState = z.infer<typeof accountStateSchema>;

export const uuidSchema = z.string().uuid();

export const isoDateTimeSchema = z.string().datetime({ offset: true });

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1),
    details: z.record(z.unknown()).optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

export const apiDataEnvelopeSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    data: dataSchema,
  });

export const cursorPageSchema = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    nextCursor: z.string().nullable(),
  });

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("fitbud-api"),
  /**
   * Git commit the deployed Worker was built from (the deploy script's `SENTRY_RELEASE`
   * var), or `null` when the deploy passed none (local dev, tests). The nightly QA run
   * records it, so a report says which API commit it tested.
   */
  // Tolerant on read: the mobile reachability probe parses /health, so an API deployed
  // before this field existed (no `release`), or a value in another format, must read
  // as `null`, never fail the probe and leave the app thinking it is offline.
  release: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/)
    .nullable()
    .optional()
    .catch(null)
    .transform((value) => value ?? null),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** One document in one version, as shown to the person who agreed. */
export const legalAgreementRefSchema = z.object({
  document: z.string().min(1).max(40),
  version: z.string().min(1).max(40),
});
export type LegalAgreementRef = z.infer<typeof legalAgreementRefSchema>;

/**
 * A document this person must agree to before they go on. `title` and `path`
 * come with it, so an older app can still show a document it does not know.
 */
export const legalAgreementDueSchema = legalAgreementRefSchema.extend({
  role: roleSchema,
  title: z.string().min(1),
  /** Path of the public page, for example `/terms/trainer`. */
  path: z.string().startsWith("/"),
  /** They agreed to an earlier version of this document. */
  changed: z.boolean(),
});
export type LegalAgreementDue = z.infer<typeof legalAgreementDueSchema>;

export const agreeToLegalRequestSchema = z.object({
  role: roleSchema,
  /** The documents that were on screen, with the versions that were shown. */
  agreements: z.array(legalAgreementRefSchema).min(1).max(20),
});
export type AgreeToLegalRequest = z.infer<typeof agreeToLegalRequestSchema>;

export const agreeToLegalResponseSchema = z.object({
  /** What is still open, for every role of the account. */
  agreementsDue: z.array(legalAgreementDueSchema),
});
export type AgreeToLegalResponse = z.infer<typeof agreeToLegalResponseSchema>;

export const meResponseSchema = z.object({
  userId: uuidSchema,
  firebaseUid: z.string().min(1),
  accountState: accountStateSchema,
  timezone: z.string().min(1),
  email: z.string().email().nullable().optional(),
  permittedRoles: z.array(roleSchema).min(1),
  selectedRole: roleSchema.nullable(),
  surface: surfaceSchema,
  trainerProfileId: uuidSchema.nullable(),
  traineeProfileId: uuidSchema.nullable(),
  trainerProfile: z
    .object({
      // Empty string is valid for first-run trainers (TW-02) before welcome save.
      displayName: z.string().max(120),
      whatsappE164: z.string().nullable(),
    })
    .nullable()
    .optional(),
  /** Legal documents still to agree to, for every role. Missing on an older API. */
  agreementsDue: z.array(legalAgreementDueSchema).optional(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const createWebSessionRequestSchema = z.object({
  idToken: z.string().min(1),
  timezone: z.string().min(1).optional(),
});
export type CreateWebSessionRequest = z.infer<typeof createWebSessionRequestSchema>;

export const createWebSessionResponseSchema = z.object({
  userId: uuidSchema,
  expiresAt: isoDateTimeSchema,
});
export type CreateWebSessionResponse = z.infer<typeof createWebSessionResponseSchema>;

export const selectRoleRequestSchema = z.object({
  role: roleSchema,
});
export type SelectRoleRequest = z.infer<typeof selectRoleRequestSchema>;
