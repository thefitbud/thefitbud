import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../index.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import { createTestIdToken } from "../auth/firebase.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import type { Env } from "../types.js";
import { createMemoryDb } from "../test-support/memory-db.js";
import { inviteWebContinueUrl, inviteWebOrigin } from "./invite-landing.js";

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
    APP_HOST: "localhost:5173",
    ...overrides,
  };
}

async function createTrainerSession(email: string, env: Env) {
  const token = createTestIdToken(`trainer-${email}`, email);
  const sessionResponse = await app.request(
    "/auth/session",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token, timezone: "Asia/Kolkata" }),
    },
    env,
  );
  expect(sessionResponse.status).toBe(200);
  const setCookie = sessionResponse.headers.get("set-cookie");
  return { cookie: setCookie!.split(";")[0]! };
}

async function createInvitation(trainerCookie: string, recipientEmail: string, env: Env) {
  const created = await app.request(
    "/invitations",
    {
      method: "POST",
      headers: {
        Cookie: trainerCookie,
        "Content-Type": "application/json",
        "Idempotency-Key": `landing-${recipientEmail}`,
      },
      body: JSON.stringify({ recipientEmail }),
    },
    env,
  );
  expect(created.status).toBe(200);
  return (await created.json()) as { data: { token: string } };
}

describe("inviteWebOrigin", () => {
  it("uses http for localhost and https otherwise", () => {
    expect(inviteWebOrigin("localhost:5173")).toBe("http://localhost:5173");
    expect(inviteWebOrigin("127.0.0.1:5173")).toBe("http://127.0.0.1:5173");
    expect(inviteWebOrigin("app-staging.thefitbud.com")).toBe(
      "https://app-staging.thefitbud.com",
    );
    expect(inviteWebOrigin("app.thefitbud.com")).toBe("https://app.thefitbud.com");
  });
});

describe("invite landing page", () => {
  let db: Db;
  let close: () => void;

  beforeEach(async () => {
    const handle = await createMemoryDb();
    db = handle.db;
    close = handle.close;
    setTestDbOverride(db);
    void db;
  });

  afterEach(() => {
    setTestDbOverride(null);
    close();
  });

  it("shows Join buttons with no localhost or meta refresh in production", async () => {
    const local = testEnv();
    const production = testEnv({
      ENVIRONMENT: "local",
      APP_HOST: "app.thefitbud.com",
    });
    const { cookie } = await createTrainerSession("coach.landing.prod@example.com", local);
    const email = "anita.landing.prod@example.com";
    const created = await createInvitation(cookie, email, local);
    const token = created.data.token;

    const landing = await app.request(`/i/${token}`, {}, production);
    expect(landing.status).toBe(200);
    const html = await landing.text();

    expect(html).toContain("Open in FitBud");
    expect(html).toContain("Continue on web");
    expect(html).not.toContain("localhost");
    expect(html).not.toContain("http-equiv=\"refresh\"");
    expect(html).not.toContain("apple-itunes-app");
    expect(html).toContain(
      `fitbud://invite/${encodeURIComponent(token)}?email=${encodeURIComponent(email)}`,
    );
    expect(html).toContain(
      `https://app.thefitbud.com/?invite=${encodeURIComponent(token)}&amp;email=${encodeURIComponent(email)}`,
    );
  });

  it("builds the Continue on web URL from APP_HOST for each env", async () => {
    const cases: Array<{ env: Partial<Env>; origin: string }> = [
      { env: { ENVIRONMENT: "local", APP_HOST: "localhost:5173" }, origin: "http://localhost:5173" },
      {
        env: { ENVIRONMENT: "staging", APP_HOST: "app-staging.thefitbud.com" },
        origin: "https://app-staging.thefitbud.com",
      },
      {
        env: { ENVIRONMENT: "production", APP_HOST: "app.thefitbud.com" },
        origin: "https://app.thefitbud.com",
      },
    ];

    const local = testEnv();
    for (const [index, row] of cases.entries()) {
      const env = testEnv({ ...row.env, ENVIRONMENT: "local" });
      const { cookie } = await createTrainerSession(
        `coach.landing.env${index}@example.com`,
        local,
      );
      const email = `anita.landing.env${index}@example.com`;
      const created = await createInvitation(cookie, email, local);
      const html = await (await app.request(`/i/${created.data.token}`, {}, env)).text();
      const expected = inviteWebContinueUrl(row.env.APP_HOST, created.data.token, email).replace(
        /&/g,
        "&amp;",
      );
      expect(html).toContain(expected);
      expect(html).toContain(row.origin);
      if (row.env.APP_HOST !== "localhost:5173") {
        expect(html).not.toContain("localhost");
      }
    }
  });
});
