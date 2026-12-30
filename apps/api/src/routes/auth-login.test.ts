import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createLocalJWKSet,
  decodeJwt,
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
} from "jose";
import { setFirebaseJwksForTests } from "../auth/firebase.js";
import { hashPassword } from "../auth/password.js";
import { app } from "../index.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import { createId, nowIso } from "../lib/crypto.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import * as schema from "../db/schema.js";
import type { Env } from "../types.js";
import { createMemoryDb } from "../test-support/memory-db.js";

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

function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: dummyD1(),
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    ENVIRONMENT: "local",
    EMAIL_PROVIDER: "dev_sink",
    ...overrides,
  };
}

async function seedPasswordUser(
  db: Db,
  email: string,
  password: string,
  options?: { failedLoginCount?: number; lockedUntil?: string | null },
) {
  const userId = createId();
  const timestamp = nowIso();
  const passwordHash = await hashPassword(password);
  await db.insert(schema.users).values({
    id: userId,
    firebaseUid: `login-${email}`,
    accountState: "active",
    timezone: "UTC",
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.insert(schema.userIdentities).values({
    userId,
    email,
    emailNorm: email.toLowerCase(),
    mobileE164: null,
    passwordHash,
    passwordUpdatedAt: timestamp,
    failedLoginCount: options?.failedLoginCount ?? 0,
    lockedUntil: options?.lockedUntil ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await db.insert(schema.userRoles).values({
    id: createId(),
    userId,
    role: "trainee",
    createdAt: timestamp,
  });
  await db.insert(schema.traineeProfiles).values({
    id: createId(),
    userId,
    displayName: "Test Trainee",
    dateOfBirth: null,
    gender: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  return { userId, email };
}

describe("auth login routes", () => {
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

  it("logs in with a valid password", async () => {
    const password = "Str0ng-enough";
    await seedPasswordUser(db, "login-ok@example.com", password);
    const response = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "login-ok@example.com",
          password,
        }),
      },
      testEnv(),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { token: string; userId: string } };
    expect(body.data.token).toBeTruthy();
    expect(body.data.userId).toBeTruthy();
  });

  it("returns generic 401 for an unknown user", async () => {
    const response = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "missing@example.com",
          password: "whatever-12",
        }),
      },
      testEnv(),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("locks the account after ten failed attempts", async () => {
    const password = "Str0ng-enough";
    const { email } = await seedPasswordUser(db, "lock@example.com", password);
    for (let i = 0; i < 10; i += 1) {
      const attempt = await app.request(
        "/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: email, password: "wrong-pass1" }),
        },
        testEnv(),
      );
      expect(attempt.status).toBe(401);
    }
    const locked = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email, password }),
      },
      testEnv(),
    );
    expect(locked.status).toBe(401);
    const rows = await db
      .select()
      .from(schema.userIdentities)
      .where(eq(schema.userIdentities.emailNorm, email.toLowerCase()));
    expect(rows[0]?.failedLoginCount).toBeGreaterThanOrEqual(10);
    expect(rows[0]?.lockedUntil).toBeTruthy();
  });

  it("rate limits by IP after thirty attempts", async () => {
    const password = "Str0ng-enough";
    await seedPasswordUser(db, "rate@example.com", password);
    let saw429 = false;
    for (let i = 0; i < 35; i += 1) {
      const response = await app.request(
        "/auth/login",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "CF-Connecting-IP": "203.0.113.50",
          },
          body: JSON.stringify({
            identifier: "rate@example.com",
            password: "wrong-pass1",
          }),
        },
        testEnv(),
      );
      if (response.status === 429) {
        saw429 = true;
        const body = (await response.json()) as { error: { code: string } };
        expect(body.error.code).toBe("RATE_LIMITED");
        break;
      }
    }
    expect(saw429).toBe(true);
  });

  it("returns a generic OTP start response for unknown and known identifiers", async () => {
    await seedPasswordUser(db, "otp-known@example.com", "Str0ng-enough");
    const unknown = await app.request(
      "/auth/otp/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "otp-unknown@example.com",
          purpose: "login",
        }),
      },
      testEnv(),
    );
    expect(unknown.status).toBe(202);
    const unknownBody = await unknown.json();
    expect(unknownBody).toEqual({
      data: { sent: true, channels: ["email"] },
    });

    const known = await app.request(
      "/auth/otp/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "otp-known@example.com",
          purpose: "login",
        }),
      },
      testEnv(),
    );
    expect(known.status).toBe(202);
    const knownBody = await known.json();
    expect(knownBody).toMatchObject({
      data: { sent: true, channels: ["email"] },
    });
  });

  it.each(["", " ", "   \t  ", "ab"])(
    "rejects reset OTP start for a blank or too-short identifier (%j) before any OTP work",
    async (identifier) => {
      await seedPasswordUser(db, "reset-guard@example.com", "Str0ng-enough");
      const res = await app.request(
        "/auth/otp/start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, purpose: "reset" }),
        },
        testEnv(),
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        error: { code: "INVALID_REQUEST", message: "Invalid request." },
      });
      expect(await db.select().from(schema.authOtps)).toHaveLength(0);
      expect(await db.select().from(schema.devMailOutbox)).toHaveLength(0);
    },
  );

  it("still starts a reset for a known identifier and keeps the generic 202 for an unknown one", async () => {
    await seedPasswordUser(db, "reset-ok@example.com", "Str0ng-enough");
    const start = (identifier: string) =>
      app.request(
        "/auth/otp/start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, purpose: "reset" }),
        },
        testEnv(),
      );
    const known = await start("  reset-ok@example.com  ");
    expect(known.status).toBe(202);
    expect(await known.json()).toEqual({ data: { sent: true, channels: ["email"] } });
    expect(await db.select().from(schema.authOtps)).toHaveLength(1);

    const unknown = await start("reset-nobody@example.com");
    expect(unknown.status).toBe(202);
    expect(await unknown.json()).toEqual({ data: { sent: true, channels: ["email"] } });
    expect(await db.select().from(schema.authOtps)).toHaveLength(1);
  });

  it("keeps the generic OTP start response when ZeptoMail fails for a known user", async () => {
    await seedPasswordUser(db, "otp-mailfail@example.com", "Str0ng-enough");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const start = (identifier: string) =>
        app.request(
          "/auth/otp/start",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier, purpose: "login" }),
          },
          testEnv({ EMAIL_PROVIDER: "zeptomail", ZEPTOMAIL_TOKEN: "zepto-test-token-do-not-log" }),
        );
      const known = await start("otp-mailfail@example.com");
      const unknown = await start("otp-nobody@example.com");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(known.status).toBe(202);
      expect(await known.json()).toEqual(await unknown.json());
      const logged = warn.mock.calls.map((call) => String(call[0])).join("\n");
      expect(logged).toContain("Email send failed");
      expect(logged).not.toContain("otp-mailfail@example.com");
      expect(logged).not.toContain("zepto-test-token-do-not-log");
    } finally {
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("keeps the generic OTP start response when the ZeptoMail token is missing", async () => {
    await seedPasswordUser(db, "otp-notoken@example.com", "Str0ng-enough");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const start = (identifier: string) =>
        app.request(
          "/auth/otp/start",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier, purpose: "login" }),
          },
          testEnv({ EMAIL_PROVIDER: "zeptomail" }),
        );
      const known = await start("otp-notoken@example.com");
      const unknown = await start("otp-nobody-2@example.com");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(known.status).toBe(202);
      expect(await known.json()).toEqual(await unknown.json());
      expect(warn.mock.calls.map((call) => String(call[0])).join("\n")).toContain("EMAIL_PROVIDER_NOT_CONFIGURED");
    } finally {
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("still sets the password when the password-changed email fails", async () => {
    const password = "Str0ng-enough";
    const { email } = await seedPasswordUser(db, "pw-mailfail@example.com", password);
    const login = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email, password }),
      },
      testEnv(),
    );
    const { data } = (await login.json()) as { data: { token: string } };
    const realFetch = globalThis.fetch;
    const zepto = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("zeptomail") ? zepto() : realFetch(input, init)) as typeof fetch);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const response = await app.request(
        "/auth/password/set",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${data.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword: password, newPassword: "An0ther-Str0ng-Passw0rd!" }),
        },
        testEnv({ EMAIL_PROVIDER: "zeptomail", ZEPTOMAIL_TOKEN: "zepto-test-token-do-not-log" }),
      );
      expect(zepto).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(200);
      const relogin = await app.request(
        "/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: email, password: "An0ther-Str0ng-Passw0rd!" }),
        },
        testEnv(),
      );
      expect(relogin.status).toBe(200);
      const logged = warn.mock.calls.map((call) => String(call[0])).join("\n");
      expect(logged).toContain("Email send failed");
      expect(logged).not.toContain(email);
    } finally {
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("still resets the password when the password-changed email fails", async () => {
    const { email } = await seedPasswordUser(db, "reset-mailfail@example.com", "Str0ng-enough");
    const post = (path: string, body: unknown, env: Env = testEnv()) =>
      app.request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, env);

    // Real reset flow on the dev sink: OTP start -> code from the outbox -> verify -> proof.
    expect((await post("/auth/otp/start", { identifier: email, purpose: "reset" })).status).toBe(202);
    const [mail] = await db.select().from(schema.devMailOutbox);
    const code = /\b(\d{6})\b/.exec(mail!.textBody)![1]!;
    const verify = await post("/auth/otp/verify", { identifier: email, purpose: "reset", code });
    expect(verify.status).toBe(200);
    const { data: proof } = (await verify.json()) as { data: { resetProof: string } };

    const realFetch = globalThis.fetch;
    const zepto = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("zeptomail") ? zepto() : realFetch(input, init)) as typeof fetch);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const reset = await post(
        "/auth/password/reset",
        { resetProof: proof.resetProof, newPassword: "Reset-Str0ng-Passw0rd!" },
        testEnv({ EMAIL_PROVIDER: "zeptomail", ZEPTOMAIL_TOKEN: "zepto-test-token-do-not-log" }),
      );
      expect(zepto).toHaveBeenCalledTimes(1);
      expect(reset.status).toBe(200);
      expect((await post("/auth/login", { identifier: email, password: "Reset-Str0ng-Passw0rd!" })).status).toBe(200);
      expect(warn.mock.calls.map((call) => String(call[0])).join("\n")).toContain("auth.credential_change_notice");
    } finally {
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  describe("a code asked for with the mobile number on the account (D-MFX1-40)", () => {
    const post = (path: string, body: unknown) =>
      app.request(
        path,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        testEnv(),
      );
    async function withMobile() {
      const { userId } = await seedPasswordUser(db, "asha@example.com", "Str0ng-enough");
      await db
        .update(schema.userIdentities)
        .set({ mobileE164: "+919812345678" })
        .where(eq(schema.userIdentities.userId, userId));
      return userId;
    }
    const sentCode = async () => {
      const mails = await db.select().from(schema.devMailOutbox);
      expect(mails.map((mail) => mail.toAddress)).toEqual(["asha@example.com"]);
      return /\b(\d{6})\b/.exec(mails[0]!.textBody)![1]!;
    };

    it("goes to the account's email and signs in with the number", async () => {
      const userId = await withMobile();
      // As people type it, not only +91….
      const started = await post("/auth/otp/start", {
        identifier: "98123 45678",
        purpose: "login",
      });
      expect(started.status).toBe(202);
      expect(await started.json()).toEqual({ data: { sent: true, channels: ["email"] } });

      const verified = await post("/auth/otp/verify", {
        identifier: "+91 98123 45678",
        purpose: "login",
        code: await sentCode(),
      });
      expect(verified.status).toBe(200);
      expect(await verified.json()).toMatchObject({ data: { purpose: "login", userId } });
    });

    it("resets the password too", async () => {
      await withMobile();
      const identifier = "9812345678";
      await post("/auth/otp/start", { identifier, purpose: "reset" });
      const verified = await post("/auth/otp/verify", {
        identifier,
        purpose: "reset",
        code: await sentCode(),
      });
      const { data } = (await verified.json()) as { data: { resetProof: string } };
      const newPassword = "Reset-Str0ng-Passw0rd!";
      const reset = await post("/auth/password/reset", {
        resetProof: data.resetProof,
        newPassword,
      });
      expect(reset.status).toBe(200);
      expect((await post("/auth/login", { identifier, password: newPassword })).status).toBe(200);
    });

    it("answers the same and sends nothing for a number nobody has, or for an invite", async () => {
      await withMobile();
      for (const body of [
        { identifier: "9700000000", purpose: "login" },
        { identifier: "9812345678", purpose: "invite" },
      ]) {
        const started = await post("/auth/otp/start", body);
        expect(started.status).toBe(202);
        expect(await started.json()).toEqual({ data: { sent: true, channels: ["email"] } });
      }
      expect(await db.select().from(schema.devMailOutbox)).toEqual([]);
      expect(await db.select().from(schema.authOtps)).toEqual([]);
    });
  });

  it("returns generic OTP invalid for a bad verify attempt", async () => {
    await seedPasswordUser(db, "otp-verify@example.com", "Str0ng-enough");
    const response = await app.request(
      "/auth/otp/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "otp-verify@example.com",
          purpose: "login",
          code: "000000",
        }),
      },
      testEnv(),
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("OTP_INVALID");
  });

  it("rejects breached passwords on set", async () => {
    const password = "Str0ng-enough";
    const { email, userId } = await seedPasswordUser(db, "breach@example.com", password);
    const login = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email, password }),
      },
      testEnv(),
    );
    expect(login.status).toBe(200);
    const loginBody = (await login.json()) as { data: { token: string } };
    const response = await app.request(
      "/auth/password/set",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${loginBody.data.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ newPassword: "password" }),
      },
      testEnv(),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("PASSWORD_BREACHED");
    const rows = await db
      .select()
      .from(schema.userIdentities)
      .where(eq(schema.userIdentities.userId, userId));
    expect(rows[0]?.passwordHash).toBeTruthy();
  });

  it("returns 500 RUNTIME_MISCONFIGURED when test auth runs outside local", async () => {
    // The guard logs the misconfiguration (names only); the Z12-35 console gate needs
    // the test to expect that log line.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await app.request(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "any@example.com",
          password: "whatever-12",
        }),
      },
      testEnv({ ENVIRONMENT: "production" }),
    );
    expect(response.status).toBe(500);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("RUNTIME_MISCONFIGURED");
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('"message":"RUNTIME_MISCONFIGURED"'));
    errors.mockRestore();
  });

  it("refuses test bearer tokens outside local with RUNTIME_MISCONFIGURED", async () => {
    const response = await app.request(
      "/me",
      { headers: { Authorization: "Bearer test.eyJ1aWQiOiJ4In0" } },
      testEnv({ ENVIRONMENT: "preview" }),
    );
    expect(response.status).toBe(500);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("RUNTIME_MISCONFIGURED");
  });

  it("offers WhatsApp OTP for a mobile identifier in local when wa_otp is on", async () => {
    const response = await app.request(
      "/auth/otp/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "+919876543210", purpose: "login" }),
      },
      testEnv({ FLAG_WA_OTP: "true" }),
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ data: { sent: true, channels: ["whatsapp"] } });
  });

  it("is email-only outside local even when wa_otp is on", async () => {
    const response = await app.request(
      "/auth/otp/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "+919876543210", purpose: "login" }),
      },
      testEnv({
        ENVIRONMENT: "staging",
        AUTH_MODE: "firebase",
        PUSH_PROVIDER_MODE: "expo",
        EMAIL_PROVIDER: "disabled",
        FLAG_WA_OTP: "true",
      }),
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ data: { sent: true, channels: ["email"] } });
  });

  it("uses email-only channels for mobile OTP when wa_otp is off", async () => {
    const response = await app.request(
      "/auth/otp/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "+919876543210",
          purpose: "login",
        }),
      },
      testEnv({ FLAG_WA_OTP: "false" }),
    );
    expect(response.status).toBe(202);
    const body = await response.json();
    expect(body).toEqual({ data: { sent: true, channels: ["email"] } });
  });
});

describe("auth routes with AUTH_MODE=firebase", () => {
  const PROJECT_ID = "fitbud-local";
  const WEB_API_KEY = "test-web-api-key";
  const SIGN_IN_URL = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${WEB_API_KEY}`;
  const REFRESH_URL = `https://securetoken.googleapis.com/v1/token?key=${WEB_API_KEY}`;

  let db: Db;
  let close: () => void;
  let serviceAccountJson: string;
  let idTokenKey: CryptoKey;
  let googleFetch: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;
  let googleFails: boolean;

  function firebaseEnv(overrides: Partial<Env> = {}): Env {
    return testEnv({
      AUTH_MODE: "firebase",
      FIREBASE_PROJECT_ID: PROJECT_ID,
      FIREBASE_SERVICE_ACCOUNT_JSON: serviceAccountJson,
      FIREBASE_WEB_API_KEY: WEB_API_KEY,
      ...overrides,
    });
  }

  /** A real Firebase-shaped ID token signed by the local key the API trusts in tests. */
  async function signIdToken(uid: string, email?: string): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ auth_time: now, ...(email ? { email } : {}) })
      .setProtectedHeader({ alg: "RS256", kid: "local-key-1", typ: "JWT" })
      .setIssuer(`https://securetoken.google.com/${PROJECT_ID}`)
      .setAudience(PROJECT_ID)
      .setSubject(uid)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(idTokenKey);
  }

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  function post(path: string, body: unknown, env: Env, headers: Record<string, string> = {}) {
    return app.request(
      path,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      },
      env,
    );
  }

  beforeAll(async () => {
    const serviceAccount = await generateKeyPair("RS256", { extractable: true });
    serviceAccountJson = JSON.stringify({
      client_email: "firebase-adminsdk@fitbud-local.iam.gserviceaccount.com",
      private_key: await exportPKCS8(serviceAccount.privateKey),
    });
    const idTokenPair = await generateKeyPair("RS256");
    idTokenKey = idTokenPair.privateKey;
    const jwk = { ...(await exportJWK(idTokenPair.publicKey)), kid: "local-key-1", alg: "RS256" };
    setFirebaseJwksForTests(createLocalJWKSet({ keys: [jwk] }));
  });

  afterAll(() => {
    setFirebaseJwksForTests(null);
  });

  beforeEach(async () => {
    const handle = await createMemoryDb();
    db = handle.db;
    close = handle.close;
    setTestDbOverride(db);
    googleFails = false;
    // Stands in for Google: exchanges a custom token for an ID token for the same uid.
    googleFetch = vi.fn(async (url: string, init: RequestInit) => {
      if (googleFails) {
        return jsonResponse({ error: { code: 400, message: "INVALID_CUSTOM_TOKEN" } }, 400);
      }
      if (url === SIGN_IN_URL) {
        const { token } = JSON.parse(init.body as string) as { token: string };
        const claims = decodeJwt(token) as { uid: string; claims: { email?: string } };
        return jsonResponse({
          idToken: await signIdToken(claims.uid, claims.claims.email),
          refreshToken: `refresh-for-${claims.uid}`,
          expiresIn: "3600",
        });
      }
      if (url === REFRESH_URL) {
        return jsonResponse({
          id_token: "refreshed-id-token",
          refresh_token: "rotated-refresh-token",
          expires_in: "3600",
        });
      }
      return new Response("unexpected", { status: 500 });
    });
    vi.stubGlobal("fetch", googleFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setTestDbOverride(null);
    close();
  });

  it("login returns an exchanged ID token that authenticates /me", async () => {
    const password = "Str0ng-enough";
    const { email, userId } = await seedPasswordUser(db, "firebase-login@example.com", password);

    const login = await post("/auth/login", { identifier: email, password }, firebaseEnv());
    expect(login.status).toBe(200);
    const body = (await login.json()) as {
      data: { token: string; tokenKind: string; refreshToken: string; expiresIn: number; userId: string };
    };
    expect(body.data).toMatchObject({
      tokenKind: "firebase_id_token",
      refreshToken: `refresh-for-login-${email}`,
      expiresIn: 3600,
      userId,
    });

    expect(googleFetch).toHaveBeenCalledTimes(1);
    const [url, init] = googleFetch.mock.calls[0]!;
    expect(url).toBe(SIGN_IN_URL);
    expect(init.method).toBe("POST");
    const exchangeBody = JSON.parse(init.body as string) as { token: string; returnSecureToken: boolean };
    expect(exchangeBody.returnSecureToken).toBe(true);
    expect(decodeJwt(exchangeBody.token)).toMatchObject({ uid: `login-${email}` });

    const me = await app.request(
      "/me",
      { headers: { Authorization: `Bearer ${body.data.token}`, "x-fitbud-role": "trainee" } },
      firebaseEnv(),
    );
    expect(me.status).toBe(200);
  });

  it("set-password returns a fresh exchanged token", async () => {
    const password = "Str0ng-enough";
    const { email } = await seedPasswordUser(db, "firebase-set@example.com", password);
    const bearer = await signIdToken(`login-${email}`, email);

    const response = await post(
      "/auth/password/set",
      { currentPassword: password, newPassword: "An0ther-strong-one" },
      firebaseEnv(),
      { Authorization: `Bearer ${bearer}`, "x-fitbud-role": "trainee" },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { tokenKind: string; refreshToken: string } };
    expect(body.data).toMatchObject({
      tokenKind: "firebase_id_token",
      refreshToken: `refresh-for-login-${email}`,
    });
  });

  it("OTP login returns an exchanged token", async () => {
    const { email } = await seedPasswordUser(db, "firebase-otp@example.com", "Str0ng-enough");
    await post("/auth/otp/start", { identifier: email, purpose: "login" }, testEnv());
    const mail = await app.request(`/dev/mail?to=${encodeURIComponent(email)}&limit=1`, {}, testEnv());
    const mailBody = (await mail.json()) as { data: { items: Array<{ textBody: string }> } };
    const code = mailBody.data.items[0]?.textBody.match(/\b(\d{6})\b/)?.[1];
    expect(code).toBeTruthy();

    const verify = await post(
      "/auth/otp/verify",
      { identifier: email, purpose: "login", code },
      firebaseEnv(),
    );
    expect(verify.status).toBe(200);
    const body = (await verify.json()) as { data: Record<string, unknown> };
    expect(body.data).toMatchObject({
      purpose: "login",
      tokenKind: "firebase_id_token",
      refreshToken: `refresh-for-login-${email}`,
      expiresIn: 3600,
    });
  });

  it("returns 401 AUTH_EXCHANGE_FAILED when Google rejects the exchange", async () => {
    const password = "Str0ng-enough";
    const { email } = await seedPasswordUser(db, "firebase-fail@example.com", password);
    googleFails = true;

    const response = await post("/auth/login", { identifier: email, password }, firebaseEnv());
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("AUTH_EXCHANGE_FAILED");
    expect(JSON.stringify(body)).not.toContain("INVALID_CUSTOM_TOKEN");
  });

  it("returns 503 AUTH_PROVIDER_NOT_CONFIGURED without a web API key", async () => {
    const password = "Str0ng-enough";
    const { email } = await seedPasswordUser(db, "firebase-nokey@example.com", password);

    const response = await post(
      "/auth/login",
      { identifier: email, password },
      firebaseEnv({ FIREBASE_WEB_API_KEY: undefined }),
    );
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("AUTH_PROVIDER_NOT_CONFIGURED");
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("refresh returns a new ID token and the rotated refresh token", async () => {
    const response = await post("/auth/refresh", { refreshToken: "refresh-token-1" }, firebaseEnv());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: {
        token: "refreshed-id-token",
        tokenKind: "firebase_id_token",
        refreshToken: "rotated-refresh-token",
        expiresIn: 3600,
      },
    });
    const [url, init] = googleFetch.mock.calls[0]!;
    expect(url).toBe(REFRESH_URL);
    expect(init.body).toBe("grant_type=refresh_token&refresh_token=refresh-token-1");
  });

  it("refresh returns 401 AUTH_REFRESH_FAILED when Google rejects the token", async () => {
    googleFails = true;
    const response = await post("/auth/refresh", { refreshToken: "expired-refresh" }, firebaseEnv());
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("AUTH_REFRESH_FAILED");
  });

  // A refused refresh token ends the session; an unreachable provider must not.
  // Both clients sign out only on 400/401/403 and retry anything else, so a
  // Google outage used to log every signed-in user out (W2 follow-up).
  it.each([
    { label: "a 500 from Google", status: 500 },
    { label: "a 503 from Google", status: 503 },
    { label: "an upstream rate limit", status: 429 },
    { label: "a restricted key or disabled API", status: 403 },
  ])("refresh returns 503 AUTH_PROVIDER_UNAVAILABLE on $label", async ({ status }) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("upstream", { status })),
    );
    const response = await post("/auth/refresh", { refreshToken: "r" }, firebaseEnv());
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
  });

  it("refresh returns 503 AUTH_PROVIDER_UNAVAILABLE when the provider is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network error");
      }),
    );
    const response = await post("/auth/refresh", { refreshToken: "r" }, firebaseEnv());
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
  });

  it("refresh returns 503 and no token when Google accepts but answers unusably", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ id_token: "only-an-id-token" })),
    );
    const response = await post("/auth/refresh", { refreshToken: "r" }, firebaseEnv());
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
    expect(JSON.stringify(body)).not.toContain("only-an-id-token");
  });

  it("refresh returns 400 for a missing refresh token", async () => {
    const response = await post("/auth/refresh", {}, firebaseEnv());
    expect(response.status).toBe(400);
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("rate limits refresh by IP on the 16th call", async () => {
    const headers = { "CF-Connecting-IP": "203.0.113.7" };
    for (let attempt = 1; attempt <= 15; attempt += 1) {
      const response = await post("/auth/refresh", { refreshToken: "r" }, firebaseEnv(), headers);
      expect(response.status).toBe(200);
    }
    const limited = await post("/auth/refresh", { refreshToken: "r" }, firebaseEnv(), headers);
    expect(limited.status).toBe(429);
    const body = (await limited.json()) as { error: { code: string } };
    expect(body.error.code).toBe("RATE_LIMITED");
  });

  it("refresh returns 400 REFRESH_NOT_SUPPORTED in test mode", async () => {
    const response = await post("/auth/refresh", { refreshToken: "r" }, testEnv());
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("REFRESH_NOT_SUPPORTED");
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("test-mode login keeps the { token, tokenKind, userId } shape", async () => {
    const password = "Str0ng-enough";
    const { email } = await seedPasswordUser(db, "test-shape@example.com", password);
    const response = await post("/auth/login", { identifier: email, password }, testEnv());
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Record<string, unknown> };
    expect(Object.keys(body.data)).toEqual(["token", "tokenKind", "userId"]);
    expect(body.data.tokenKind).toBe("test_id_token");
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("lists POST /auth/refresh in the OpenAPI document", async () => {
    const response = await app.request("/openapi.json", { method: "GET" }, testEnv());
    const document = (await response.json()) as { paths: Record<string, Record<string, unknown>> };
    expect(document.paths["/auth/refresh"]?.post).toBeTruthy();
  });
});
