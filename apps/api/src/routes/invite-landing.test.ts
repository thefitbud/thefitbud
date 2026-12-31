import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { clientInvitations } from "../db/schema.js";
import { createTestIdToken } from "../auth/firebase.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import type { Env } from "../types.js";
import { createMemoryDb } from "../test-support/memory-db.js";
import { androidInviteLink, inviteDevice, storeLinks } from "./invite-landing.js";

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

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const PIXEL =
  "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

describe("the phone and its store", () => {
  it("tells an iPhone, an Android phone and a computer apart", () => {
    expect(inviteDevice(IPHONE)).toBe("ios");
    expect(inviteDevice(PIXEL)).toBe("android");
    expect(inviteDevice(MAC)).toBe("desktop");
    expect(inviteDevice(undefined)).toBe("desktop");
  });

  it("uses the store page of the environment's own app, unless one is set", () => {
    expect(storeLinks({ ENVIRONMENT: "production" })).toMatchObject({
      apple: "https://apps.apple.com/app/id6830533558",
      google: "https://play.google.com/store/apps/details?id=com.thefitbud.mobile",
    });
    expect(storeLinks({ ENVIRONMENT: "staging" })).toMatchObject({
      apple: "https://apps.apple.com/app/id6837745310",
      google: "https://play.google.com/store/apps/details?id=com.thefitbud.mobile.staging",
    });
    expect(
      storeLinks({ ENVIRONMENT: "staging", APP_STORE_URL: "https://testflight.apple.com/join/abc" })
        .apple,
    ).toBe("https://testflight.apple.com/join/abc");
  });

  it("gives Android one link for both: the app, or Google Play without it", () => {
    expect(androidInviteLink("invite/tok", "com.thefitbud.mobile", "https://play.google.com/x?id=y")).toBe(
      "intent://invite/tok#Intent;scheme=fitbud;package=com.thefitbud.mobile;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fx%3Fid%3Dy;end",
    );
  });
});

describe("invite landing page", () => {
  let handle: Awaited<ReturnType<typeof createMemoryDb>>;
  let close: () => void;

  beforeEach(async () => {
    handle = await createMemoryDb();
    close = handle.close;
    setTestDbOverride(handle.db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    close();
  });

  const production = () =>
    testEnv({
      ENVIRONMENT: "production",
      APP_HOST: "app.thefitbud.com",
      AUTH_MODE: "firebase",
      EMAIL_PROVIDER: "zeptomail",
      ZEPTOMAIL_TOKEN: "zepto-landing-test-token",
      PUSH_PROVIDER_MODE: "expo",
      // As deployed: the runtime guard refuses the test doubles and the local secret.
      MEDIA_SIGNING_SECRET: "invite-landing-test-signing-secret",
    });

  async function invite(email: string) {
    const env = testEnv();
    const { cookie } = await createTrainerSession(`coach.${email}`, env);
    return (await createInvitation(cookie, email, env)).data.token;
  }

  async function open(token: string, userAgent: string, env = production()) {
    const response = await app.request(`/i/${token}`, { headers: { "User-Agent": userAgent } }, env);
    return { response, html: await response.text() };
  }

  it("never offers the web to a client, and never sends them there", async () => {
    const token = await invite("anita.web@example.com");
    for (const device of [IPHONE, PIXEL, MAC]) {
      const { response, html } = await open(token, device);
      expect(response.status).toBe(200);
      expect(html).not.toMatch(/continue on web/i);
      expect(html).not.toContain("?invite=");
      expect(html).not.toContain("localhost");
      expect(html).not.toContain('http-equiv="refresh"');
    }
  });

  it("opens the app on an iPhone, with the App Store beside it", async () => {
    const email = "anita.ios@example.com";
    const token = await invite(email);
    const { html } = await open(token, IPHONE);
    expect(html).toContain('class="is-phone"');
    expect(html).toContain(
      `href="fitbud://invite/${encodeURIComponent(token)}?email=${encodeURIComponent(email)}"`,
    );
    expect(html).toContain('href="https://apps.apple.com/app/id6830533558"');
    expect(html).toContain('content="app-id=6830533558');
    expect(html).not.toContain("play.google.com");
    expect(html).not.toContain('class="code"');
  });

  it("opens the app or Google Play on Android with one button", async () => {
    const token = await invite("anita.android@example.com");
    const { html } = await open(token, PIXEL);
    expect(html).toContain(`href="intent://invite/${encodeURIComponent(token)}`);
    expect(html).toContain("package=com.thefitbud.mobile;");
    expect(html).toContain(
      encodeURIComponent("https://play.google.com/store/apps/details?id=com.thefitbud.mobile"),
    );
    expect(html).not.toContain("apps.apple.com");
  });

  it("shows a code to scan on a computer", async () => {
    const token = await invite("anita.mac@example.com");
    const { html } = await open(token, MAC);
    expect(html).not.toContain('class="is-phone"');
    expect(html).toContain('class="code"');
    expect(html).toContain("<svg");
    expect(html).toContain("anita.mac@example.com");
  });

  it("has no code to join with once the invite is used", async () => {
    const env = testEnv();
    const { cookie } = await createTrainerSession("coach.used@example.com", env);
    const { data } = await createInvitation(cookie, "anita.used@example.com", env);
    await handle.db
      .update(clientInvitations)
      .set({ status: "accepted" })
      .where(eq(clientInvitations.recipientEmail, "anita.used@example.com"));
    const { html } = await open(data.token, MAC);
    expect(html).toContain("You already joined with this invite");
    expect(html).not.toContain('class="code"');
    expect(html).not.toContain("so you join from your phone");
  });

  it("keeps the invite address out of caches and out of the store's hands", async () => {
    const token = await invite("anita.private@example.com");
    const { response } = await open(token, IPHONE);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("offers nothing to open for an unknown link", async () => {
    const { response, html } = await open("not-a-real-token", IPHONE);
    expect(response.status).toBe(404);
    expect(html).toContain("has expired or was already used");
    expect(html).not.toContain("fitbud://");
  });
});
