import { describe, expect, it } from "vitest";
import { readableInterventionSummary, resolveSummary } from "./intervention-summary.js";
import { mapIntervention } from "./mappers.js";

const stored = (kind: "resolve" | "note", summary: string) => ({
  id: "i",
  coachingRelationshipId: "r",
  trainerUserId: "t",
  exceptionId: null,
  checkinId: null,
  kind,
  summary,
  resultingPlanVersionId: null,
  createdAt: "2026-10-26T00:00:00.000Z",
  updatedAt: "2026-10-26T00:00:00.000Z",
});

describe("resolve summaries", () => {
  it.each([
    ["talked", "Talked"],
    ["plan_adjusted", "Plan adjusted"],
    ["no_action", "No action"],
    ["other", "Other"],
  ])("writes %s in words, the same for new and already-stored rows", (code, words) => {
    const expected = `Resolved: ${words} · Missed workout`;
    expect(resolveSummary(code, "Missed workout")).toBe(expected);
    expect(mapIntervention(stored("resolve", `Resolved (${code}): Missed workout`)).summary).toBe(expected);
    expect(mapIntervention(stored("resolve", expected)).summary).toBe(expected);
  });

  it("leaves a trainer's own note exactly as written", () => {
    const note = stored("note", "Resolved (other): said on the phone");
    expect(readableInterventionSummary(note)).toBe(note.summary);
  });
});
