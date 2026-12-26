import { describe, expect, it, vi } from "vitest";
import { ApiClientError, type FitBudApiClient } from "@fitbud/api-client";
import {
  coachingConfigurationSchema,
  onboardingFieldDefinitionSchema,
  saveConfigurationDraftRequestSchema,
  type CoachingConfiguration,
} from "@fitbud/contracts";
import { goalFromIntake, saveSetup, setupForm, setupRequest } from "./setupModel";

const RID = "00000000-0000-4000-8000-000000000900";
const AT = "2026-12-10T04:30:00.000Z";
const field = (value: Record<string, unknown>) =>
  onboardingFieldDefinitionSchema.parse({ required: true, ...value });
const goals = field({ id: "goals", type: "textarea", label: "Goals" });

function saved(over: Record<string, unknown> = {}): CoachingConfiguration {
  return coachingConfigurationSchema.parse({
    id: "00000000-0000-4000-8000-000000000901",
    coachingRelationshipId: RID,
    status: "draft",
    versionNumber: 1,
    recordVersion: 3,
    goalShort: "Lose 6 kg",
    goalDescription: null,
    notes: "From web",
    workout: { sessionsPerWeek: 4, completionWindowHours: 24 },
    nutrition: { mealsPerDay: 5, confirmationWindowHours: 6, photoRequirement: "all_meals" },
    checkin: { cadence: "biweekly", dueWindowHours: 48, formVersionId: null },
    tracking: { requireBodyWeight: true, requireProgressPhotos: false, requireSessionRpe: false },
    missingSections: [],
    configuredAt: null,
    activatedAt: null,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  });
}

const refusal = (code: string) =>
  new ApiClientError({ status: 409, code, message: "No.", requestId: "r" });

describe("goalFromIntake", () => {
  it("takes how the answer starts, and keeps all of it in the detail", () => {
    const text =
      "Lose about 6 kg over the next four months and feel less tired in the afternoons. I would also like to run 5 km.";
    expect(goalFromIntake({ form: { fields: [goals] }, response: { answers: { goals: text } } })).toEqual({
      goalShort: "Lose about 6 kg over the next four months",
      goalDescription: text,
    });
  });

  it("keeps a short sentence whole, decimals and all", () => {
    const read = (text: string) =>
      goalFromIntake({ form: { fields: [goals] }, response: { answers: { goals: text } } }).goalShort;
    expect(read("Lose 5.5 kg and sleep better. Then run.")).toBe("Lose 5.5 kg and sleep better");
    expect(read("Get stronger")).toBe("Get stronger");
    // Nothing short to take: the coach sums it up.
    expect(read("x".repeat(90))).toBe("");
  });

  it("prefers the option the client picked", () => {
    const fields = [
      field({
        id: "primary_goal",
        type: "single_choice",
        label: "What's the main goal?",
        options: [{ id: "fat_loss", label: "Lose fat" }],
      }),
      field({ id: "goal_detail", type: "long_text", label: "What does success look like" }),
    ];
    expect(
      goalFromIntake({
        form: { fields },
        response: { answers: { primary_goal: "fat_loss", goal_detail: "Fit my wedding suit" } },
      }),
    ).toEqual({ goalShort: "Lose fat", goalDescription: "Fit my wedding suit" });
  });

  it("cuts the detail to what the field takes, and copes without an intake", () => {
    const long = "word ".repeat(200).trim();
    const { goalDescription } = goalFromIntake({
      form: { fields: [goals] },
      response: { answers: { goals: long } },
    });
    expect(goalDescription.length).toBeLessThanOrEqual(500);
    expect(goalDescription.endsWith("word…")).toBe(true);
    expect(goalFromIntake(null)).toEqual({ goalShort: "", goalDescription: "" });
  });
});

describe("setup form", () => {
  it("a draft from web wins over the intake, and its notes are not sent back", () => {
    const form = setupForm(saved(), {
      form: { fields: [goals] },
      response: { answers: { goals: "Something else" } },
    });
    expect(form).toMatchObject({ goalShort: "Lose 6 kg", sessionsPerWeek: 4, cadence: "biweekly" });
    // The draft had no detail yet.
    expect(form.goalDescription).toBe("Something else");
    const request = saveConfigurationDraftRequestSchema.parse(setupRequest(form, 3));
    expect(request).toMatchObject({ expectedVersion: 3, nutrition: { photoRequirement: "all_meals" } });
    expect(request).not.toHaveProperty("notes");
  });
});

describe("saveSetup", () => {
  function api(err: unknown, stored: CoachingConfiguration | null) {
    return {
      saveConfigurationDraft: vi.fn(async () => {
        throw err;
      }),
      getCoachingConfiguration: vi.fn(async () => stored),
    } as unknown as FitBudApiClient;
  }

  it("carries on when an earlier answer got lost but was saved", async () => {
    const stored = saved({ recordVersion: 4 });
    const form = setupForm(stored, null);
    await expect(
      saveSetup(api(refusal("CONFIGURATION_VERSION_CONFLICT"), stored), RID, form, 3),
    ).resolves.toBe(stored);
    const active = saved({ status: "active", recordVersion: 5 });
    await expect(
      saveSetup(api(refusal("CONFIGURATION_NOT_EDITABLE"), active), RID, form, 3),
    ).resolves.toBe(active);
  });

  it("does not overwrite a setup with other values, nor hide another failure", async () => {
    const form = setupForm(saved(), null);
    const other = saved({ workout: { sessionsPerWeek: 6, completionWindowHours: 24 } });
    const conflict = refusal("CONFIGURATION_VERSION_CONFLICT");
    await expect(saveSetup(api(conflict, other), RID, form, 3)).rejects.toBe(conflict);
    const ended = refusal("RELATIONSHIP_ENDED");
    await expect(saveSetup(api(ended, saved()), RID, form, 3)).rejects.toBe(ended);
  });
});
