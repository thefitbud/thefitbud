import type {
  CoachingRelationship,
  LegalAgreementDue,
  MeResponse,
  Role,
} from "@fitbud/contracts";
import { rolesAllowedForSurface } from "@fitbud/core";

export type AppRoute =
  | { name: "auth" }
  | { name: "loading" }
  | { name: "unsupported_role" }
  | { name: "role_select" }
  /** `canLeave`: the account has something to go back to without this invite. */
  | { name: "accept_invite"; canLeave?: boolean }
  | { name: "agreement"; role: "trainer" | "trainee"; due: LegalAgreementDue[] }
  | { name: "intake"; relationshipId: string }
  | { name: "waiting_review"; relationship: CoachingRelationship }
  | { name: "trainee_shell"; relationship: CoachingRelationship }
  | { name: "trainer_whatsapp" }
  | { name: "trainer_shell" };

/**
 * Resolve mobile navigation from auth + /me + selected role + relationships.
 * Trainer mode (D7) and trainee mode share this entry point.
 */
export function resolveAppRoute(input: {
  accessToken: string | null;
  bootstrapping: boolean;
  me: MeResponse | null;
  selectedRole: Role | null;
  /** True when /me returned 401 (no FitBud user yet) while a token is held. */
  needsAccountLink: boolean;
  relationships: CoachingRelationship[] | null;
  /**
   * Trainer More's "Switch role" asked for role select (frame 59, Z11-14).
   * Honoured only while the account has both mobile roles.
   */
  roleSelectRequested?: boolean;
  /**
   * The app is open on the stored account with no connection (Z12-41). Nobody
   * can agree offline, so the step waits: a client can still log a workout,
   * and is asked as soon as the server answers.
   */
  offline?: boolean;
  /** An invite is waiting to be joined with this account (D-MFX1-37). */
  inviteOpen?: boolean;
}): AppRoute {
  if (!input.accessToken) {
    return { name: "auth" };
  }

  if (input.bootstrapping) {
    return { name: "loading" };
  }

  if (input.needsAccountLink) {
    return { name: "accept_invite" };
  }

  if (!input.me) {
    return { name: "auth" };
  }

  // Before anything the account already has: another coach, a trainer's own
  // clients, a role to choose. Nobody can join offline, so it waits then.
  if (input.inviteOpen && !input.offline) {
    const behind = resolveAppRoute({ ...input, inviteOpen: false });
    return { name: "accept_invite", canLeave: behind.name !== "accept_invite" };
  }

  const mobileRoles = mobilePermittedRoles(input.me.permittedRoles);
  if (mobileRoles.length === 0) {
    return { name: "unsupported_role" };
  }

  if (input.roleSelectRequested && mobileRoles.length > 1) {
    return { name: "role_select" };
  }

  if (!input.selectedRole || !mobileRoles.includes(input.selectedRole)) {
    if (mobileRoles.length > 1) {
      return { name: "role_select" };
    }
    // Sole role should have been auto-selected by AuthProvider.
    return { name: "loading" };
  }

  // The terms come before everything the role opens (docs/tasks/AGREE).
  const { selectedRole } = input;
  const due = input.offline
    ? []
    : (input.me.agreementsDue ?? []).filter((item) => item.role === selectedRole);

  if (selectedRole === "trainer") {
    if (due.length > 0) {
      return { name: "agreement", role: selectedRole, due };
    }
    // Existing trainers without a number cannot open the workspace yet.
    if (!input.me.trainerProfile?.whatsappE164) {
      return { name: "trainer_whatsapp" };
    }
    return { name: "trainer_shell" };
  }

  // Trainee path — relationships required for shell / onboarding.
  if (input.relationships === null) {
    return { name: "loading" };
  }

  // With no coach yet, Accept invite is next and asks there.
  if (due.length > 0 && input.relationships.length > 0) {
    return { name: "agreement", role: "trainee", due };
  }

  const pending = input.relationships.find(
    (relationship) => relationship.onboardingStatus === "onboarding_pending",
  );
  if (pending) {
    return { name: "intake", relationshipId: pending.id };
  }

  const submitted = input.relationships.find(
    (relationship) => relationship.onboardingStatus === "onboarding_submitted",
  );
  if (submitted) {
    return { name: "waiting_review", relationship: submitted };
  }

  const ready = input.relationships.find(
    (relationship) =>
      relationship.onboardingStatus === "coaching_ready" ||
      relationship.onboardingStatus === "active",
  );
  if (ready) {
    return { name: "trainee_shell", relationship: ready };
  }

  const ended = input.relationships.find(
    (relationship) =>
      relationship.status === "ended" ||
      relationship.onboardingStatus === "ended",
  );
  if (ended) {
    return { name: "trainee_shell", relationship: ended };
  }

  return { name: "accept_invite" };
}

export function mobilePermittedRoles(
  permittedRoles: readonly Role[],
): Role[] {
  const allowed = rolesAllowedForSurface("mobile");
  return permittedRoles.filter((role) => allowed.includes(role));
}

/**
 * Auto-select when exactly one mobile-permitted role exists.
 * Dual-role users must choose explicitly (role_select).
 */
export function selectInitialMobileRole(
  permittedRoles: readonly Role[],
): Role | null {
  const mobileRoles = mobilePermittedRoles(permittedRoles);
  if (mobileRoles.length === 1) {
    return mobileRoles[0] ?? null;
  }
  return null;
}

/** Link kinds that open a trainer-only screen (coach view). */
const TRAINER_LINK_KINDS: ReadonlySet<string> = new Set([
  "exception",
  "ask",
  "client",
]);

/**
 * Link kinds that open a trainee-only screen (client view). `reactivate` goes
 * to the trainee (the confirm route lives in TraineeShell). `checkin` and
 * `plan` open for both roles, so they are in neither set: no prompt.
 */
const TRAINEE_LINK_KINDS: ReadonlySet<string> = new Set([
  "meal",
  "workout",
  "today",
  "progress",
  "note",
  "reactivate",
]);

/** Which mobile role a link needs, or null when the kind opens for both roles or is unknown. */
export function roleForLinkKind(kind: string): Extract<Role, "trainer" | "trainee"> | null {
  if (TRAINER_LINK_KINDS.has(kind)) return "trainer";
  if (TRAINEE_LINK_KINDS.has(kind)) return "trainee";
  return null;
}

/**
 * Frame 61: a link that needs the other role asks to switch instead of failing
 * silently. Returns the role to offer, or null when the link already fits the
 * selected role, or the account has no mobile access to the role it needs
 * (nothing to offer).
 */
export function roleSwitchPrompt(input: {
  selectedRole: Role | null;
  permittedRoles: readonly Role[];
  linkKind: string;
}): { targetRole: Extract<Role, "trainer" | "trainee"> } | null {
  const needed = roleForLinkKind(input.linkKind);
  if (!needed || !input.selectedRole || needed === input.selectedRole) {
    return null;
  }
  if (!mobilePermittedRoles(input.permittedRoles).includes(needed)) {
    return null;
  }
  return { targetRole: needed };
}

/**
 * Z11-14: the switch prompt the app shows today. Only a link that needs the
 * trainer role, opened in trainee mode, asks (frame 61, coach view). A trainee
 * link in trainer mode has no frame for its client-view sheet, so it gets no
 * prompt and keeps its earlier behaviour.
 */
export function coachViewSwitchPrompt(input: {
  selectedRole: Role | null;
  permittedRoles: readonly Role[];
  linkKind: string;
}): { targetRole: "trainer" } | null {
  const prompt = roleSwitchPrompt(input);
  return prompt?.targetRole === "trainer" ? { targetRole: "trainer" } : null;
}

/**
 * What a coach-view link opens, for frame 61's "This link is for {subject},
 * which you review as a coach." The link carries an id only, and trainer data
 * cannot be read under the trainee role, so no client name is shown.
 */
export function coachLinkSubject(linkKind: string): string {
  switch (linkKind) {
    case "exception":
      return "a client's exception";
    case "ask":
      return "a client's question";
    case "client":
      return "a client's profile";
    default:
      return "a coach screen";
  }
}

/**
 * TM-08a (Z12-49): role select opened from More can be left with Back, which
 * clears the request and returns to the role in use. Never on first run: with
 * no permitted role selected there is nothing to go back to.
 */
export function roleSelectCanGoBack(input: {
  roleSelectRequested: boolean;
  selectedRole: Role | null;
  permittedRoles: readonly Role[];
}): boolean {
  if (!input.roleSelectRequested || !input.selectedRole) return false;
  return mobilePermittedRoles(input.permittedRoles).includes(input.selectedRole);
}

/**
 * What a coach push opens, for the role prompt shown when it is tapped in
 * trainee mode (Z12-49). The push carries ids only, so no client name.
 */
export function coachPushSubject(pushType: string): string {
  switch (pushType) {
    case "trainer_ask_coach":
      return "a client's question";
    case "trainer_checkin_submitted":
      return "a client's check-in";
    case "trainer_intake_submitted":
      return "a client's intake form";
    case "trainer_meal_times_changed":
      return "a client's meal times";
    case "trainer_client_log_edited":
      return "a client's meal log";
    default:
      return "a coach screen";
  }
}
