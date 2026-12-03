import { describe, expect, it } from "vitest";
import { mealAssignmentSchema } from "@fitbud/contracts";
import { mealTimeLabel } from "./model";

function meal(localTime: string | null) {
  return mealAssignmentSchema.parse({
    id: "a1111111-1111-4111-8111-111111111111",
    coachingRelationshipId: "1b65e3ad-84cf-4fe1-a546-0d62656c2c79",
    planId: "3c1e4f2a-5b6d-4e7f-8a9b-0c1d2e3f4a5b",
    planVersionId: "4d2f5a3b-6c7e-4f80-9bac-1d2e3f4a5b6c",
    mealPrescriptionId: "5e306b4c-7d8f-4091-8cbd-2e3f4a5b6c7d",
    mealName: "Lunch",
    localDate: "2026-12-03",
    windowStartsAt: "2026-12-02T18:30:00.000Z",
    windowEndsAt: "2026-12-03T00:30:00.000Z",
    photoRequired: false,
    status: "pending",
    scheduleStatus: "scheduled",
    prescription: {
      id: "5e306b4c-7d8f-4091-8cbd-2e3f4a5b6c7d",
      order: 1,
      name: "Lunch",
      localTime,
      scheduleHint: null,
      instructions: null,
      photoRequired: false,
      items: [],
    },
    compliance: null,
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  });
}

describe("trainer mealTimeLabel (MFX-2-1a)", () => {
  it("shows the planned time, not the midnight window start", () => {
    expect(mealTimeLabel(meal("13:30"))).toBe("1:30 pm");
  });
  it("is empty when the meal has no planned time", () => {
    expect(mealTimeLabel(meal(null))).toBe("");
  });
});
