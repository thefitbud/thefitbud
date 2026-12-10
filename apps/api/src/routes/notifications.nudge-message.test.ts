import { describe, expect, it } from "vitest";
import { nudgeFailureMessage } from "./notifications.js";

describe("nudgeFailureMessage (D-DPF-4)", () => {
  it.each([
    ["RELATIONSHIP_ENDED", null, "Ended relationships do not send reminders."],
    ["ACTIVITY_RESOLVED", null, "This activity is already resolved."],
    ["NUDGE_LIMIT", null, "You can remind this client again tomorrow."],
    ["NUDGE_RATE_LIMITED", 12, "You can remind again in 12 min"],
    ["NUDGE_RATE_LIMITED", null, "Reminder limit reached. Try again later."],
    ["ACTIVITY_NOT_FOUND", null, "That item is no longer open. Pick another or close this."],
    ["RELATIONSHIP_NOT_FOUND", null, "That item is no longer open. Pick another or close this."],
  ])("%s -> static line", (code, mins, line) => {
    expect(nudgeFailureMessage(code, mins)).toBe(line);
  });

  it("the fall-through no longer says 'Activity not found.'", () => {
    expect(nudgeFailureMessage("ACTIVITY_NOT_FOUND", null)).not.toContain("not found");
  });
});
