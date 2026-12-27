import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LEGAL_AGREEMENT_DOCUMENTS,
  LEGAL_AGREEMENTS_BY_ROLE,
} from "@fitbud/core";
import {
  meResponseSchema,
  type LegalAgreementDue,
  type LegalAgreementRef,
  type Role,
} from "@fitbud/contracts";
import { app } from "../index.js";
import { setTestDbOverride, type Db } from "../db/client.js";
import { legalAgreements } from "../db/schema.js";
import { createTestIdToken } from "../auth/firebase.js";
import { ensureRoleAndProfile } from "../auth/identity.js";
import { createMemoryR2Bucket } from "../lib/memory-r2.js";
import { createMemoryDb } from "../test-support/memory-db.js";
import type { Env } from "../types.js";

/** AGREE: what a person agrees to, recorded per role and per version. */
const CLIENT = "asha.client@example.com";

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

const current = (role: Role): LegalAgreementRef[] =>
  LEGAL_AGREEMENTS_BY_ROLE[role].map((document) => ({
    document,
    version: LEGAL_AGREEMENT_DOCUMENTS[document].version,
  }));

describe("legal agreements", () => {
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

  async function call(
    path: string,
    init: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
  ) {
    const res = await app.request(
      path,
      {
        method: init.method ?? "GET",
        headers: { "Content-Type": "application/json", ...init.headers },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      },
      testEnv(),
    );
    const body = (await res.json()) as { data?: unknown; error?: { code: string; message: string } };
    return { status: res.status, ...body, cookie: res.headers.get("set-cookie")?.split(";")[0] };
  }

  async function newTrainer(uid = "coach-1") {
    const session = await call("/auth/session", {
      method: "POST",
      body: { idToken: createTestIdToken(uid, `${uid}@example.com`), timezone: "Asia/Kolkata" },
    });
    expect(session.status).toBe(200);
    return {
      userId: (session.data as { userId: string }).userId,
      headers: { Cookie: session.cookie! },
    };
  }

  async function due(headers: Record<string, string>, role: Role): Promise<LegalAgreementDue[]> {
    const me = meResponseSchema.parse((await call("/me", { headers })).data);
    return me.agreementsDue!.filter((item) => item.role === role);
  }

  const agree = (headers: Record<string, string>, role: Role, agreements: LegalAgreementRef[]) =>
    call("/me/agreements", { method: "POST", headers, body: { role, agreements } });

  async function invite(headers: Record<string, string>): Promise<string> {
    const created = await call("/invitations", {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": `inv-${CLIENT}` },
      body: { recipientEmail: CLIENT },
    });
    expect(created.status).toBe(200);
    return (created.data as { token: string }).token;
  }

  const bearer = { Authorization: `Bearer ${createTestIdToken("asha", CLIENT)}` };

  it("asks a new trainer for every document, and for nothing once they agree", async () => {
    const trainer = await newTrainer();
    expect(await due(trainer.headers, "trainer")).toEqual(
      LEGAL_AGREEMENTS_BY_ROLE.trainer.map((document) => ({
        role: "trainer",
        document,
        ...LEGAL_AGREEMENT_DOCUMENTS[document],
        changed: false,
      })),
    );

    const agreed = await agree(trainer.headers, "trainer", current("trainer"));
    expect(agreed.status).toBe(200);
    expect(agreed.data).toEqual({ agreementsDue: [] });
    expect(await due(trainer.headers, "trainer")).toEqual([]);

    const rows = await db.select().from(legalAgreements);
    expect(rows.map((row) => row.document).sort()).toEqual([...LEGAL_AGREEMENTS_BY_ROLE.trainer].sort());
    for (const row of rows) {
      expect(row).toMatchObject({ userId: trainer.userId, role: "trainer", surface: "trainer_web" });
      expect(Date.parse(row.agreedAt)).not.toBeNaN();
    }
  });

  it("keeps the first time when the same agreement is sent again", async () => {
    const trainer = await newTrainer();
    await agree(trainer.headers, "trainer", current("trainer"));
    const first = await db.select().from(legalAgreements);
    expect((await agree(trainer.headers, "trainer", current("trainer"))).status).toBe(200);
    expect(await db.select().from(legalAgreements)).toEqual(first);
  });

  it("leaves open what the person did not agree to", async () => {
    const trainer = await newTrainer();
    const withoutPrivacy = current("trainer").filter((ref) => ref.document !== "privacy");
    expect((await agree(trainer.headers, "trainer", withoutPrivacy)).status).toBe(200);
    expect((await due(trainer.headers, "trainer")).map((item) => item.document)).toEqual(["privacy"]);
  });

  it("refuses an old version, a document of the other role and an unknown one, and stores nothing", async () => {
    const trainer = await newTrainer();
    for (const wrong of [
      { document: "terms", version: "2020-01-01" },
      { document: "trainee-terms", version: LEGAL_AGREEMENT_DOCUMENTS["trainee-terms"].version },
      { document: "cookies", version: "1" },
    ]) {
      const res = await agree(trainer.headers, "trainer", [...current("trainer"), wrong]);
      expect(res.status, wrong.document).toBe(409);
      expect(res.error).toMatchObject({
        code: "AGREEMENT_OUT_OF_DATE",
        message: "These documents have changed. Read the new version, then agree again.",
      });
    }
    expect((await agree(trainer.headers, "trainer", [])).status).toBe(400);
    expect(await db.select().from(legalAgreements)).toEqual([]);
  });

  it("asks again when a document has a new version", async () => {
    const trainer = await newTrainer();
    await agree(trainer.headers, "trainer", current("trainer"));
    await db.update(legalAgreements).set({ version: "2020-01-01" });
    const open = await due(trainer.headers, "trainer");
    expect(open).toHaveLength(LEGAL_AGREEMENTS_BY_ROLE.trainer.length);
    expect(open.every((item) => item.changed)).toBe(true);
    // The old rows stay as the record of what was agreed before.
    await agree(trainer.headers, "trainer", current("trainer"));
    expect(await db.select().from(legalAgreements)).toHaveLength(2 * open.length);
  });

  it("needs a signed-in person who has the role", async () => {
    expect((await agree({}, "trainer", current("trainer"))).status).toBe(401);
    const trainer = await newTrainer();
    const res = await agree(trainer.headers, "trainee", current("trainee"));
    expect(res.status).toBe(403);
    expect(res.error?.code).toBe("FORBIDDEN_ROLE");
    expect(await db.select().from(legalAgreements)).toEqual([]);
  });

  it("asks a coach who is also a client once for each role", async () => {
    const trainer = await newTrainer();
    await agree(trainer.headers, "trainer", current("trainer"));
    await ensureRoleAndProfile(db, { userId: trainer.userId, role: "trainee", displayName: "Kiran Rao" });
    expect(await due(trainer.headers, "trainer")).toEqual([]);
    expect((await due(trainer.headers, "trainee")).map((item) => item.document)).toEqual([
      ...LEGAL_AGREEMENTS_BY_ROLE.trainee,
    ]);
  });

  it("never touches another person's record", async () => {
    const one = await newTrainer("coach-1");
    const two = await newTrainer("coach-2");
    await agree(one.headers, "trainer", current("trainer"));
    expect(await due(two.headers, "trainer")).toHaveLength(LEGAL_AGREEMENTS_BY_ROLE.trainer.length);
  });

  describe("on the invitation", () => {
    async function otpProof(): Promise<string> {
      await call("/auth/otp/start", {
        method: "POST",
        body: { identifier: CLIENT, purpose: "invite" },
      });
      const mail = await call(`/dev/mail?to=${encodeURIComponent(CLIENT)}&limit=1`);
      const [{ textBody }] = (mail.data as { items: [{ textBody: string }] }).items;
      const verified = await call("/auth/otp/verify", {
        method: "POST",
        body: { identifier: CLIENT, purpose: "invite", code: textBody.match(/\b(\d{6})\b/)![1] },
      });
      return (verified.data as { otpProof: string }).otpProof;
    }

    it("records what a new client agreed to with their password", async () => {
      const token = await invite((await newTrainer()).headers);
      const accepted = await call("/invitations/accept", {
        method: "POST",
        body: {
          token,
          password: "Str0ng-enough",
          otpProof: await otpProof(),
          agreements: current("trainee"),
        },
      });
      expect(accepted.status).toBe(200);
      const session = accepted.data as { token: string; userId: string };
      expect(await due({ Authorization: `Bearer ${session.token}` }, "trainee")).toEqual([]);
      const rows = await db.select().from(legalAgreements);
      expect(rows).toHaveLength(LEGAL_AGREEMENTS_BY_ROLE.trainee.length);
      for (const row of rows) {
        expect(row).toMatchObject({ userId: session.userId, role: "trainee", surface: "mobile" });
      }
    });

    it("records what a signed-in client agreed to, also when the call is repeated", async () => {
      const token = await invite((await newTrainer()).headers);
      const accept = () =>
        call("/invitations/accept", {
          method: "POST",
          headers: bearer,
          body: { token, agreements: current("trainee") },
        });
      expect((await accept()).status).toBe(200);
      expect(await due(bearer, "trainee")).toEqual([]);
      const first = await db.select().from(legalAgreements);
      expect((await accept()).status).toBe(200);
      expect(await db.select().from(legalAgreements)).toEqual(first);

      // The answer of the first call was lost before anything was stored.
      await db.delete(legalAgreements);
      expect((await accept()).status).toBe(200);
      expect(await due(bearer, "trainee")).toEqual([]);
    });

    it("still joins without agreements or with old ones, and leaves them open", async () => {
      const token = await invite((await newTrainer()).headers);
      const accepted = await call("/invitations/accept", {
        method: "POST",
        headers: bearer,
        body: {
          token,
          agreements: [
            { document: "terms", version: "2020-01-01" },
            { document: "trainer-terms", version: LEGAL_AGREEMENT_DOCUMENTS["trainer-terms"].version },
          ],
        },
      });
      expect(accepted.status).toBe(200);
      expect(await db.select().from(legalAgreements)).toEqual([]);
      expect(await due(bearer, "trainee")).toHaveLength(LEGAL_AGREEMENTS_BY_ROLE.trainee.length);
    });
  });
});
