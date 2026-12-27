import { describe, expect, it } from "vitest";
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_VALUES,
  TO_BE_CONFIRMED,
  assertLegalPublishable,
  fillLegalTokens,
  missingLegalValues,
  type LegalKey,
  type LegalValues,
} from "./legal-config.js";

/** A fully filled copy, as it would be once Firoz has answered everything. */
function filled(): LegalValues {
  const out = { ...LEGAL_VALUES };
  for (const key of Object.keys(out) as LegalKey[]) {
    out[key] = out[key] ?? `filled ${key}`;
  }
  return out;
}

describe("legal config values", () => {
  it("holds the values Firoz supplied", () => {
    expect(LEGAL_VALUES).toMatchObject({
      partyName: "Shaik Firoz Basha",
      grievanceOfficer: "Shaik Firoz Basha",
      liabilityCapFloor: "₹10,000",
      noticePeriod: "30 days",
      changeNoticePeriod: "30 days",
      disputeResolutionPeriod: "30 days",
      deletionPeriod: "30 days",
      rightsResponsePeriod: "30 days",
      grievanceAckPeriod: "24 hours",
      medicalClearanceAge: "45",
      backupRetention: "30 days",
    });
    expect(LEGAL_EFFECTIVE_DATE).toBe("1 January 2027");
  });

  it("holds the address and data location Firoz supplied, with nothing left unfilled", () => {
    expect(LEGAL_VALUES.ownerAddress).toBe("402, ARK Villa, HITEC City, Hyderabad, Telangana, 500082");
    expect(LEGAL_VALUES.dataLocation).toBe(
      "Our primary database and media storage bucket are hosted in Cloudflare's Asia-Pacific (APAC) region.",
    );
    expect(missingLegalValues()).toEqual([]);
  });
});

describe("fillLegalTokens (staging and local)", () => {
  it("fills known values", () => {
    expect(fillLegalTokens("by {{partyName}}.")).toBe("by Shaik Firoz Basha.");
  });

  it("renders a missing value as a marked 'To be confirmed' and does not throw", () => {
    const values = { ...filled(), deletionPeriod: null };
    const out = fillLegalTokens("within {{deletionPeriod}} of", values);
    expect(out).toBe(`within ==${TO_BE_CONFIRMED}== of`);
    expect(out).not.toContain("{{");
  });

  it("turns an unknown token into the marker instead of leaking braces", () => {
    expect(fillLegalTokens("{{notAKey}}")).toBe(`==${TO_BE_CONFIRMED}==`);
  });

  it("builds the possessive notice period from the one value", () => {
    expect(
      fillLegalTokens("{{noticePeriodPossessive}} notice", { ...LEGAL_VALUES, noticePeriod: null }),
    ).toBe(`==${TO_BE_CONFIRMED}== notice`);
    expect(
      fillLegalTokens("{{noticePeriodPossessive}} notice", { ...LEGAL_VALUES, noticePeriod: "30 days" }),
    ).toBe("30 days' notice");
  });
});

describe("assertLegalPublishable (production gate)", () => {
  it("passes when every value is filled", () => {
    expect(() => assertLegalPublishable(filled())).not.toThrow();
    expect(missingLegalValues(filled())).toEqual([]);
  });

  it("passes on the values as they are today: nothing blocks production", () => {
    expect(() => assertLegalPublishable()).not.toThrow();
  });

  it("fails when any single required value is emptied, and names it", () => {
    for (const key of Object.keys(LEGAL_VALUES) as LegalKey[]) {
      const values = filled();
      values[key] = null;
      expect(() => assertLegalPublishable(values), key).toThrow(key);
    }
  });

  it("treats a blank string as unfilled", () => {
    const values = filled();
    values.partyName = "   ";
    expect(() => assertLegalPublishable(values)).toThrow(/partyName/);
  });

  it("never prints a value in the error", () => {
    const values = filled();
    values.dataLocation = null;
    try {
      assertLegalPublishable(values);
    } catch (err) {
      expect((err as Error).message).not.toContain("filled ");
    }
  });
});
