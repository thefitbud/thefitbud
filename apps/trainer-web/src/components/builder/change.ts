import type { PlanContent } from "@fitbud/contracts";

/**
 * Edits the open draft. `message` says what just happened ("Goblet squat removed")
 * and offers Undo next to it, for changes that take something off the screen.
 */
export type Change = (
  update: (current: PlanContent) => PlanContent,
  message?: string,
) => void;
