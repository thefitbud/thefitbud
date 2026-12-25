import { labelFor } from "@fitbud/core";

/** How a resolve is written into the client's history: plain words, never the code. */
export function resolveSummary(outcome: string, item: string): string {
  return `Resolved: ${labelFor("resolve_outcome", outcome)} · ${item}`;
}

/** Rows stored before this wording read `Resolved (no_action): item`; word them the same way. */
export function readableInterventionSummary(row: { kind: string; summary: string }): string {
  if (row.kind !== "resolve") return row.summary;
  const stored = /^Resolved \(([a-z_]+)\): /.exec(row.summary);
  return stored ? resolveSummary(stored[1]!, row.summary.slice(stored[0].length)) : row.summary;
}
