import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LEGAL_AGREEMENT_COPY,
  LEGAL_AGREEMENT_DOCUMENTS,
  LEGAL_AGREEMENTS_BY_ROLE,
  legalAgreementBoxes,
  legalAgreementsDue,
  type LegalAgreementDocument,
} from "./legal-agreements.js";
import { fillLegalTokens, isLegalInForce, LEGAL_EFFECTIVE_DATE } from "./legal-config.js";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const documents = Object.entries(LEGAL_AGREEMENT_DOCUMENTS) as Array<
  [LegalAgreementDocument, (typeof LEGAL_AGREEMENT_DOCUMENTS)[LegalAgreementDocument]]
>;

/**
 * What a person reads: the published text with the values from
 * `legal-config.ts` filled in, the date it takes effect, and whether it is in
 * force. If this fails, one of them changed.
 * - The change matters to the reader (a new use of their data, a new duty, a
 *   period or limit filled in, the documents coming into force):
 *   give the document a new version in `legal-agreements.ts` and add a line
 *   here. Everyone is asked to agree again.
 * - It does not (a typo, a clearer sentence): replace the hash of the current
 *   version. Nobody is asked again.
 */
const PUBLISHED: Record<LegalAgreementDocument, Record<string, string>> = {
  terms: { "2026-12-27": "097709308893d9a3c48f797153a8ce1db92946481435715effef6b483d09b2a0" },
  "trainer-terms": { "2026-12-27": "eda0be87af1717606ffe67fd4173ea3b7d5c92acf74b6084c19731ad693a9dc9" },
  "trainee-terms": { "2026-12-27": "a65e44f9b467eaffc0acfb6ea1bd6b0cc00826bb5ce44a8c87b8247a64ab24b2" },
  health: { "2026-12-27": "75b3dea283723015e5bfc1e32b3e005239914b47c1b68ddde57d14acf24ea8e7" },
  beta: { "2026-12-27": "d35f175bdd4fcebf094095df57d79c8d023297681483cdbd3bb170cbc80de61d" },
  privacy: { "2026-12-27": "f0c284761eed8bd5dabcc3ebc3a2ca86dc78db00ae745403247167af0637fceb" },
};

/** The words next to the boxes. New words mean new versions above. */
const BOXES_SHA256 = "ef64de6bd0ab8e90c6f8cb857bc8b059f43fd44e866f4c14576cf7c824fecccb";

describe("legal agreement versions", () => {
  it.each(documents)("ties %s to its published text", (document, { version }) => {
    const text = readFileSync(
      new URL(`../../../docs/legal/published/${document}.md`, import.meta.url),
      "utf8",
    );
    expect(PUBLISHED[document][version]).toBe(
      sha256(JSON.stringify([fillLegalTokens(text), LEGAL_EFFECTIVE_DATE, isLegalInForce()])),
    );
  });

  it("ties the words next to the boxes to these versions", () => {
    expect(sha256(JSON.stringify(LEGAL_AGREEMENT_COPY.boxes))).toBe(BOXES_SHA256);
  });

  it("names every document in the words a person agrees to", () => {
    for (const role of ["trainer", "trainee"] as const) {
      const { terms, privacy } = LEGAL_AGREEMENT_COPY.boxes[role];
      for (const document of LEGAL_AGREEMENTS_BY_ROLE[role]) {
        const { title } = LEGAL_AGREEMENT_DOCUMENTS[document];
        expect(document === "privacy" ? privacy : terms, `${role} ${document}`).toContain(title);
      }
    }
    // Privacy §6.1 says a client's consent covers these expressly.
    expect(LEGAL_AGREEMENT_COPY.boxes.trainee.privacy).toMatch(/health information and photos/);
    expect(LEGAL_AGREEMENT_COPY.boxes.trainee.privacy).toMatch(/trainer can see everything I enter/);
    expect(LEGAL_AGREEMENT_COPY.boxes.trainee.privacy).toMatch(/AI app of their own/);
  });
});

describe("legalAgreementBoxes", () => {
  it("keeps privacy consent in a box of its own", () => {
    const boxes = legalAgreementBoxes("trainee", legalAgreementsDue("trainee", []));
    expect(boxes.map((box) => box.key)).toEqual(["terms", "privacy"]);
    expect(boxes[0]!.label).not.toMatch(/Privacy Policy/);
    expect(boxes[1]!.label).not.toMatch(/Terms/);
  });

  it("shows only the box that is needed", () => {
    const keys = (document: string) =>
      legalAgreementBoxes("trainer", [{ document }]).map((box) => box.key);
    expect(keys("privacy")).toEqual(["privacy"]);
    expect(keys("beta")).toEqual(["terms"]);
    // A document added after this app was built still needs a box.
    expect(keys("cookies")).toEqual(["terms"]);
    expect(legalAgreementBoxes("trainer", [])).toEqual([]);
  });
});

describe("legalAgreementsDue", () => {
  const all = (role: "trainer" | "trainee") =>
    LEGAL_AGREEMENTS_BY_ROLE[role].map((document) => ({
      document,
      version: LEGAL_AGREEMENT_DOCUMENTS[document].version,
    }));

  it("asks a new person for every document of their role", () => {
    expect(legalAgreementsDue("trainer", []).map((d) => d.document)).toEqual([
      "terms", "trainer-terms", "beta", "privacy",
    ]);
    const client = legalAgreementsDue("trainee", []);
    expect(client.map((d) => d.document)).toEqual([
      "terms", "trainee-terms", "health", "beta", "privacy",
    ]);
    expect(client.every((d) => !d.changed)).toBe(true);
  });

  it("asks for nothing once the current versions are agreed", () => {
    expect(legalAgreementsDue("trainer", all("trainer"))).toEqual([]);
    expect(legalAgreementsDue("trainee", all("trainee"))).toEqual([]);
  });

  it("asks again only for the document whose version is new", () => {
    const agreed = all("trainee").map((row) =>
      row.document === "privacy" ? { ...row, version: "2026-01-01" } : row,
    );
    expect(legalAgreementsDue("trainee", agreed)).toEqual([
      { document: "privacy", ...LEGAL_AGREEMENT_DOCUMENTS.privacy, changed: true },
    ]);
  });
});
