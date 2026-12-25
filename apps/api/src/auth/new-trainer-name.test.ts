import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  invitationPreviewResponseSchema,
  meResponseSchema,
  relationshipListResponseSchema,
} from "@fitbud/contracts";
import { app } from "../index.js";
import { setTestDbOverride } from "../db/client.js";
import { schema, type Db } from "../db/client.js";
import { createTestIdToken } from "./firebase.js";
import { ensureRoleAndProfile, findOrCreateUserFromFirebase } from "./identity.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createMemoryDb, type MemoryDbHandle } from "../test-support/memory-db.js";
import type { Env } from "../types.js";

/**
 * A new trainer has no display name until they give one in Welcome, and nothing
 * invents one from their email. Every reader copes with the empty name.
 */
const EMAIL = "kiran.newcoach@example.com";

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

describe("new trainer without a display name", () => {
  let handle: MemoryDbHandle;
  let db: Db;

  beforeEach(async () => {
    handle = await createMemoryDb();
    db = handle.db;
    setTestDbOverride(db);
  });

  afterEach(() => {
    setTestDbOverride(null);
    handle.close();
  });

  async function newTrainer() {
    const token = createTestIdToken("new-coach", EMAIL);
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
    const { data } = (await session.json()) as { data: { userId: string } };
    return { userId: data.userId, cookie: session.headers.get("set-cookie")!.split(";")[0]! };
  }

  it("has an empty name on /me, so the web opens Welcome", async () => {
    const { cookie } = await newTrainer();
    const res = await app.request("/me", { headers: { Cookie: cookie } }, testEnv());
    const me = meResponseSchema.parse(((await res.json()) as { data: unknown }).data);
    expect(me.trainerProfile?.displayName).toBe("");
  });

  it("keeps the name of an existing trainer who signs in again", async () => {
    const { userId, cookie } = await newTrainer();
    handle.sqlite.exec(`update trainer_profiles set display_name = 'Kiran Rao' where user_id = '${userId}'`);
    await newTrainer();
    const res = await app.request("/me", { headers: { Cookie: cookie } }, testEnv());
    const me = meResponseSchema.parse(((await res.json()) as { data: unknown }).data);
    expect(me.trainerProfile?.displayName).toBe("Kiran Rao");
  });

  it("sends the trainee no name (not an empty one) and neutral wording on the invite", async () => {
    const trainer = await newTrainer();
    const created = await app.request(
      "/invitations",
      {
        method: "POST",
        headers: {
          Cookie: trainer.cookie,
          "Content-Type": "application/json",
          "Idempotency-Key": "new-coach-invite",
        },
        body: JSON.stringify({ recipientEmail: "client@example.com", sendEmail: true }),
      },
      testEnv(),
    );
    expect(created.status, await created.clone().text()).toBe(200);
    const invite = ((await created.json()) as { data: { inviteUrl: string } }).data;
    const inviteToken = invite.inviteUrl.split("/").pop()!;

    const [mail] = handle.sqlite.exec("select subject, text_body from dev_mail_outbox")[0]!.values;
    expect(mail![0]).toBe("Your coach invited you to FitBud");

    const preview = await app.request(`/invitations/preview?token=${inviteToken}`, {}, testEnv());
    expect(preview.status).toBe(200);
    expect(
      invitationPreviewResponseSchema.parse(((await preview.json()) as { data: unknown }).data)
        .trainerDisplayName,
    ).toBe("Coach");

    const landing = await (await app.request(`/i/${inviteToken}`, {}, testEnv())).text();
    expect(landing).toContain("Your coach invited you to coaching on FitBud");
    expect(landing).toContain("<li>Your coach sees your progress</li>");

    // A linked client's relationship list must still parse, with no name.
    const identity = { uid: "client-uid", email: "client@example.com" };
    const { userId } = await findOrCreateUserFromFirebase(db, identity);
    await ensureRoleAndProfile(db, { userId, role: "trainee", displayName: "Client" });
    const at = new Date().toISOString();
    await db.insert(schema.coachingRelationships).values({
      id: crypto.randomUUID(),
      trainerUserId: trainer.userId,
      traineeUserId: userId,
      status: "active",
      startedAt: at,
      createdAt: at,
      updatedAt: at,
    });
    const list = await app.request(
      "/relationships",
      {
        headers: {
          Authorization: `Bearer ${createTestIdToken(identity.uid, identity.email)}`,
          "x-fitbud-role": "trainee",
        },
      },
      testEnv(),
    );
    expect(list.status).toBe(200);
    const parsed = relationshipListResponseSchema.parse(
      ((await list.json()) as { data: unknown }).data,
    );
    expect(parsed.items[0]?.trainerDisplayName).toBeNull();
  });
});
