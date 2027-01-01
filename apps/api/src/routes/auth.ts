import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  traineeProfileSchema,
  updateTraineeProfileRequestSchema,
} from "@fitbud/contracts";
import { deriveAge, formatLocalDate } from "@fitbud/core";
import {
  traineeProfiles,
  trainerProfiles,
  userIdentities,
  userRoles,
  users,
} from "../db/schema";
import {
  operation,
} from "../openapi/document";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  agreeToLegalRequestSchema,
  agreeToLegalResponseSchema,
  createWebSessionRequestSchema,
  meResponseSchema,
  createWebSessionResponseSchema,
  updateTrainerProfileRequestSchema,
  trainerProfileSchema,
} from "@fitbud/contracts";
import { normalizeWhatsappE164 } from "@fitbud/core";
import { createDb } from "../db/client";
import { verifyFirebaseIdToken } from "../auth/firebase";
import {
  createWebSession,
  createIdentityRequestCache,
  ensureRoleAndProfile,
  findOrCreateUserFromFirebase,
  loadActorByUserId,
  revokeWebSession,
} from "../auth/identity";
import {
  agreedDocumentsQuery,
  agreementsDueFor,
  isCurrentAgreement,
  recordAgreements,
} from "../domain/legal-agreements";
import { nowIso } from "../lib/crypto";
import { fail, ok } from "../lib/envelope";
import {
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole,
} from "../middleware/auth";
import type { Env, Variables } from "../types";

import { authLoginRoutes } from "./auth-login.js";
import { meFoodRoutes } from "./me-foods.js";
import { meStepRoutes } from "./me-steps.js";
import { meCoachNoteRoutes } from "./me-coach-notes.js";
import { meDayRoutes } from "./me-day.js";
import { meMealTimeRoutes } from "./me-meal-times.js";

export const authRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

authRoutes.route("/", authLoginRoutes);

authRoutes.post("/session", 
  operation({
    tag: "Auth",
    summary: "Exchanges a Firebase identity token for a trainer web session and provisions a trainer profile when one is missing.",
    description: "Exchanges a Firebase identity token for a trainer web session and provisions a trainer profile when one is missing.",
    security: "public",
    body: createWebSessionRequestSchema,
    response: createWebSessionResponseSchema,
  }),
  async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createWebSessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(c, 400, "INVALID_REQUEST", "Invalid session exchange request.", {
      issues: parsed.error.issues,
    });
  }

  const identity = await verifyFirebaseIdToken(parsed.data.idToken, {
    projectId: c.env.FIREBASE_PROJECT_ID,
    authMode: c.env.AUTH_MODE === "firebase" ? "firebase" : "test",
  });
  if (!identity) {
    return fail(c, 401, "INVALID_TOKEN", "Firebase identity token was rejected.");
  }

  const db = createDb(c.env.DB);
  const identityCache = createIdentityRequestCache();
  const { userId, created } = await findOrCreateUserFromFirebase(
    db,
    identity,
    parsed.data.timezone ?? "UTC",
  );

  // An archived account (Z6-14, D-W6-31) gets a session so the trainer can bring
  // it back on the web; the middleware then lets it reach only the account
  // status and reactivation routes. Nothing is provisioned on an archived account.
  if (!created) {
    const [account] = await db
      .select({ accountState: users.accountState })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (account?.accountState === "archived") {
      const [trainerRole] = await db
        .select({ id: userRoles.id })
        .from(userRoles)
        .where(and(eq(userRoles.userId, userId), eq(userRoles.role, "trainer")))
        .limit(1);
      if (!trainerRole) {
        return fail(
          c,
          403,
          "FORBIDDEN_ROLE",
          "Trainer web sessions require the trainer role.",
        );
      }
      const session = await createWebSession(db, userId);
      setCookie(c, c.env.SESSION_COOKIE_NAME || "fitbud_session", session.token, {
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        path: "/",
        expires: new Date(session.expiresAt),
      });
      return ok(c, { userId, expiresAt: session.expiresAt });
    }
  }

  // Provision trainer for new accounts and for existing users who are not
  // already trainee-only. Trainee-only accounts (e.g. sneha.review) must never
  // be upgraded by signing into trainer web. Legacy rows with no roles yet
  // still get a trainer profile (dev/session bootstrap).
  const existingActor = await loadActorByUserId(
    db,
    {
      userId,
      surface: "trainer_web",
      authMethod: "session",
      requestedRole: null,
    },
    identityCache,
  );
  const permitted = existingActor?.permittedRoles ?? [];
  const isTraineeOnly =
    permitted.includes("trainee") && !permitted.includes("trainer");
  if (created || !isTraineeOnly) {
    await ensureRoleAndProfile(
      db,
      {
        userId,
        role: "trainer",
        // No name until they give one: an empty name is what opens Welcome on
        // the web. Readers fall back to neutral wording meanwhile.
        displayName: "",
      },
      identityCache,
    );
  }

  const actor = await loadActorByUserId(
    db,
    {
      userId,
      surface: "trainer_web",
      authMethod: "session",
      requestedRole: "trainer",
    },
    identityCache,
  );
  if (!actor || actor.selectedRole !== "trainer") {
    return fail(
      c,
      403,
      "FORBIDDEN_ROLE",
      "Trainer web sessions require the trainer role.",
    );
  }

  const session = await createWebSession(db, userId);
  const cookieName = c.env.SESSION_COOKIE_NAME || "fitbud_session";
  setCookie(c, cookieName, session.token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    expires: new Date(session.expiresAt),
  });

  return ok(c, {
    userId,
    expiresAt: session.expiresAt,
  });
});

authRoutes.delete("/session", 
  operation({
    tag: "Auth",
    summary: "Revokes the current web session and clears the session cookie.",
    description: "Revokes the current web session and clears the session cookie.",
    response: z.object({ ended: z.literal(true) }),
  }),
  optionalAuthMiddleware, requireAuthMiddleware, async (c) => {
  const cookieName = c.env.SESSION_COOKIE_NAME || "fitbud_session";
  const token = getCookie(c, cookieName);

  if (token) {
    const db = createDb(c.env.DB);
    await revokeWebSession(db, token);
  }

  deleteCookie(c, cookieName, { path: "/" });
  return ok(c, { ended: true });
});

export const meRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

meRoutes.route("/foods", meFoodRoutes);
meRoutes.route("/steps", meStepRoutes);
meRoutes.route("/coach-notes", meCoachNoteRoutes);
meRoutes.route("/meal-times", meMealTimeRoutes);
meRoutes.route("/", meDayRoutes);

meRoutes.get("/", 
  operation({
    tag: "Auth",
    summary: "Returns the authenticated actor, permitted roles, and selected role.",
    description: "Returns the authenticated actor, permitted roles, and selected role.",
    response: meResponseSchema,
  }),
  optionalAuthMiddleware, requireAuthMiddleware, async (c) => {
  const actor = c.get("actor");
  if (!actor) {
    return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
  }

  const db = createDb(c.env.DB);
  // Z14-28: email, agreements and (for trainers) the profile share one D1 trip.
  const agreedQuery = agreedDocumentsQuery(db, actor.userId);
  const identityQuery = db
    .select({ email: userIdentities.email })
    .from(userIdentities)
    .where(eq(userIdentities.userId, actor.userId))
    .limit(1);
  let identity: { email: string | null } | undefined;
  let agreed: Awaited<typeof agreedQuery>;
  let trainerProfile: { displayName: string; whatsappE164: string | null } | null =
    null;
  if (actor.trainerProfileId) {
    const [identityRows, agreedRows, profileRows] = await db.batch([
      identityQuery,
      agreedQuery,
      db
        .select({
          displayName: trainerProfiles.displayName,
          whatsappE164: trainerProfiles.whatsappE164,
        })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.id, actor.trainerProfileId))
        .limit(1),
    ]);
    identity = identityRows[0];
    agreed = agreedRows;
    const profile = profileRows[0];
    if (profile) {
      trainerProfile = {
        displayName: profile.displayName,
        whatsappE164: profile.whatsappE164,
      };
    }
  } else {
    const [identityRows, agreedRows] = await db.batch([identityQuery, agreedQuery]);
    identity = identityRows[0];
    agreed = agreedRows;
  }

  const data = meResponseSchema.parse({
    userId: actor.userId,
    firebaseUid: actor.firebaseUid,
    accountState: actor.accountState,
    timezone: actor.timezone,
    email: identity?.email ?? null,
    permittedRoles: actor.permittedRoles,
    selectedRole: actor.selectedRole,
    surface: actor.surface,
    trainerProfileId: actor.trainerProfileId,
    traineeProfileId: actor.traineeProfileId,
    trainerProfile,
    agreementsDue: agreementsDueFor(actor.permittedRoles, agreed),
  });

  return ok(c, data);
});

meRoutes.post(
  "/agreements",
  operation({
    tag: "Auth",
    summary: "Records the legal documents the caller agreed to",
    description:
      "Stores the document versions the caller read and agreed to, for one of their roles. Safe to repeat. Refused when a document is not one this role agrees to now, in its current version; read `GET /me` again and show the new one.",
    body: agreeToLegalRequestSchema,
    response: agreeToLegalResponseSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const parsed = agreeToLegalRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid agreement request.", {
        issues: parsed.error.issues,
      });
    }
    const { role, agreements } = parsed.data;
    if (!actor.permittedRoles.includes(role)) {
      return fail(c, 403, "FORBIDDEN_ROLE", "Your account does not have this role.");
    }
    if (!agreements.every((ref) => isCurrentAgreement(role, ref))) {
      return fail(
        c,
        409,
        "AGREEMENT_OUT_OF_DATE",
        "These documents have changed. Read the new version, then agree again.",
      );
    }
    const db = createDb(c.env.DB);
    await recordAgreements(db, {
      userId: actor.userId,
      role,
      surface: actor.surface === "trainer_web" ? "trainer_web" : "mobile",
      agreements,
    });
    return ok(
      c,
      agreeToLegalResponseSchema.parse({
        agreementsDue: agreementsDueFor(
          actor.permittedRoles,
          await agreedDocumentsQuery(db, actor.userId),
        ),
      }),
    );
  },
);

function isValidIanaTimezone(zone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

meRoutes.put(
  "/trainer-profile",
  operation({
    tag: "Auth",
    summary: "Update trainer profile",
    description:
      "Updates display name, WhatsApp, and timezone for the trainer. A WhatsApp number is required.",
    roles: ["trainer"],
    body: updateTrainerProfileRequestSchema,
    response: trainerProfileSchema,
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
    const rawWhatsapp =
      body && typeof body === "object" && "whatsappE164" in body
        ? (body as { whatsappE164?: unknown }).whatsappE164
        : undefined;
    if (rawWhatsapp == null || (typeof rawWhatsapp === "string" && rawWhatsapp.trim() === "")) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Add a WhatsApp number so clients can reach you.",
      );
    }
    const parsed = updateTrainerProfileRequestSchema.safeParse(body);
    if (!parsed.success) {
      const badWhatsapp = parsed.error.issues.some(
        (issue) => issue.path[0] === "whatsappE164",
      );
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        badWhatsapp
          ? "Enter a valid WhatsApp number."
          : "Invalid trainer profile.",
        { issues: parsed.error.issues },
      );
    }
    if (!isValidIanaTimezone(parsed.data.timezone)) {
      return fail(c, 400, "INVALID_TIMEZONE", "Timezone is not a valid IANA zone.");
    }
    const digits = normalizeWhatsappE164(parsed.data.whatsappE164);
    if (!digits) {
      return fail(c, 400, "INVALID_REQUEST", "Enter a valid WhatsApp number.");
    }
    const whatsappE164 = `+${digits}`;
    const db = createDb(c.env.DB);
    const [profile] = await db
      .select()
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, actor.userId))
      .limit(1);
    if (!profile) {
      return fail(c, 404, "TRAINER_PROFILE_NOT_FOUND", "Trainer profile not found.");
    }
    const updatedAt = nowIso();
    await db
      .update(trainerProfiles)
      .set({
        displayName: parsed.data.displayName,
        whatsappE164,
        updatedAt,
      })
      .where(eq(trainerProfiles.id, profile.id));
    await db
      .update(users)
      .set({ timezone: parsed.data.timezone, updatedAt })
      .where(eq(users.id, actor.userId));
    return ok(
      c,
      trainerProfileSchema.parse({
        displayName: parsed.data.displayName,
        whatsappE164,
      }),
    );
  },
);

meRoutes.get(
  "/trainee-profile",
  operation({
    tag: "Auth",
    summary: "Returns the authenticated trainee profile.",
    description:
      "Trainee-only. Date of birth and gender are stored on the trainee profile. Age is derived and is not stored.",
    roles: ["trainee"],
    response: traineeProfileSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const db = createDb(c.env.DB);
    const [row] = await db
      .select()
      .from(traineeProfiles)
      .where(eq(traineeProfiles.userId, actor.userId))
      .limit(1);
    if (!row) {
      return fail(c, 404, "TRAINEE_PROFILE_NOT_FOUND", "Trainee profile not found.");
    }
    return ok(
      c,
      traineeProfileSchema.parse({
        displayName: row.displayName,
        dateOfBirth: row.dateOfBirth,
        gender: row.gender,
        updatedAt: row.updatedAt,
      }),
    );
  },
);

meRoutes.put(
  "/trainee-profile",
  operation({
    tag: "Auth",
    summary: "Updates the authenticated trainee date of birth and gender.",
    description:
      "Trainee-only. Display name is unchanged. A future or invalid birth date is rejected.",
    roles: ["trainee"],
    body: updateTraineeProfileRequestSchema,
    response: traineeProfileSchema,
  }),
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireRole("trainee"),
  async (c) => {
    const actor = c.get("actor");
    if (!actor) {
      return fail(c, 401, "UNAUTHENTICATED", "Authentication required.");
    }
    const body = await c.req.json().catch(() => null);
    const parsed = updateTraineeProfileRequestSchema.safeParse(body);
    if (!parsed.success) {
      return fail(c, 400, "INVALID_REQUEST", "Invalid trainee profile.", {
        issues: parsed.error.issues,
      });
    }
    const today = formatLocalDate(new Date(), actor.timezone);
    if (
      parsed.data.dateOfBirth &&
      deriveAge(parsed.data.dateOfBirth, today) === null
    ) {
      return fail(
        c,
        400,
        "INVALID_REQUEST",
        "Date of birth must be a real date on or before today.",
      );
    }
    const db = createDb(c.env.DB);
    const [existing] = await db
      .select()
      .from(traineeProfiles)
      .where(eq(traineeProfiles.userId, actor.userId))
      .limit(1);
    if (!existing) {
      return fail(c, 404, "TRAINEE_PROFILE_NOT_FOUND", "Trainee profile not found.");
    }
    const updatedAt = nowIso();
    await db
      .update(traineeProfiles)
      .set({
        dateOfBirth: parsed.data.dateOfBirth,
        gender: parsed.data.gender,
        updatedAt,
      })
      .where(eq(traineeProfiles.id, existing.id));
    return ok(
      c,
      traineeProfileSchema.parse({
        displayName: existing.displayName,
        dateOfBirth: parsed.data.dateOfBirth,
        gender: parsed.data.gender,
        updatedAt,
      }),
    );
  },
);
