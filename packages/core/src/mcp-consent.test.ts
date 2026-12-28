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
    "fc01dbc7fa479c5c5b61a1dd393fb6a7a23f72eaa39f25b4608e794d2b8db256",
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
    expect(text).toMatch(/plan draft stays unpublished until/);
    expect(text).toMatch(/send a FitBud invite email, mark a client coaching-ready, activate coaching setup/);
    // The confirmation comes from the AI app, so FitBud must not claim to have seen the trainer agree.
    expect(text).toMatch(/we cannot check that it did/);
    expect(text).not.toMatch(/confirm in FitBud/);
    expect(text).toMatch(/try to steer the app/);
    expect(text).toMatch(/FitBud never sends WhatsApp for you/);
    expect(text).toMatch(/disconnect it here at any time/);
    expect(text).toMatch(/Tell your clients before you connect one/);
    expect(text).toMatch(/not advice or a diagnosis from FitBud/);
  });
});