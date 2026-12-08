import { describe, expect, it } from "vitest";
import {
  planTemplateListItemSchema,
  templateStructureSummarySchema,
} from "./template.js";

const base = {
  id: "11111111-1111-4111-8111-111111111111",
  ownership: "global" as const,
  trainerUserId: null,
  title: "Base",
  templateType: "workout" as const,
  recordVersion: 0,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  usedBy: { count: 0, clientIds: [] },
};

describe("template list item structureSummary", () => {
  it("stays optional so older API responses still parse", () => {
    expect(planTemplateListItemSchema.safeParse(base).success).toBe(true);
  });

  it("accepts counts and rejects negatives", () => {
    const summary = { workoutDays: 3, exercises: 12, meals: 0 };
    expect(templateStructureSummarySchema.parse(summary)).toEqual(summary);
    expect(
      planTemplateListItemSchema.parse({ ...base, structureSummary: summary })
        .structureSummary,
    ).toEqual(summary);
    expect(
      planTemplateListItemSchema.safeParse({
        ...base,
        structureSummary: { ...summary, meals: -1 },
      }).success,
    ).toBe(false);
  });
});
