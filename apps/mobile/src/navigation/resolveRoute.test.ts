import { describe, expect, it } from "vitest";
import type {
  CoachingRelationship,
  MeResponse,
  OnboardingStatus,
} from "@fitbud/contracts";
import { legalAgreementsDue } from "@fitbud/core";
import {
  coachLinkSubject,
  coachPushSubject,
  coachViewSwitchPrompt,
  resolveAppRoute,
  roleSelectCanGoBack,
  roleForLinkKind,
  roleSwitchPrompt,
  selectInitialMobileRole,
} from "./resolveRoute.js";

const meTrainee: MeResponse = {
  userId: "11111111-1111-4111-8111-111111111111",
  firebaseUid: "trainee-1",
  accountState: "active",
  timezone: "UTC",
  permittedRoles: ["trainee"],
  selectedRole: "trainee",
  surface: "mobile",
  trainerProfileId: null,
  traineeProfileId: "22222222-2222-4222-8222-222222222222",
};

const meTrainerOnly: MeResponse = {
  ...meTrainee,
  permittedRoles: ["trainer"],
  selectedRole: "trainer",
  trainerProfileId: "33333333-3333-4333-8333-333333333333",
  traineeProfileId: null,
  trainerProfile: { displayName: "Rahul Verma", whatsappE164: "+919000000001" },
};

const meDual: MeResponse = {
  ...meTrainee,
  permittedRoles: ["trainer", "trainee"],
  selectedRole: null,
  trainerProfileId: "33333333-3333-4333-8333-333333333333",
  traineeProfileId: "22222222-2222-4222-8222-222222222222",
  trainerProfile: { displayName: "Karan Mehra", whatsappE164: "+919000000018" },
};

function relationship(onboardingStatus: OnboardingStatus): CoachingRelationship {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    trainerUserId: "55555555-5555-4555-8555-555555555555",
    traineeUserId: meTrainee.userId,
    status: onboardingStatus === "ended" ? "ended" : "active",
    onboardingStatus,
    invitationId: null,
    startedAt: "2026-09-26T00:00:00.000Z",
    endedAt: null,
    createdAt: "2026-09-26T00:00:00.000Z",
    updatedAt: "2026-09-26T00:00:00.000Z",
  };
}

describe("resolveAppRoute", () => {
  it("sends signed-out users to auth", () => {
    expect(
      resolveAppRoute({
        accessToken: null,
        bootstrapping: false,
        me: null,
        selectedRole: null,
        needsAccountLink: false,
        relationships: null,
      }).name,
    ).toBe("auth");
  });

  it("routes unknown FitBud accounts to accept invite", () => {
    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: null,
        selectedRole: null,
        needsAccountLink: true,
        relationships: [],
      }).name,
    ).toBe("accept_invite");
  });

  it("asks a trainer with no WhatsApp number before the shell", () => {
    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: {
          ...meTrainerOnly,
          trainerProfile: { displayName: "Rahul Verma", whatsappE164: null },
        },
        selectedRole: "trainer",
        needsAccountLink: false,
        relationships: [],
      }).name,
    ).toBe("trainer_whatsapp");
  });

  it("routes trainer-only accounts to trainer shell", () => {
    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meTrainerOnly,
        selectedRole: "trainer",
        needsAccountLink: false,
        relationships: [],
      }).name,
    ).toBe("trainer_shell");
  });

  it("asks dual-role users to select a mode when none selected", () => {
    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meDual,
        selectedRole: null,
        needsAccountLink: false,
        relationships: [],
      }).name,
    ).toBe("role_select");
  });

  it("routes dual-role trainer selection to trainer shell", () => {
    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meDual,
        selectedRole: "trainer",
        needsAccountLink: false,
        relationships: [],
      }).name,
    ).toBe("trainer_shell");
  });

  it("routes onboarding states correctly for trainee", () => {
    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meTrainee,
        selectedRole: "trainee",
        needsAccountLink: false,
        relationships: [relationship("onboarding_pending")],
      }).name,
    ).toBe("intake");

    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meTrainee,
        selectedRole: "trainee",
        needsAccountLink: false,
        relationships: [relationship("onboarding_submitted")],
      }).name,
    ).toBe("waiting_review");

    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meTrainee,
        selectedRole: "trainee",
        needsAccountLink: false,
        relationships: [relationship("coaching_ready")],
      }).name,
    ).toBe("trainee_shell");

    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meTrainee,
        selectedRole: "trainee",
        needsAccountLink: false,
        relationships: [relationship("active")],
      }).name,
    ).toBe("trainee_shell");

    expect(
      resolveAppRoute({
        accessToken: "test.token",
        bootstrapping: false,
        me: meTrainee,
        selectedRole: "trainee",
        needsAccountLink: false,
        relationships: [relationship("ended")],
      }),
    ).toEqual({
      name: "trainee_shell",
      relationship: relationship("ended"),
    });
  });

  it("auto-selects the sole mobile role", () => {
    expect(selectInitialMobileRole(["trainee"])).toBe("trainee");
    expect(selectInitialMobileRole(["trainer"])).toBe("trainer");
    expect(selectInitialMobileRole(["trainer", "trainee"])).toBeNull();
  });
});

describe("roleSwitchPrompt (frame 61)", () => {
  it("offers coach view for a trainer link opened as a client", () => {
    expect(
      roleSwitchPrompt({
        selectedRole: "trainee",
        permittedRoles: ["trainer", "trainee"],
        linkKind: "exception",
      }),
    ).toEqual({ targetRole: "trainer" });
  });

  it("offers client view for a reactivation link opened as a coach", () => {
    expect(
      roleSwitchPrompt({
        selectedRole: "trainer",
        permittedRoles: ["trainer", "trainee"],
        linkKind: "reactivate",
      }),
    ).toEqual({ targetRole: "trainee" });
  });

  it("does not prompt for check-in or plan links (both roles open them)", () => {
    for (const selectedRole of ["trainer", "trainee"] as const) {
      for (const linkKind of ["checkin", "plan"]) {
        expect(
          roleSwitchPrompt({
            selectedRole,
            permittedRoles: ["trainer", "trainee"],
            linkKind,
          }),
        ).toBeNull();
      }
    }
  });

  it("offers client view for a trainee link opened as a coach", () => {
    expect(
      roleSwitchPrompt({
        selectedRole: "trainer",
        permittedRoles: ["trainer", "trainee"],
        linkKind: "workout",
      }),
    ).toEqual({ targetRole: "trainee" });
  });

  it("does not prompt when the link fits the selected role", () => {
    expect(
      roleSwitchPrompt({
        selectedRole: "trainer",
        permittedRoles: ["trainer", "trainee"],
        linkKind: "exception",
      }),
    ).toBeNull();
  });

  it("does not prompt a single-role account (nothing to switch to)", () => {
    expect(
      roleSwitchPrompt({
        selectedRole: "trainee",
        permittedRoles: ["trainee"],
        linkKind: "exception",
      }),
    ).toBeNull();
  });

  it("does not prompt for an unknown kind or before a role is selected", () => {
    expect(roleForLinkKind("nonsense")).toBeNull();
    expect(
      roleSwitchPrompt({
        selectedRole: null,
        permittedRoles: ["trainer", "trainee"],
        linkKind: "exception",
      }),
    ).toBeNull();
  });
});

describe("roleSelectRequested (trainer More, Switch role, Z11-14)", () => {
  const base = {
    accessToken: "test.token",
    bootstrapping: false,
    needsAccountLink: false,
    relationships: [relationship("coaching_ready")],
  };

  it("shows role select over the trainer shell for a dual-role account", () => {
    expect(
      resolveAppRoute({ ...base, me: meDual, selectedRole: "trainer", roleSelectRequested: true }).name,
    ).toBe("role_select");
    expect(
      resolveAppRoute({ ...base, me: meDual, selectedRole: "trainer", roleSelectRequested: false }).name,
    ).toBe("trainer_shell");
  });

  it("is ignored for a single-role account", () => {
    expect(
      resolveAppRoute({ ...base, me: meTrainerOnly, selectedRole: "trainer", roleSelectRequested: true }).name,
    ).toBe("trainer_shell");
  });

  it("never beats loading or a signed-out state", () => {
    expect(
      resolveAppRoute({ ...base, bootstrapping: true, me: meDual, selectedRole: "trainer", roleSelectRequested: true }).name,
    ).toBe("loading");
    expect(
      resolveAppRoute({ ...base, accessToken: null, me: meDual, selectedRole: "trainer", roleSelectRequested: true }).name,
    ).toBe("auth");
  });
});

describe("coachViewSwitchPrompt (frame 61, Z11-14)", () => {
  const dual = ["trainer", "trainee"] as const;

  it("prompts for every coach link opened in trainee mode", () => {
    for (const linkKind of ["exception", "ask", "client"]) {
      expect(
        coachViewSwitchPrompt({ selectedRole: "trainee", permittedRoles: dual, linkKind }),
      ).toEqual({ targetRole: "trainer" });
    }
  });

  it("never prompts for a trainee link in trainer mode (no client-view frame)", () => {
    for (const linkKind of ["meal", "workout", "today", "progress", "note", "reactivate"]) {
      expect(
        coachViewSwitchPrompt({ selectedRole: "trainer", permittedRoles: dual, linkKind }),
      ).toBeNull();
    }
  });

  it("never prompts for a link both roles open, or a trainee-only account", () => {
    expect(
      coachViewSwitchPrompt({ selectedRole: "trainee", permittedRoles: dual, linkKind: "checkin" }),
    ).toBeNull();
    expect(
      coachViewSwitchPrompt({ selectedRole: "trainee", permittedRoles: ["trainee"], linkKind: "exception" }),
    ).toBeNull();
  });

  it("names what the link opens without a client name", () => {
    expect(coachLinkSubject("exception")).toBe("a client's exception");
    expect(coachLinkSubject("ask")).toBe("a client's question");
    expect(coachLinkSubject("client")).toBe("a client's profile");
  });

  it("names what a coach push opens (Z12-49)", () => {
    expect(coachPushSubject("trainer_checkin_submitted")).toBe("a client's check-in");
    expect(coachPushSubject("trainer_ask_coach")).toBe("a client's question");
    expect(coachPushSubject("trainer_intake_submitted")).toBe("a client's intake form");
    expect(coachPushSubject("trainer_meal_times_changed")).toBe("a client's meal times");
    expect(coachPushSubject("trainer_client_log_edited")).toBe("a client's meal log");
  });
});

describe("role select Back (TM-08a, Z12-49)", () => {
  const dual = ["trainer", "trainee"] as const;

  it("first run has no Back: no role selected yet", () => {
    expect(
      roleSelectCanGoBack({ roleSelectRequested: false, selectedRole: null, permittedRoles: dual }),
    ).toBe(false);
    expect(
      roleSelectCanGoBack({ roleSelectRequested: true, selectedRole: null, permittedRoles: dual }),
    ).toBe(false);
  });

  it("opened from More over a role in use has Back", () => {
    expect(
      roleSelectCanGoBack({ roleSelectRequested: true, selectedRole: "trainee", permittedRoles: dual }),
    ).toBe(true);
  });

  it("Back clears the request, so the route returns to the role in use", () => {
    const base = {
      accessToken: "tok",
      bootstrapping: false,
      me: {
        ...meTrainee,
        permittedRoles: ["trainer", "trainee"],
        trainerProfile: { displayName: "Karan Mehra", whatsappE164: "+919000000018" },
      } as MeResponse,
      selectedRole: "trainer" as const,
      needsAccountLink: false,
      relationships: [],
    };
    expect(resolveAppRoute({ ...base, roleSelectRequested: true }).name).toBe("role_select");
    // leaveRoleSelect sets roleSelectRequested back to false.
    expect(resolveAppRoute({ ...base, roleSelectRequested: false }).name).toBe("trainer_shell");
  });

  it("never offers Back for a role the account no longer has on mobile", () => {
    expect(
      roleSelectCanGoBack({
        roleSelectRequested: true,
        selectedRole: "trainer",
        permittedRoles: ["trainee"],
      }),
    ).toBe(false);
  });
});

describe("agreeing before the app opens (AGREE)", () => {
  const due = (role: "trainer" | "trainee") =>
    legalAgreementsDue(role, []).map((item) => ({ role, ...item }));
  const route = (over: Partial<Parameters<typeof resolveAppRoute>[0]>) =>
    resolveAppRoute({
      accessToken: "token",
      bootstrapping: false,
      me: { ...meTrainee, agreementsDue: due("trainee") },
      selectedRole: "trainee",
      needsAccountLink: false,
      relationships: [relationship("active")],
      ...over,
    });

  it.each(["onboarding_pending", "onboarding_submitted", "coaching_ready", "active", "ended"] as const)(
    "asks a client whose coaching is %s",
    (status) => {
      expect(route({ relationships: [relationship(status)] })).toEqual({
        name: "agreement",
        role: "trainee",
        due: due("trainee"),
      });
    },
  );

  it("asks a trainer", () => {
    expect(
      route({
        me: { ...meTrainerOnly, agreementsDue: due("trainer") },
        selectedRole: "trainer",
        relationships: [],
      }),
    ).toEqual({ name: "agreement", role: "trainer", due: due("trainer") });
  });

  it("asks only for the role in use, after it is chosen", () => {
    const me = { ...meDual, agreementsDue: due("trainee") };
    expect(route({ me, selectedRole: null }).name).toBe("role_select");
    expect(route({ me, selectedRole: "trainer" }).name).toBe("trainer_shell");
    expect(route({ me, selectedRole: "trainee" }).name).toBe("agreement");
    // Role select asked for from More still opens: it is the way back.
    expect(route({ me, selectedRole: "trainee", roleSelectRequested: true }).name).toBe("role_select");
  });

  it("leaves it to Accept invite when the client has no coach yet", () => {
    expect(route({ relationships: [] }).name).toBe("accept_invite");
    expect(route({ relationships: null }).name).toBe("loading");
  });

  it("opens the app when nothing is due, and when an older API does not say", () => {
    expect(route({ me: { ...meTrainee, agreementsDue: [] } }).name).toBe("trainee_shell");
    expect(route({ me: meTrainee }).name).toBe("trainee_shell");
  });

  it("waits while the app is open offline", () => {
    expect(route({ offline: true }).name).toBe("trainee_shell");
  });
});

describe("an invite waiting to be joined (D-MFX1-37)", () => {
  const route = (over: Partial<Parameters<typeof resolveAppRoute>[0]>) =>
    resolveAppRoute({
      accessToken: "token",
      bootstrapping: false,
      me: meTrainee,
      selectedRole: "trainee",
      needsAccountLink: false,
      relationships: [relationship("active")],
      inviteOpen: true,
      ...over,
    });

  it("comes before what the account already has, which stays the way back", () => {
    const open = { name: "accept_invite", canLeave: true };
    expect(route({})).toEqual(open);
    expect(route({ relationships: [relationship("onboarding_pending")] })).toEqual(open);
    expect(route({ me: meTrainerOnly, selectedRole: "trainer", relationships: [] })).toEqual(open);
    expect(route({ me: meDual, selectedRole: null, relationships: [] })).toEqual(open);
  });

  it("has nothing to go back to for a client without a coach", () => {
    expect(route({ relationships: [] })).toEqual({ name: "accept_invite", canLeave: false });
  });

  it("waits for the session, and for a connection", () => {
    expect(route({ accessToken: null }).name).toBe("auth");
    expect(route({ bootstrapping: true }).name).toBe("loading");
    expect(route({ offline: true }).name).toBe("trainee_shell");
  });
});
