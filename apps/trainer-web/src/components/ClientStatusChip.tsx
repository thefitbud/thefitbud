import type { AdherenceState, OnboardingStatus } from "@fitbud/contracts";
import { StatusChip } from "./StatusChip";

/**
 * One chip says where a client stands, in the list and on their own page
 * (D-WEB-21): their stage until coaching starts, then how it is going. "Active"
 * beside "On track" said the same thing twice.
 */
export function ClientStatusChip({
  status,
  adherenceState,
  paused = false,
  label,
}: {
  status: OnboardingStatus;
  adherenceState: AdherenceState;
  paused?: boolean;
  /** Replaces the stage's name: "Ended Sat 3 Oct". */
  label?: string;
}) {
  if (paused && status !== "ended") {
    return (
      <span className="status-chip status-chip-neutral" data-kind="lifecycle" data-value="paused">
        <span>Paused</span>
      </span>
    );
  }
  if (status === "active" && adherenceState !== "not_available") {
    return <StatusChip kind="adherence" value={adherenceState} />;
  }
  return <StatusChip kind="lifecycle" value={status} {...(label ? { label } : {})} />;
}
