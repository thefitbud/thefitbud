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
import { fillLegalTokens, LEGAL_EFFECTIVE_DATE } from "./legal-config.js";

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
  terms: {
    "2026-12-27": "601dfefcc9bf31c8134f55ae4463b48267dbfe20e1c05f99d0131e482ad83f81",
    // The address Firoz supplied replaced "To be confirmed" (27 Dec 2026).
    // Same version: §14.1 also names where trainers delete in the app (D-MFX1-32).
    "2026-12-27.1": "28937f95f13f7b3b9e3dc2a14438cff1751e09e1036c1fb265b47af4baba9bd3",
  },
  "trainer-terms": {
    "2026-12-27": "6cc8ea3a3ed4297f6d99a257c6f114f535e6b1f1f73a87566dab90b4354fd9e7",
    // AI-MCP-V2-12: per-area grants, confirm publish, invite email, activation, messaging (27 Dec 2026).
    "2026-12-27.1": "b7653981e85eab9349465a17148135ffb6815334ad0b0816cff5de334dd5dd7f",
  },
  "trainee-terms": {
    "2026-12-27": "d76d48e8afdbb5ad0bac507ab2ac5e77dee79103f56cfa46e4b12402abf03a99",
    "2026-12-27.1": "d10293fd1db5f44b56d796bbf14a1fa62e26826c45ec45f1382def28708c8748",
  },
  health: {
    "2026-12-27": "f22294ff381d8025fa106900908ccb702f51b87fbe213d7bebff89e8ec26d5e4",
    "2026-12-27.1": "d2e240ccc07b44dbcf36e2d1be427acfe23c361456b750ea2becbd9efe7b4e6c",
  },
  privacy: {
    "2026-12-27": "7bc595f2ce7197f651af3c4e4f28300a7acef236d3d9e647efb24c54fd148c0b",
    // The address and data location Firoz supplied replaced "To be confirmed" (27 Dec 2026).
    "2026-12-27.1": "aa6b4a6dec50937792516ec1da44d09d2e3450dabfe377d26322160fcf2adcbd",
    // Steps are read up to 30 days back on the first sync or after a gap (D-MFX1-27).
    "2026-12-27.2": "2b6558e3806380a1f06c6ca535641544c9d4723ee895c660df2afa6b05163793",
    // AI-MCP-V2-12: grant-based §7.3 and trainer_mcp_writes in §5 (27 Dec 2026).
    // Same version: §12 also names where trainers delete in the app (D-MFX1-32).
    "2026-12-27.3": "7b039732e7de2fd740a9de1d541053bc0f2d288f55615fd5a7653e5116786142",
  },
};

/** The words next to the boxes. New words mean new versions above. */
const BOXES_SHA256 = "53ee38518b1adcb4e4bf54bac19bed726e17f2fb49a8fcb38fe23d81034a2b7d";

describe("legal agreement versions", () => {
  it.each(documents)("ties %s to its published text", (document, { version }) => {
    const text = readFileSync(
      new URL(`../../../docs/legal/published/${document}.md`, import.meta.url),
      "utf8",
    );
    expect(PUBLISHED[document][version]).toBe(
      sha256(JSON.stringify([fillLegalTokens(text), LEGAL_EFFECTIVE_DATE])),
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
    expect(keys("trainer-terms")).toEqual(["terms"]);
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
      "terms", "trainer-terms", "privacy",
    ]);
    const client = legalAgreementsDue("trainee", []);
    expect(client.map((d) => d.document)).toEqual([
      "terms", "trainee-terms", "health", "privacy",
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
