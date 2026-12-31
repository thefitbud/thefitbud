import { format } from "node:util";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportPKCS8, generateKeyPair } from "jose";
import { app } from "../index.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import { createTestIdToken } from "../auth/firebase.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { sha256Hex } from "../lib/crypto.js";
import type { Env } from "../types.js";
import { createMemoryDb } from "../test-support/memory-db.js";
import * as schema from "../db/schema.js";

function dummyD1(): D1Database {
  return {
    prepare() {
      throw new Error("D1 should not be used when test DB override is set");
    },
    dump: async () => new ArrayBuffer(0),
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
  } as unknown as D1Database;
}

function testEnv(): Env {
  return {
    DB: dummyD1(),
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    ENVIRONMENT: "local",
    EMAIL_PROVIDER: "dev_sink",
  };
}

async function firebaseEnv(): Promise<Env> {
  const serviceAccount = await generateKeyPair("RS256", { extractable: true });
  return {
    ...testEnv(),
    AUTH_MODE: "firebase",
    FIREBASE_WEB_API_KEY: "test-web-api-key",
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: "firebase-adminsdk@fitbud-local.iam.gserviceaccount.com",
      private_key: await exportPKCS8(serviceAccount.privateKey),
    }),
  };
}

/** Everything written to the console during `run`, as one string. */
async function captureConsole(run: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      // util.format keeps Error messages and stacks (JSON.stringify drops them).
      lines.push(format(...args));
    }),
  );
  try {
    await run();
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  return lines.join("\n");
}

async function createTrainerSession(email: string) {
  const token = createTestIdToken(`trainer-${email}`, email);
  const sessionResponse = await app.request(
    "/auth/session",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token, timezone: "Asia/Kolkata" }),
    },
    testEnv(),
  );
  expect(sessionResponse.status).toBe(200);
  const setCookie = sessionResponse.headers.get("set-cookie");
  return { cookie: setCookie!.split(";")[0]! };
}

async function createInvitation(
  trainerCookie: string,
  recipientEmail: string,
  idempotencyKey = `inv-${recipientEmail}`,
) {
  const created = await app.request(
    "/invitations",
    {
      method: "POST",
      headers: {
        Cookie: trainerCookie,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ recipientEmail }),
    },
    testEnv(),
  );
  expect(created.status).toBe(200);
  return (await created.json()) as {
    data: { token: string; id: string };
  };
}

async function inviteOtpProof(recipientEmail: string): Promise<string> {
  await app.request(
    "/auth/otp/start",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: recipientEmail, purpose: "invite" }),
    },
    testEnv(),
  );
  const mail = await app.request(
    `/dev/mail?to=${encodeURIComponent(recipientEmail)}&limit=1`,
    {},
    testEnv(),
  );
  const mailBody = (await mail.json()) as { data: { items: Array<{ textBody: string }> } };
  const code = mailBody.data.items[0]?.textBody.match(/\b(\d{6})\b/)?.[1];
  expect(code).toBeTruthy();
  const verify = await app.request(
    "/auth/otp/verify",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: recipientEmail, purpose: "invite", code }),
    },
    testEnv(),
  );
  expect(verify.status).toBe(200);
  return ((await verify.json()) as { data: { otpProof: string } }).data.otpProof;
}

describe("invitations accept (password + otp)", () => {
  let db: Db;
  let close: () => void;

  beforeEach(async () => {
    const handle = await createMemoryDb();
    db = handle.db;
    close = handle.close;
    setTestDbOverride(db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    close();
  });

  it("accepts with password and otpProof and returns an auth token", async () => {
    const trainer = await createTrainerSession("invite-pw-coach@example.com");
    const recipientEmail = "invite-pw-trainee@example.com";
    const invite = await createInvitation(trainer.cookie, recipientEmail);

    await app.request(
      "/auth/otp/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: recipientEmail, purpose: "invite" }),
      },
      testEnv(),
    );
    const mail = await app.request(
      `/dev/mail?to=${encodeURIComponent(recipientEmail)}&limit=1`,
      {},
      testEnv(),
    );
    expect(mail.status).toBe(200);
    const mailBody = (await mail.json()) as {
      data: { items: Array<{ textBody: string }> };
    };
    expect(mailBody.data.items.length).toBeGreaterThan(0);
    const codeMatch = mailBody.data.items[0]?.textBody.match(/\b(\d{6})\b/);
    expect(codeMatch?.[1]).toBeTruthy();
    const verify = await app.request(
      "/auth/otp/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: recipientEmail,
          purpose: "invite",
          code: codeMatch![1],
        }),
      },
      testEnv(),
    );
    expect(verify.status).toBe(200);
    const verifyBody = (await verify.json()) as {
      data: { otpProof: string };
    };

    const accept = await app.request(
      "/invitations/accept",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: invite.data.token,
          password: "Str0ng-enough",
          otpProof: verifyBody.data.otpProof,
          displayName: "Invite Trainee",
        }),
      },
      testEnv(),
    );
    expect(accept.status).toBe(200);
    const acceptBody = (await accept.json()) as {
      data: { token: string; relationshipId: string; userId: string };
    };
    expect(acceptBody.data.token).toBeTruthy();
    expect(acceptBody.data.relationshipId).toBeTruthy();
    expect(acceptBody.data.userId).toBeTruthy();
  });

  it("returns an exchanged Firebase ID token when AUTH_MODE=firebase", async () => {
    const trainer = await createTrainerSession("invite-fb-coach@example.com");
    const recipientEmail = "invite-fb-trainee@example.com";
    const invite = await createInvitation(trainer.cookie, recipientEmail);
    const otpProof = await inviteOtpProof(recipientEmail);

    const serviceAccount = await generateKeyPair("RS256", { extractable: true });
    const googleFetch = vi.fn(async () =>
      Response.json({ idToken: "invite-id-token", refreshToken: "invite-refresh", expiresIn: "3600" }),
    );
    vi.stubGlobal("fetch", googleFetch);
    try {
      const accept = await app.request(
        "/invitations/accept",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: invite.data.token,
            password: "Str0ng-enough",
            otpProof,
            displayName: "Invite Trainee",
          }),
        },
        {
          ...testEnv(),
          AUTH_MODE: "firebase",
          FIREBASE_WEB_API_KEY: "test-web-api-key",
          FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
            client_email: "firebase-adminsdk@fitbud-local.iam.gserviceaccount.com",
            private_key: await exportPKCS8(serviceAccount.privateKey),
          }),
        },
      );
      expect(accept.status).toBe(200);
      const body = (await accept.json()) as { data: Record<string, unknown> };
      expect(body.data).toMatchObject({
        token: "invite-id-token",
        tokenKind: "firebase_id_token",
        refreshToken: "invite-refresh",
        expiresIn: 3600,
      });
      expect(googleFetch).toHaveBeenCalledTimes(1);
      // The custom token goes to Google only; it is never in the response.
      const googleCalls = googleFetch.mock.calls as unknown as Array<[string, RequestInit]>;
      const sentToGoogle = JSON.parse(String(googleCalls[0]![1].body)) as { token: string };
      expect(sentToGoogle.token.split(".")).toHaveLength(3);
      expect(JSON.stringify(body)).not.toContain(sentToGoogle.token);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns 401 AUTH_EXCHANGE_FAILED when the token exchange fails, and the invitation stays accepted", async () => {
    const trainer = await createTrainerSession("invite-fbfail-coach@example.com");
    const recipientEmail = "invite-fbfail-trainee@example.com";
    const invite = await createInvitation(trainer.cookie, recipientEmail);
    const otpProof = await inviteOtpProof(recipientEmail);
    const env = await firebaseEnv();

    const googleFetch = vi.fn(async () =>
      Response.json(
        { error: { code: 400, message: "INVALID_CUSTOM_TOKEN google-detail-xyz" } },
        { status: 400 },
      ),
    );
    vi.stubGlobal("fetch", googleFetch);
    let status = 0;
    let body: { error?: { code: string; message: string } } = {};
    let logs = "";
    try {
      logs = await captureConsole(async () => {
        const accept = await app.request(
          "/invitations/accept",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: invite.data.token,
              password: "Str0ng-enough",
              otpProof,
              displayName: "Invite Trainee",
            }),
          },
          env,
        );
        status = accept.status;
        body = (await accept.json()) as typeof body;
      });
    } finally {
      vi.unstubAllGlobals();
    }

    expect(status).toBe(401);
    expect(body.error?.code).toBe("AUTH_EXCHANGE_FAILED");
    expect(googleFetch).toHaveBeenCalledTimes(1);
    const googleCalls = googleFetch.mock.calls as unknown as Array<[string, RequestInit]>;
    const customToken = (JSON.parse(String(googleCalls[0]![1].body)) as { token: string }).token;
    // The capture sees Error objects too, so a logged error could not hide a leak.
    const probe = await captureConsole(async () => {
      console.error("probe", new Error("probe-detail"));
    });
    expect(probe).toContain("probe-detail");
    // Neither the error body nor the logs carry tokens, the password or Google's response.
    for (const secret of [customToken, invite.data.token, otpProof, "Str0ng-enough", "google-detail-xyz"]) {
      expect(JSON.stringify(body)).not.toContain(secret);
      expect(logs).not.toContain(secret);
    }

    // The account and relationship were created; the user can sign in with a code.
    const tokenHash = await sha256Hex(invite.data.token);
    const [row] = await db
      .select()
      .from(schema.clientInvitations)
      .where(eq(schema.clientInvitations.tokenHash, tokenHash));
    expect(row?.status).toBe("accepted");
    expect(row?.acceptedUserId).toBeTruthy();
    const relationships = await db
      .select()
      .from(schema.coachingRelationships)
      .where(eq(schema.coachingRelationships.invitationId, row!.id));
    expect(relationships).toHaveLength(1);
    expect(relationships[0]?.status).toBe("active");
    expect(relationships[0]?.traineeUserId).toBe(row?.acceptedUserId);
  });

  it("returns the test-mode token response unchanged (no refresh fields, no Google call)", async () => {
    const trainer = await createTrainerSession("invite-testmode-coach@example.com");
    const recipientEmail = "invite-testmode-trainee@example.com";
    const invite = await createInvitation(trainer.cookie, recipientEmail);
    const otpProof = await inviteOtpProof(recipientEmail);
    const googleFetch = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", googleFetch);
    try {
      const accept = await app.request(
        "/invitations/accept",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: invite.data.token,
            password: "Str0ng-enough",
            otpProof,
            displayName: "Invite Trainee",
          }),
        },
        testEnv(),
      );
      expect(accept.status).toBe(200);
      const body = (await accept.json()) as { data: Record<string, unknown> };
      expect(Object.keys(body.data).sort()).toEqual(
        ["relationshipId", "token", "tokenKind", "userId"],
      );
      expect(body.data.tokenKind).toBe("test_id_token");
      expect(googleFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns 409 MOBILE_IN_USE for another account's number, and the same invite then works with a free one", async () => {
    const trainer = await createTrainerSession("invite-mobile-coach@example.com");
    const join = async (recipientEmail: string, inviteToken: string, mobileE164: string) => {
      const otpProof = await inviteOtpProof(recipientEmail);
      return app.request(
        "/invitations/accept",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: inviteToken,
            password: "Str0ng-enough",
            otpProof,
            displayName: "Invite Trainee",
            mobileE164,
          }),
        },
        testEnv(),
      );
    };
    const first = await createInvitation(trainer.cookie, "invite-mobile-one@example.com");
    const second = await createInvitation(trainer.cookie, "invite-mobile-two@example.com");
    expect(
      (await join("invite-mobile-one@example.com", first.data.token, "+919812300001")).status,
    ).toBe(200);

    const taken = await join("invite-mobile-two@example.com", second.data.token, "+919812300001");
    expect(taken.status).toBe(409);
    const body = (await taken.json()) as { error: { code: string; message: string } };
    expect(body.error).toMatchObject({
      code: "MOBILE_IN_USE",
      message: "Another FitBud account already uses this mobile number.",
    });

    expect(
      (await join("invite-mobile-two@example.com", second.data.token, "+919812300002")).status,
    ).toBe(200);
  });

  describe("the invited email already has an account", () => {
    const EMAIL = "invite-again-client@example.com";
    const PASSWORD = "Str0ng-enough";

    const post = (path: string, body: unknown, bearer?: string) =>
      app.request(
        path,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
          },
          body: JSON.stringify(body),
        },
        testEnv(),
      );
    const joinSignedOut = async (token: string, over: Record<string, unknown> = {}) =>
      post("/invitations/accept", {
        token,
        password: PASSWORD,
        otpProof: await inviteOtpProof(EMAIL),
        displayName: "Meera Iyer",
        ...over,
      });
    const invitationRow = async (id: string) =>
      (await db.select().from(schema.clientInvitations).where(eq(schema.clientInvitations.id, id)))[0]!;
    /** Everything a join writes, to compare before and after a refusal. */
    const written = async () => ({
      users: await db.select().from(schema.users),
      identities: await db.select().from(schema.userIdentities),
      roles: await db.select().from(schema.userRoles),
      trainees: await db.select().from(schema.traineeProfiles),
      relationships: await db.select().from(schema.coachingRelationships),
      agreements: await db.select().from(schema.legalAgreements),
    });

    /** The first coach's coaching, ended from their side: only a coach can. */
    const endCoaching = async (cookie: string, relationshipId: string) =>
      app.request(
        `/relationships/${relationshipId}/end`,
        {
          method: "POST",
          headers: {
            Cookie: cookie,
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({}),
        },
        testEnv(),
      );

    it("signed out: 409 ACCOUNT_EXISTS, nothing written, invite still pending; signed in, once the first coaching has ended: joined", async () => {
      const coachA = await createTrainerSession("invite-again-coach-a@example.com");
      const coachB = await createTrainerSession("invite-again-coach-b@example.com");
      const first = await createInvitation(coachA.cookie, EMAIL);
      const joined = await joinSignedOut(first.data.token, { mobileE164: "+919812300011" });
      expect(joined.status).toBe(200);
      const { userId, relationshipId } = (
        (await joined.json()) as { data: { userId: string; relationshipId: string } }
      ).data;
      expect((await endCoaching(coachA.cookie, relationshipId)).status).toBe(200);

      const second = await createInvitation(coachB.cookie, EMAIL);
      const before = await written();
      // Their own number too: the account is the answer, not the number.
      const refused = await joinSignedOut(second.data.token, {
        password: "An0ther-password",
        mobileE164: "+919812300011",
      });
      expect(refused.status).toBe(409);
      expect(((await refused.json()) as { error: unknown }).error).toMatchObject({
        code: "ACCOUNT_EXISTS",
        message: "This email already has a FitBud account. Sign in to join your coach.",
      });
      expect(await written()).toEqual(before);
      expect(await invitationRow(second.data.id)).toMatchObject({
        status: "pending",
        acceptedUserId: null,
      });

      // The password they had still signs them in, and the same invite joins them.
      const login = await post("/auth/login", { identifier: EMAIL, password: PASSWORD });
      expect(login.status).toBe(200);
      const session = ((await login.json()) as { data: { token: string; userId: string } }).data;
      expect(session.userId).toBe(userId);
      const accepted = await post(
        "/invitations/accept",
        { token: second.data.token },
        session.token,
      );
      expect(accepted.status).toBe(200);
      expect(await invitationRow(second.data.id)).toMatchObject({
        status: "accepted",
        acceptedUserId: userId,
      });
      const after = await written();
      expect(after.users).toHaveLength(before.users.length);
      expect(
        after.relationships
          .filter((row) => row.traineeUserId === userId && row.status === "active")
          .map((row) => row.invitationId),
      ).toEqual([second.data.id]);
    });

    it("with an active coach: 409 ALREADY_COACHED, nothing written; the same invite joins once that coaching ends", async () => {
      const coachA = await createTrainerSession("invite-again-coach-a@example.com");
      const coachB = await createTrainerSession("invite-again-coach-b@example.com");
      const first = await createInvitation(coachA.cookie, EMAIL);
      const joined = await joinSignedOut(first.data.token);
      const { token, relationshipId } = (
        (await joined.json()) as { data: { token: string; relationshipId: string } }
      ).data;
      const second = await createInvitation(coachB.cookie, EMAIL);
      const accept = () =>
        post(
          "/invitations/accept",
          { token: second.data.token, displayName: "Someone Else", timezone: "Asia/Tokyo" },
          token,
        );

      const before = await written();
      const refused = async () => {
        const response = await accept();
        expect(response.status).toBe(409);
        expect(((await response.json()) as { error: unknown }).error).toMatchObject({
          code: "ALREADY_COACHED",
          message:
            "You already have a coach. That coaching has to end before you can start with another coach.",
        });
        expect(await invitationRow(second.data.id)).toMatchObject({
          status: "pending",
          acceptedUserId: null,
        });
      };
      await refused();
      expect(await written()).toEqual(before);

      // Paused is still their client.
      const paused = await app.request(
        `/relationships/${relationshipId}/pause`,
        {
          method: "POST",
          headers: { Cookie: coachA.cookie, "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
        testEnv(),
      );
      expect(paused.status).toBe(200);
      await refused();

      expect((await endCoaching(coachA.cookie, relationshipId)).status).toBe(200);
      expect((await accept()).status).toBe(200);
      expect(await invitationRow(second.data.id)).toMatchObject({ status: "accepted" });
    });

    it("a second invite from the coach they already have still works", async () => {
      const coach = await createTrainerSession("invite-again-coach-a@example.com");
      const first = await createInvitation(coach.cookie, EMAIL);
      const joined = await joinSignedOut(first.data.token);
      const { token, relationshipId } = (
        (await joined.json()) as { data: { token: string; relationshipId: string } }
      ).data;
      const again = await createInvitation(coach.cookie, EMAIL, "inv-again");
      expect(again.data.id).not.toBe(first.data.id);
      const accepted = await post("/invitations/accept", { token: again.data.token }, token);
      expect(accepted.status).toBe(200);
      expect(
        ((await accepted.json()) as { data: { relationship: { id: string } } }).data.relationship.id,
      ).toBe(relationshipId);
    });

    it("is said only after the email is proven", async () => {
      const coachA = await createTrainerSession("invite-again-coach-a@example.com");
      const coachB = await createTrainerSession("invite-again-coach-b@example.com");
      const first = await createInvitation(coachA.cookie, EMAIL);
      expect((await joinSignedOut(first.data.token)).status).toBe(200);
      const second = await createInvitation(coachB.cookie, EMAIL);
      const someoneElse = await inviteOtpProof("invite-again-other@example.com");
      for (const otpProof of ["not-a-proof", someoneElse]) {
        const response = await joinSignedOut(second.data.token, { otpProof });
        expect(response.status).toBe(401);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
          "OTP_PROOF_INVALID",
        );
      }
    });

    it("a join that stopped halfway can still be finished with the same invite, unless someone else coaches them by then", async () => {
      const coach = await createTrainerSession("invite-again-coach-a@example.com");
      const coachB = await createTrainerSession("invite-again-coach-b@example.com");
      const invite = await createInvitation(coach.cookie, EMAIL);
      // What an earlier try leaves when it stops after the account was written.
      const at = "2026-12-29T10:00:00.000Z";
      const halfJoined = crypto.randomUUID();
      await db.insert(schema.users).values({
        id: halfJoined,
        firebaseUid: `invite-${invite.data.id}`,
        accountState: "active",
        timezone: "UTC",
        createdAt: at,
        updatedAt: at,
      });
      await db.insert(schema.userIdentities).values({
        userId: halfJoined,
        email: EMAIL,
        emailNorm: EMAIL,
        createdAt: at,
        updatedAt: at,
      });
      // Signed in after that, with someone else's invite.
      const other = await createInvitation(coachB.cookie, EMAIL);
      const joined = await post(
        "/invitations/accept",
        { token: other.data.token },
        createTestIdToken(`invite-${invite.data.id}`, EMAIL),
      );
      expect(joined.status).toBe(200);
      const before = await written();
      const refused = await joinSignedOut(invite.data.token);
      expect(refused.status).toBe(409);
      expect(((await refused.json()) as { error: { code: string } }).error.code).toBe(
        "ALREADY_COACHED",
      );
      expect(await written()).toEqual(before);
      const { relationship } = (
        (await joined.json()) as { data: { relationship: { id: string } } }
      ).data;
      expect((await endCoaching(coachB.cookie, relationship.id)).status).toBe(200);

      const response = await joinSignedOut(invite.data.token);
      expect(response.status).toBe(200);
      expect(((await response.json()) as { data: { userId: string } }).data.userId).toBe(
        halfJoined,
      );
    });
  });

  it("returns 409 INVITATION_EXPIRED for an expired token", async () => {
    const trainer = await createTrainerSession("invite-exp-coach@example.com");
    const invite = await createInvitation(trainer.cookie, "invite-exp@example.com");
    const tokenHash = await sha256Hex(invite.data.token);
    await db
      .update(schema.clientInvitations)
      .set({
        expiresAt: "2000-01-01T00:00:00.000Z",
        status: "pending",
      })
      .where(eq(schema.clientInvitations.tokenHash, tokenHash));

    const traineeToken = createTestIdToken(
      "invite-exp-trainee",
      "invite-exp@example.com",
    );
    const response = await app.request(
      "/invitations/accept",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${traineeToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token: invite.data.token }),
      },
      testEnv(),
    );
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INVITATION_EXPIRED");
  });

  it("returns 410 INVITATION_REVOKED for a revoked token", async () => {
    const trainer = await createTrainerSession("invite-rev-coach@example.com");
    const invite = await createInvitation(trainer.cookie, "invite-rev@example.com");
    const revoked = await app.request(
      `/invitations/${invite.data.id}/revoke`,
      {
        method: "POST",
        headers: { Cookie: trainer.cookie, "Content-Type": "application/json" },
      },
      testEnv(),
    );
    expect(revoked.status).toBe(200);

    const response = await app.request(
      "/invitations/accept",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: invite.data.token }),
      },
      testEnv(),
    );
    expect(response.status).toBe(410);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INVITATION_REVOKED");
  });
});

describe("invitations accept: stored timezone (CU20)", () => {
  let db: Db;
  let close: () => void;

  beforeEach(async () => {
    const handle = await createMemoryDb();
    db = handle.db;
    close = handle.close;
    setTestDbOverride(db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    close();
  });

  async function accept(token: string, timezone: string) {
    return app.request(
      "/invitations/accept",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          password: "Str0ng-enough",
          otpProof: await inviteOtpProof(RECIPIENTS.get(token)!),
          displayName: "Invite Trainee",
          timezone,
        }),
      },
      testEnv(),
    );
  }

  const RECIPIENTS = new Map<string, string>();

  async function invite(slug: string): Promise<string> {
    const trainer = await createTrainerSession(`tz-${slug}-coach@example.com`);
    const recipientEmail = `tz-${slug}-trainee@example.com`;
    const created = await createInvitation(trainer.cookie, recipientEmail);
    RECIPIENTS.set(created.data.token, recipientEmail);
    return created.data.token;
  }

  it("rejects a timezone that is not a resolvable IANA zone, and writes nothing", async () => {
    const token = await invite("bad");
    const response = await accept(token, "lol");

    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("INVALID_TIMEZONE");
    // Static text, so a client can show it as-is (D-W3b-7): it repeats nothing
    // from the request.
    expect(body.error.message).toBe("Timezone is not a valid IANA zone.");
    expect(body.error.message).not.toContain("lol");

    // The invitation is untouched and no user carries the rejected value.
    const invitations = await db
      .select()
      .from(schema.clientInvitations)
      .where(eq(schema.clientInvitations.tokenHash, await sha256Hex(token)));
    expect(invitations[0]?.status).toBe("pending");
    const users = await db.select().from(schema.users);
    expect(users.map((user) => user.timezone)).not.toContain("lol");
  });

  it("accepts a valid IANA zone and stores it", async () => {
    const token = await invite("good");
    const response = await accept(token, "Asia/Kolkata");

    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { userId: string } };
    const stored = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, body.data.userId));
    expect(stored[0]?.timezone).toBe("Asia/Kolkata");
  });

  it("accepts a request with no timezone at all", async () => {
    const trainer = await createTrainerSession("tz-none-coach@example.com");
    const recipientEmail = "tz-none-trainee@example.com";
    const created = await createInvitation(trainer.cookie, recipientEmail);
    const response = await app.request(
      "/invitations/accept",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: created.data.token,
          password: "Str0ng-enough",
          otpProof: await inviteOtpProof(recipientEmail),
          displayName: "Invite Trainee",
        }),
      },
      testEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { userId: string } };
    const stored = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, body.data.userId));
    expect(stored[0]?.timezone).toBe("UTC");
  });
});
