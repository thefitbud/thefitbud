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

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const documents = Object.entries(LEGAL_AGREEMENT_DOCUMENTS) as Array<
  [LegalAgreementDocument, (typeof LEGAL_AGREEMENT_DOCUMENTS)[LegalAgreementDocument]]
>;

/**
 * The published text behind each version. If this fails, the text changed.
 * - The change matters to the reader (a new use of their data, a new duty):
 *   give the document a new version in `legal-agreements.ts` and add a line
 *   here. Everyone is asked to agree again.
 * - It does not (a typo, a clearer sentence): replace the hash of the current
 *   version. Nobody is asked again.
 */
const PUBLISHED: Record<LegalAgreementDocument, Record<string, string>> = {
  terms: { "2026-12-27": "850fa6db796c83ae53ca2c78eb869c5e3a833a977b320c494b3318fc224c1feb" },
  "trainer-terms": { "2026-12-27": "30d5a5111fde0ca89be539104c7aeee642622bc6c61167330645ae931dae9726" },
  "trainee-terms": { "2026-12-27": "a15456e586ce9027a30736e26cae8a009d0dec65d61dc5d313822e997697f065" },
  health: { "2026-12-27": "6c81be7f81c9b2ea0851ed5da70f295b0a31092eb55f7e00feeced46d7306135" },
  beta: { "2026-12-27": "ea72df4bcf2b408e8485f92773b401200cd9bd967192633a8a0474751a020557" },
  privacy: { "2026-12-27": "93adc11f18840529d52d889df3f22b91121b351ad354f0e3c255a644b38e87a5" },
};

/** The words next to the boxes. New words mean new versions above. */
const BOXES_SHA256 = "ef64de6bd0ab8e90c6f8cb857bc8b059f43fd44e866f4c14576cf7c824fecccb";

describe("legal agreement versions", () => {
  it.each(documents)("ties %s to its published text", (document, { version }) => {
    const text = readFileSync(
      new URL(`../../../docs/legal/published/${document}.md`, import.meta.url),
      "utf8",
    );
    expect(PUBLISHED[document][version]).toBe(sha256(text));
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
