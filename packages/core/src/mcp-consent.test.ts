import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MCP_CONSENT_COPY, MCP_CONSENT_TEXT_VERSION } from "./mcp-consent.js";

/**
 * Every version of the text a trainer has been asked to accept. Changing the
 * copy without a new version would make a stored version mean two texts, so add
 * a line here with the new version; never edit an old one after release.
 */
const PUBLISHED: Record<string, string> = {
  "2026-12-26": "34bdb49ea1a5fe77a43d272baa1627e03bd1efb3a6e0763801ff321a1756fdac",
  "2026-12-27":
    "790a8f044a9a4a1042495eab2c1be1d2e9678e254fa34e7d15891e408875ce1f",
};

describe("AI connection opt-in text (D-AIMCP-8, D-AIMCP-24)", () => {
  it("ties the current wording to the current version", () => {
    const hash = createHash("sha256").update(JSON.stringify(MCP_CONSENT_COPY)).digest("hex");
    expect(PUBLISHED[MCP_CONSENT_TEXT_VERSION]).toBe(hash);
  });

  it("says what the opt-in has to say", () => {
    const text = [MCP_CONSENT_COPY.intro, ...MCP_CONSENT_COPY.points, MCP_CONSENT_COPY.checkbox].join(" ");
    expect(text).toMatch(/health information they entered/);
    expect(text).toMatch(/FitBud does not run it or any model/);
    expect(text).toMatch(/only do what that connection allows/);
    expect(text).toMatch(/nothing is published, sent or activated until you confirm/);
    expect(text).toMatch(/send a FitBud invite email, activate coaching setup/);
    expect(text).toMatch(/try to steer the app/);
    expect(text).toMatch(/FitBud never sends WhatsApp for you/);
    expect(text).toMatch(/disconnect it here at any time/);
    expect(text).toMatch(/Tell your clients before you connect one/);
    expect(text).toMatch(/not advice or a diagnosis from FitBud/);
  });
});