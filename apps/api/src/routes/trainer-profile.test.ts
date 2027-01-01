import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { meResponseSchema, trainerProfileSchema } from "@fitbud/contracts";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { createTestIdToken } from "../auth/firebase.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createMemoryDb, type MemoryDbHandle } from "../test-support/memory-db.js";
import type { Env } from "../types.js";

const EMAIL = "whatsapp.required@example.com";

function testEnv(): Env {
  return {
    DB: {
      prepare() {
        throw new Error("D1 should not be used when test DB override is set");
      },
    } as unknown as D1Database,
    MEDIA: createMemoryR2Bucket(),
    FIREBASE_PROJECT_ID: "fitbud-local",
    SESSION_COOKIE_NAME: "fitbud_session",
    AUTH_MODE: "test",
    ENVIRONMENT: "local",
    MEDIA_SIGNING_SECRET: "fitbud-local-file-signing-secret",
    EMAIL_PROVIDER: "dev_sink",
  };
}

describe("trainer WhatsApp number is required on profile update", () => {
  let handle: MemoryDbHandle;

  beforeEach(async () => {
    handle = await createMemoryDb();
    setTestDbOverride(handle.db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    handle.close();
  });

  async function newTrainer() {
    const token = createTestIdToken("whatsapp-coach", EMAIL);
    const session = await app.request(
      "/auth/session",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token, timezone: "Asia/Kolkata" }),
      },
      testEnv(),
    );
    expect(session.status).toBe(200);
    return session.headers.get("set-cookie")!.split(";")[0]!;
  }

  async function putProfile(cookie: string, body: Record<string, unknown>) {
    return app.request(
      "/me/trainer-profile",
      {
        method: "PUT",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      testEnv(),
    );
  }

  it("creates a trainer account without a number, then refuses to save a profile without one", async () => {
    const cookie = await newTrainer();
    const meRes = await app.request("/me", { headers: { Cookie: cookie } }, testEnv());
    const me = meResponseSchema.parse(((await meRes.json()) as { data: unknown }).data);
    expect(me.trainerProfile?.whatsappE164).toBeNull();

    const missing = await putProfile(cookie, {
      displayName: "Kiran Rao",
      timezone: "Asia/Kolkata",
    });
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({
      error: {
        code: "INVALID_REQUEST",
        message: "Add a WhatsApp number so clients can reach you.",
      },
    });

    const cleared = await putProfile(cookie, {
      displayName: "Kiran Rao",
      whatsappE164: null,
      timezone: "Asia/Kolkata",
    });
    expect(cleared.status).toBe(400);
    expect(((await cleared.json()) as { error: { message: string } }).error.message).toBe(
      "Add a WhatsApp number so clients can reach you.",
    );
  });

  it("rejects a number that is not a valid WhatsApp number", async () => {
    const cookie = await newTrainer();
    const invalid = await putProfile(cookie, {
      displayName: "Kiran Rao",
      whatsappE164: "123",
      timezone: "Asia/Kolkata",
    });
    expect(invalid.status).toBe(400);
    expect(((await invalid.json()) as { error: { message: string } }).error.message).toBe(
      "Enter a valid WhatsApp number.",
    );
  });

  it("saves a valid number and lets the trainer change it, not clear it", async () => {
    const cookie = await newTrainer();
    const saved = await putProfile(cookie, {
      displayName: "Kiran Rao",
      whatsappE164: "9876543210",
      timezone: "Asia/Kolkata",
    });
    expect(saved.status).toBe(200);
    expect(trainerProfileSchema.parse(((await saved.json()) as { data: unknown }).data)).toEqual({
      displayName: "Kiran Rao",
      whatsappE164: "+919876543210",
    });

    const changed = await putProfile(cookie, {
      displayName: "Kiran Rao",
      whatsappE164: "+919811122233",
      timezone: "Asia/Kolkata",
    });
    expect(changed.status).toBe(200);
    expect(
      trainerProfileSchema.parse(((await changed.json()) as { data: unknown }).data).whatsappE164,
    ).toBe("+919811122233");

    const emptied = await putProfile(cookie, {
      displayName: "Kiran Rao",
      whatsappE164: "",
      timezone: "Asia/Kolkata",
    });
    expect(emptied.status).toBe(400);

    const meRes = await app.request("/me", { headers: { Cookie: cookie } }, testEnv());
    const me = meResponseSchema.parse(((await meRes.json()) as { data: unknown }).data);
    expect(me.trainerProfile?.whatsappE164).toBe("+919811122233");
  });
});
