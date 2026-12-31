import {
  operation,
  cursorParameter,
  limitParameter,
} from "../openapi/document";
import { and, desc, eq, lt, or } from "drizzle-orm";
import { Hono } from "hono";
import {
  acceptInvitationRequestSchema,
  acceptInvitationResponseSchema,
  createInvitationRequestSchema,
  createInvitationResponseSchema,
  invitationListResponseSchema,
  invitationPreviewResponseSchema,
  invitationSchema,
  type AcceptInvitationRequest,
} from "@fitbud/contracts";
import { normalizeWhatsappE164 } from "@fitbud/core";
import { createDb, type Db } from "../db/client";
import {
  clientInvitations,
  coachingRelationships,
  users,
} from "../db/schema";
import {
  createIdentityRequestCache,
  ensureRoleAndProfile,
  findOrCreateUserFromFirebase,
  loadActorByUserId,
} from "../auth/identity";
import { verifyFirebaseIdToken } from "../auth/firebase";
import { isArchivedAccount } from "../domain/account-deletion";
import { recordAgreements } from "../domain/legal-agreements";
import {
  deriveOnboardingStatusForRelationships,
  onboardingStatusForRelationship,
  relationshipForInvitation,
  relationshipIdByInvitation,
} from "../domain/client-status";
import { versionIdForNewInvitation } from "../domain/onboarding-forms";
import { ALREADY_COACHED, hasAnotherActiveCoach } from "../domain/relationship-lifecycle";
import {
  mapInvitation,
  mapRelationship,
  normalizeEmail,
} from "../domain/mappers";
import { inviteEmailBody, inviteEmailSubject } from "../emails/invite.js";
import { isEmailDeliveryFailure, sendSystemEmail } from "../lib/email.js";
import { writeStructuredLog } from "../lib/log.js";
import { trainerProfiles, userIdentities } from "../db/schema";
import { verifyPurposeProof } from "../auth/proof.js";
import {
  hashPassword,
  passwordRequirementMessage,
  validatePasswordPlaintext,
} from "../auth/password.js";
import { identifierHash } from "../auth/identifiers.js";
import {
  authTokenErrorStatus,
  mintAuthToken,
  sessionTokenFields,
} from "../auth/custom-token.js";
import { acceptInvitationWithTokenResponseSchema } from "@fitbud/contracts";
import { buildPage, decodeCursor } from "../lib/cursor";
import {
  addDaysIso,
  createId,
  createSessionToken,
  nowIso,
  sha256Hex,
} from "../lib/crypto";
import { fail, ok } from "../lib/envelope";
import { invitePublicUrl } from "../lib/public-app-url";
import {
  findIdempotencyRecord,
  saveIdempotencyRecord,
} from "../lib/idempotency";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth";
import type { Env, Variables } from "../types";

const INVITE_CREATE_OPERATION = "invitation.create";
const DEFAULT_INVITE_DAYS = 14;

/**
 * Byte-identical to the checks in `routes/auth.ts` and `routes/notifications.ts`,
 * which are the other two paths that write `users.timezone`. Kept local because
 * neither of those files exports it and neither is this task's to change; the
 * right home is one shared helper (see this PR's follow-up note).
 */
function isValidIanaTimezone(zone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export const invitationRoutes = new Hono<{
  Bindings: Env;
  Variables: Variables;
}>();

invitationRoutes.post(
  "/",
  operation({
    tag: "Invitations",
    summary: "Invitations operation for POST /invitations.",
    description: "Invitations operation for POST /invitations.",
    roles: ["trainer"],
    idempotency: true,
    body: createInvitationRequestSchema,
    response: createInvitationResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const body = await c.req.json().catch(() => null);
    const parsed = createInvitationRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid invitation request.", {
        issues: parsed.error.issues,
      });
    }

    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    if (!idempotencyKey) {
      return fail(
        c,
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Idempotency-Key header is required to create an invitation.",
      );
    }

    let recipientWhatsappE164: string | null = null;
    if (parsed.data.recipientWhatsapp) {
      recipientWhatsappE164 = normalizeWhatsappE164(
        parsed.data.recipientWhatsapp,
      );
      if (!recipientWhatsappE164) {
        return fail(
          c,
          400,
          "INVALID_REQUEST",
          "WhatsApp number is not a valid phone number.",
        );
      }
    }

    const fingerprint = await sha256Hex(
      JSON.stringify({
        recipientEmail: normalizeEmail(parsed.data.recipientEmail),
        recipientDisplayName: parsed.data.recipientDisplayName ?? null,
        recipientWhatsappE164,
        expiresInDays: parsed.data.expiresInDays ?? DEFAULT_INVITE_DAYS,
        onboardingFormTemplateId: parsed.data.onboardingFormTemplateId ?? null,
      }),
    );

    const db = createDb(c.env.DB);
    const existing = await findIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: INVITE_CREATE_OPERATION,
      idempotencyKey,
    });
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        return fail(
          c,
          409,
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency key was reused with a different request payload.",
        );
      }
      return c.json(JSON.parse(existing.responseBody), existing.responseStatus as 200);
    }

    const pinned = await versionIdForNewInvitation(
      db,
      actor.userId,
      parsed.data.onboardingFormTemplateId,
    );
    if (!pinned.ok) {
      if (pinned.code === "TEMPLATE_NOT_FOUND") {
        return fail(
          c,
          404,
          "TEMPLATE_NOT_FOUND",
          "Onboarding form template not found.",
        );
      }
      return fail(
        c,
        500,
        "ONBOARDING_FORM_MISSING",
        "No onboarding form is available.",
      );
    }

    const recipientEmail = normalizeEmail(parsed.data.recipientEmail);

    const [pendingSameEmail] = await db
      .select()
      .from(clientInvitations)
      .where(
        and(
          eq(clientInvitations.trainerUserId, actor.userId),
          eq(clientInvitations.recipientEmail, recipientEmail),
          eq(clientInvitations.status, "pending"),
        ),
      )
      .limit(1);
    if (pendingSameEmail) {
      return fail(
        c,
        409,
        "INVITE_PENDING",
        "A pending invite already exists for this email.",
        { invitationId: pendingSameEmail.id },
      );
    }

    // An archived account cannot be invited (Z6-14, D-W6-31). The message says
    // no more than that; it does not reveal that the account exists or why.
    if (await isArchivedAccount(db, { emailNorm: recipientEmail })) {
      return fail(
        c,
        409,
        "RECIPIENT_UNAVAILABLE",
        "This person can't be invited right now.",
      );
    }

    const [endedIdentity] = await db
      .select({
        relationshipId: coachingRelationships.id,
      })
      .from(coachingRelationships)
      .innerJoin(
        userIdentities,
        eq(userIdentities.userId, coachingRelationships.traineeUserId),
      )
      .where(
        and(
          eq(coachingRelationships.trainerUserId, actor.userId),
          eq(coachingRelationships.status, "ended"),
          eq(userIdentities.emailNorm, recipientEmail),
        ),
      )
      .limit(1);
    if (endedIdentity) {
      return fail(
        c,
        409,
        "CLIENT_ENDED",
        "This client coached with you before. Reactivate instead.",
        { relationshipId: endedIdentity.relationshipId },
      );
    }

    const token = createSessionToken();
    const tokenHash = await sha256Hex(token);
    const timestamp = nowIso();
    const expiresAt = addDaysIso(
      parsed.data.expiresInDays ?? DEFAULT_INVITE_DAYS,
    );
    const invitationId = createId();

    await db.insert(clientInvitations).values({
      id: invitationId,
      trainerUserId: actor.userId,
      recipientEmail,
      recipientDisplayName: parsed.data.recipientDisplayName ?? null,
      recipientWhatsappE164,
      tokenHash,
      status: "pending",
      expiresAt,
      acceptedUserId: null,
      onboardingFormTemplateVersionId: pinned.versionId,
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    const rows = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, invitationId))
      .limit(1);
    const row = rows[0]!;
    const inviteUrl = invitePublicUrl(c.env, token);
    const [trainerProfile] = await db
      .select()
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, actor.userId))
      .limit(1);
    const trainerName = trainerProfile?.displayName || "Your coach";
    let emailSentAt: string | null = null;
    if (parsed.data.sendEmail) {
      // The invitation already exists: if the email fails, still return it with
      // its link (emailSentAt stays null) so the trainer can share it, instead of
      // an error that strands it behind INVITE_PENDING.
      try {
        await sendSystemEmail(c.env, db, {
          to: recipientEmail,
          template: "invite",
          subject: inviteEmailSubject(trainerName),
          text: inviteEmailBody(inviteUrl, trainerName),
        });
        emailSentAt = timestamp;
      } catch (err) {
        if (!isEmailDeliveryFailure(err)) throw err;
        writeStructuredLog({
          level: "warn",
          message: "Email send failed",
          requestId: c.get("requestId"),
          operation: "invitations.create",
          errorName: err.name,
          errorCode: err.code,
        });
      }
      if (emailSentAt) {
        await db
          .update(clientInvitations)
          .set({ emailSentAt, updatedAt: timestamp })
          .where(eq(clientInvitations.id, invitationId));
      }
    }
    const data = createInvitationResponseSchema.parse({
      ...mapInvitation({ ...row, emailSentAt }),
      token,
      inviteUrl,
    });
    const responseBody = { data };

    await saveIdempotencyRecord(db, {
      actorUserId: actor.userId,
      operation: INVITE_CREATE_OPERATION,
      idempotencyKey,
      requestFingerprint: fingerprint,
      responseStatus: 200,
      responseBody,
      expiresAt: addDaysIso(7),
    });

    return ok(c, data);
  },
);

invitationRoutes.get(
  "/",
  operation({
    tag: "Invitations",
    summary: "Invitations operation for GET /invitations.",
    description: "Invitations operation for GET /invitations.",
    roles: ["trainer"],
    parameters: [
      limitParameter({ defaultValue: 20, maximum: 1 }),
      cursorParameter(),
    ],
    response: invitationListResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const limitRaw = Number(c.req.query("limit") ?? "20");
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 50)
      : 20;
    const cursor = c.req.query("cursor");
    const decoded = cursor ? decodeCursor(cursor) : null;
    if (cursor && !decoded) {
      return fail(c, 400, "INVALID_CURSOR", "Cursor is invalid.");
    }

    const db = createDb(c.env.DB);
    const conditions = [eq(clientInvitations.trainerUserId, actor.userId)];
    if (decoded) {
      conditions.push(
        or(
          lt(clientInvitations.createdAt, decoded.k),
          and(
            eq(clientInvitations.createdAt, decoded.k),
            lt(clientInvitations.id, decoded.id),
          ),
        )!,
      );
    }

    const rows = await db
      .select()
      .from(clientInvitations)
      .where(and(...conditions))
      .orderBy(desc(clientInvitations.createdAt), desc(clientInvitations.id))
      .limit(limit + 1);

    const page = buildPage(rows, limit, (item) => item.createdAt);
    const linked = await relationshipIdByInvitation(
      db,
      page.items.map((row) => row.id),
    );
    const linkedRows = [...linked.values()];
    const statuses = await deriveOnboardingStatusForRelationships(db, linkedRows);
    const items = page.items.map((row) => {
      const relationship = linked.get(row.id);
      const onboardingStatus = relationship
        ? statuses.get(relationship.id)
        : undefined;
      return mapInvitation(
        row,
        relationship && onboardingStatus
          ? {
              coachingRelationshipId: relationship.id,
              onboardingStatus,
            }
          : null,
      );
    });
    return ok(
      c,
      invitationListResponseSchema.parse({
        items,
        nextCursor: page.nextCursor,
      }),
    );
  },
);

invitationRoutes.get(
  "/preview",
  operation({
    tag: "Invitations",
    summary: "Public invitation preview",
    description: "Returns trainer display name and invitation status for a token.",
    security: "public",
    response: invitationPreviewResponseSchema,
  }),
  async (c) => {
    const token = c.req.query("token")?.trim();
    if (!token) {
      return fail(c, 400, "INVALID_REQUEST", "token query parameter is required.");
    }
    const db = createDb(c.env.DB);
    const tokenHash = await sha256Hex(token);
    const [invitation] = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.tokenHash, tokenHash))
      .limit(1);
    if (!invitation) {
      return fail(c, 404, "INVITATION_NOT_FOUND", "Invitation not found.");
    }
    const timestamp = nowIso();
    let status = invitation.status;
    if (status === "pending" && invitation.expiresAt <= timestamp) {
      status = "expired";
    }
    const [trainer] = await db
      .select()
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, invitation.trainerUserId))
      .limit(1);
    return ok(
      c,
      invitationPreviewResponseSchema.parse({
        trainerDisplayName: trainer?.displayName || "Coach",
        status,
      }),
    );
  },
);

invitationRoutes.post(
  "/:invitationId/reissue",
  operation({
    tag: "Invitations",
    summary: "Reissue invitation",
    description: "Revokes the prior invite and returns a new token and URL.",
    roles: ["trainer"],
    response: createInvitationResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const invitationId = c.req.param("invitationId");
    const db = createDb(c.env.DB);
    const [existing] = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, invitationId))
      .limit(1);
    if (!existing || existing.trainerUserId !== actor.userId) {
      return fail(c, 404, "INVITATION_NOT_FOUND", "Invitation not found.");
    }
    const timestamp = nowIso();
    await db
      .update(clientInvitations)
      .set({ status: "revoked", revokedAt: timestamp, updatedAt: timestamp })
      .where(eq(clientInvitations.id, invitationId));
    const token = createSessionToken();
    const tokenHash = await sha256Hex(token);
    const newId = createId();
    const expiresAt = addDaysIso(DEFAULT_INVITE_DAYS);
    await db.insert(clientInvitations).values({
      id: newId,
      trainerUserId: actor.userId,
      recipientEmail: existing.recipientEmail,
      recipientDisplayName: existing.recipientDisplayName,
      recipientWhatsappE164: existing.recipientWhatsappE164,
      tokenHash,
      status: "pending",
      expiresAt,
      acceptedUserId: null,
      onboardingFormTemplateVersionId: existing.onboardingFormTemplateVersionId,
      reissuedFromId: invitationId,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const [row] = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, newId))
      .limit(1);
    const inviteUrl = invitePublicUrl(c.env, token);
    return ok(
      c,
      createInvitationResponseSchema.parse({
        ...mapInvitation(row!),
        token,
        inviteUrl,
      }),
    );
  },
);

invitationRoutes.post(
  "/:invitationId/revoke",
  operation({
    tag: "Invitations",
    summary: "Revoke invitation",
    description: "Marks a pending invitation as revoked.",
    roles: ["trainer"],
    response: invitationSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const invitationId = c.req.param("invitationId");
    const db = createDb(c.env.DB);
    const [row] = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, invitationId))
      .limit(1);
    if (!row || row.trainerUserId !== actor.userId) {
      return fail(c, 404, "INVITATION_NOT_FOUND", "Invitation not found.");
    }
    const timestamp = nowIso();
    await db
      .update(clientInvitations)
      .set({ status: "revoked", revokedAt: timestamp, updatedAt: timestamp })
      .where(eq(clientInvitations.id, invitationId));
    const [updated] = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, invitationId))
      .limit(1);
    return ok(c, invitationSchema.parse(mapInvitation(updated!)));
  },
);

invitationRoutes.get(
  "/:invitationId",
  operation({
    tag: "Invitations",
    summary: "Invitations operation for GET /invitations/:invitationId.",
    description: "Invitations operation for GET /invitations/:invitationId.",
    roles: ["trainer"],
    response: invitationSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainer"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }

    const invitationId = c.req.param("invitationId");
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, invitationId))
      .limit(1);
    const row = rows[0];
    if (!row || row.trainerUserId !== actor.userId) {
      return fail(c, 404, "INVITATION_NOT_FOUND", "Invitation not found.");
    }

    const relationship = await relationshipForInvitation(db, row.id);
    const onboardingStatus = relationship
      ? await onboardingStatusForRelationship(db, relationship)
      : null;

    return ok(
      c,
      invitationSchema.parse(
        mapInvitation(
          row,
          relationship && onboardingStatus
            ? {
                coachingRelationshipId: relationship.id,
                onboardingStatus,
              }
            : null,
        ),
      ),
    );
  },
);

/** Static 409 when either side of an invitation is an archived account (Z6-14). */
function invitationUnavailable(c: Parameters<typeof fail>[0]) {
  return fail(
    c,
    409,
    "INVITATION_UNAVAILABLE",
    "This invitation can't be accepted right now.",
  );
}

/**
 * Records what the client agreed to on the invite screen. An invitation is
 * never refused over it: whatever is missing or out of date stays open in
 * `GET /me`, and the app asks for it next (docs/tasks/AGREE).
 */
async function recordClientAgreements(
  db: Db,
  userId: string,
  agreements: AcceptInvitationRequest["agreements"],
): Promise<void> {
  await recordAgreements(db, {
    userId,
    role: "trainee",
    surface: "mobile",
    agreements: agreements ?? [],
  });
}

/**
 * Accept an invitation. Creates/links the FitBud user from the Firebase bearer
 * token when the trainee does not yet exist.
 */
invitationRoutes.post("/accept", 
  operation({
    tag: "Invitations",
    summary: "Accepts an invitation with a Firebase bearer token and links or creates the trainee.",
    description: "Accepts an invitation with a Firebase bearer token and links or creates the trainee.",
    security: "bearer",
    body: acceptInvitationRequestSchema,
    response: acceptInvitationResponseSchema,
  }),
  async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = acceptInvitationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(c, 400, "INVALID_REQUEST", "Invalid accept invitation request.", {
      issues: parsed.error.issues,
    });
  }

  // `users.timezone` is `NOT NULL DEFAULT 'UTC'` and every reminder decision is
  // derived in it, so an unresolvable zone makes a trainee's reminders
  // undecidable. The two other write paths (`PUT /me/trainer-profile`,
  // `PUT /notifications/preferences`) already check this; this one wrote the
  // request value straight through, and `timezone` is only `z.string().min(1)
  // .max(64)` in the contract. Checked here, before all four reads of it below.
  if (
    parsed.data.timezone !== undefined &&
    !isValidIanaTimezone(parsed.data.timezone)
  ) {
    return fail(c, 400, "INVALID_TIMEZONE", "Timezone is not a valid IANA zone.");
  }

  const db = createDb(c.env.DB);
  const tokenHash = await sha256Hex(parsed.data.token);
  const invitations = await db
    .select()
    .from(clientInvitations)
    .where(eq(clientInvitations.tokenHash, tokenHash))
    .limit(1);
  const invitation = invitations[0];
  if (!invitation) {
    return fail(c, 404, "INVITATION_NOT_FOUND", "Invitation not found.");
  }

  const timestamp = nowIso();

  if (invitation.status === "revoked") {
    return fail(c, 410, "INVITATION_REVOKED", "Invitation has been revoked.");
  }

  if (invitation.status === "expired") {
    return fail(c, 409, "INVITATION_EXPIRED", "Invitation has expired.");
  }

  if (
    invitation.status === "pending" &&
    parsed.data.password &&
    parsed.data.otpProof
  ) {
    if (invitation.expiresAt <= timestamp) {
      await db
        .update(clientInvitations)
        .set({ status: "expired", updatedAt: timestamp })
        .where(eq(clientInvitations.id, invitation.id));
      return fail(c, 409, "INVITATION_EXPIRED", "Invitation has expired.");
    }
    const violation = validatePasswordPlaintext(parsed.data.password);
    if (violation) {
      return fail(c, 400, violation, passwordRequirementMessage(violation));
    }
    const secret = c.env.MEDIA_SIGNING_SECRET ?? "fitbud-local-proof-secret";
    const verified = await verifyPurposeProof(secret, parsed.data.otpProof, "invite");
    if (!verified) {
      return fail(c, 401, "OTP_PROOF_INVALID", "Invite verification failed.");
    }
    const emailHash = await identifierHash(invitation.recipientEmail.toLowerCase());
    if (emailHash !== verified.identifierHash) {
      return fail(c, 401, "OTP_PROOF_INVALID", "Invite verification failed.");
    }
    if (
      (await isArchivedAccount(db, {
        emailNorm: invitation.recipientEmail.toLowerCase(),
      })) ||
      (await isArchivedAccount(db, { userId: invitation.trainerUserId }))
    ) {
      return invitationUnavailable(c);
    }
    const firebaseUid = `invite-${invitation.id}`;
    // One email, one account: the person signs in and accepts there, so their
    // password is never replaced here. An earlier try of this same invite that
    // stopped halfway is not another account, and may finish.
    const [account] = await db
      .select({ userId: users.id, firebaseUid: users.firebaseUid })
      .from(userIdentities)
      .innerJoin(users, eq(users.id, userIdentities.userId))
      .where(eq(userIdentities.emailNorm, invitation.recipientEmail.toLowerCase()))
      .limit(1);
    if (account && account.firebaseUid !== firebaseUid) {
      return fail(
        c,
        409,
        "ACCOUNT_EXISTS",
        "This email already has a FitBud account. Sign in to join your coach.",
      );
    }
    // They may have signed in after that try and joined someone else.
    if (
      account &&
      (await hasAnotherActiveCoach(db, {
        traineeUserId: account.userId,
        trainerUserId: invitation.trainerUserId,
      }))
    ) {
      return fail(c, 409, ALREADY_COACHED.code, ALREADY_COACHED.message);
    }
    // One number, one account: without this the insert below fails as a 500
    // the client can never get past. Asked only once the email is proven.
    if (parsed.data.mobileE164) {
      const [holder] = await db
        .select({ emailNorm: userIdentities.emailNorm })
        .from(userIdentities)
        .where(eq(userIdentities.mobileE164, parsed.data.mobileE164))
        .limit(1);
      if (holder && holder.emailNorm !== invitation.recipientEmail.toLowerCase()) {
        return fail(
          c,
          409,
          "MOBILE_IN_USE",
          "Another FitBud account already uses this mobile number.",
        );
      }
    }
    const identity = { uid: firebaseUid, email: invitation.recipientEmail };
    const { userId } = await findOrCreateUserFromFirebase(
      db,
      identity,
      parsed.data.timezone ?? "UTC",
    );
    const passwordHash = await hashPassword(parsed.data.password);
    await db
      .insert(userIdentities)
      .values({
        userId,
        email: invitation.recipientEmail,
        emailNorm: invitation.recipientEmail.toLowerCase(),
        mobileE164: parsed.data.mobileE164 ?? null,
        passwordHash,
        passwordUpdatedAt: timestamp,
        failedLoginCount: 0,
        lockedUntil: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .onConflictDoUpdate({
        target: userIdentities.userId,
        set: {
          passwordHash,
          passwordUpdatedAt: timestamp,
          updatedAt: timestamp,
        },
      });
    const displayName =
      parsed.data.displayName ?? invitation.recipientDisplayName ?? "Trainee";
    await ensureRoleAndProfile(db, {
      userId,
      role: "trainee",
      displayName,
    });
    await recordClientAgreements(db, userId, parsed.data.agreements);
    const relationshipId = createId();
    await db.insert(coachingRelationships).values({
      id: relationshipId,
      trainerUserId: invitation.trainerUserId,
      traineeUserId: userId,
      status: "active",
      invitationId: invitation.id,
      startedAt: timestamp,
      endedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    await db
      .update(clientInvitations)
      .set({
        status: "accepted",
        acceptedUserId: userId,
        updatedAt: timestamp,
      })
      .where(eq(clientInvitations.id, invitation.id));
    const token = await mintAuthToken(c.env, {
      firebaseUid,
      email: invitation.recipientEmail,
    });
    if ("error" in token) {
      return fail(
        c,
        authTokenErrorStatus(token.error),
        token.error,
        token.error === "AUTH_EXCHANGE_FAILED"
          ? "Sign-in could not be completed. Try again."
          : "Authentication provider is not configured.",
      );
    }
    return ok(
      c,
      acceptInvitationWithTokenResponseSchema.parse({
        ...sessionTokenFields(token),
        userId,
        relationshipId,
      }),
    );
  }

  const acceptedRelationship =
    invitation.status === "accepted"
      ? await relationshipForInvitation(db, invitation.id)
      : null;

  const authHeader = c.req.header("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return fail(c, 401, "UNAUTHENTICATED", "Bearer token required to accept an invitation.");
  }

  const idToken = authHeader.slice("Bearer ".length).trim();
  const identity = await verifyFirebaseIdToken(idToken, {
    projectId: c.env.FIREBASE_PROJECT_ID,
    authMode: c.env.AUTH_MODE === "firebase" ? "firebase" : "test",
  });
  if (!identity) {
    return fail(c, 401, "INVALID_TOKEN", "Firebase identity token was rejected.");
  }

  // This route checks the bearer itself (no auth middleware), so it refuses an
  // archived account here, and an invitation from an archived trainer (D-W6-31).
  if (
    (await isArchivedAccount(db, { firebaseUid: identity.uid })) ||
    (await isArchivedAccount(db, { userId: invitation.trainerUserId }))
  ) {
    return invitationUnavailable(c);
  }

  if (invitation.status === "accepted" && acceptedRelationship) {
    const { userId } = await findOrCreateUserFromFirebase(
      db,
      identity,
      parsed.data.timezone ?? "UTC",
    );
    if (invitation.acceptedUserId && invitation.acceptedUserId !== userId) {
      return fail(
        c,
        409,
        "INVITATION_ALREADY_ACCEPTED",
        "Invitation was already accepted by another user.",
      );
    }
    await recordClientAgreements(db, userId, parsed.data.agreements);
    const onboardingStatus = await onboardingStatusForRelationship(
      db,
      acceptedRelationship,
    );
    return ok(
      c,
      acceptInvitationResponseSchema.parse({
        invitation: mapInvitation(invitation, {
          coachingRelationshipId: acceptedRelationship.id,
          onboardingStatus,
        }),
        relationship: mapRelationship(acceptedRelationship, onboardingStatus),
      }),
    );
  }

  if (invitation.status !== "pending") {
    return fail(
      c,
      409,
      "INVITATION_NOT_ACCEPTABLE",
      "Invitation is not in an acceptable state.",
      { status: invitation.status },
    );
  }

  if (invitation.expiresAt <= timestamp) {
    await db
      .update(clientInvitations)
      .set({ status: "expired", updatedAt: timestamp })
      .where(eq(clientInvitations.id, invitation.id));
    return fail(c, 409, "INVITATION_EXPIRED", "Invitation has expired.");
  }

  const { userId } = await findOrCreateUserFromFirebase(
    db,
    identity,
    parsed.data.timezone ?? "UTC",
  );

  if (userId === invitation.trainerUserId) {
    return fail(
      c,
      400,
      "INVALID_ACCEPTANCE",
      "A trainer cannot accept their own invitation.",
    );
  }

  // Before anything of theirs is written, so the invite still works afterwards.
  if (
    await hasAnotherActiveCoach(db, {
      traineeUserId: userId,
      trainerUserId: invitation.trainerUserId,
    })
  ) {
    return fail(c, 409, ALREADY_COACHED.code, ALREADY_COACHED.message);
  }

  const displayName =
    parsed.data.displayName ??
    invitation.recipientDisplayName ??
    identity.email?.split("@")[0] ??
    "Trainee";

  const identityCache = createIdentityRequestCache();
  await ensureRoleAndProfile(
    db,
    {
      userId,
      role: "trainee",
      displayName,
    },
    identityCache,
  );
  await recordClientAgreements(db, userId, parsed.data.agreements);

  if (parsed.data.timezone) {
    await db
      .update(users)
      .set({ timezone: parsed.data.timezone, updatedAt: timestamp })
      .where(eq(users.id, userId));
  }

  const existingRelationship = await db
    .select()
    .from(coachingRelationships)
    .where(
      and(
        eq(coachingRelationships.trainerUserId, invitation.trainerUserId),
        eq(coachingRelationships.traineeUserId, userId),
      ),
    )
    .limit(1);

  let relationship = existingRelationship[0];
  if (!relationship) {
    const relationshipId = createId();
    await db.insert(coachingRelationships).values({
      id: relationshipId,
      trainerUserId: invitation.trainerUserId,
      traineeUserId: userId,
      status: "active",
      invitationId: invitation.id,
      startedAt: timestamp,
      endedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const created = await db
      .select()
      .from(coachingRelationships)
      .where(eq(coachingRelationships.id, relationshipId))
      .limit(1);
    relationship = created[0]!;
  }

  await db
    .update(clientInvitations)
    .set({
      status: "accepted",
      acceptedUserId: userId,
      updatedAt: timestamp,
    })
    .where(eq(clientInvitations.id, invitation.id));

  const updatedInvitation = (
    await db
      .select()
      .from(clientInvitations)
      .where(eq(clientInvitations.id, invitation.id))
      .limit(1)
  )[0]!;

  // Load actor so subsequent bearer calls succeed for this Firebase UID.
  await loadActorByUserId(
    db,
    {
      userId,
      surface: "mobile",
      authMethod: "bearer",
      requestedRole: "trainee",
    },
    identityCache,
  );

  const onboardingStatus = await onboardingStatusForRelationship(db, relationship);
  return ok(
    c,
    acceptInvitationResponseSchema.parse({
      invitation: mapInvitation(updatedInvitation, {
        coachingRelationshipId: relationship.id,
        onboardingStatus,
      }),
      relationship: mapRelationship(relationship, onboardingStatus),
    }),
  );
});

export async function getOwnedInvitation(
  db: Db,
  invitationId: string,
  trainerUserId: string,
) {
  const rows = await db
    .select()
    .from(clientInvitations)
    .where(eq(clientInvitations.id, invitationId))
    .limit(1);
  const row = rows[0];
  if (!row || row.trainerUserId !== trainerUserId) {
    return null;
  }
  return row;
}
