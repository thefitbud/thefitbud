import { AlertTriangle } from "lucide-react";
import { Link } from "react-router-dom";
import type { ConsistencyWarning } from "@fitbud/contracts";

/** The difference in one line; the numbers are the API's. */
function sentence({ code, expected, actual }: ConsistencyWarning): string {
  switch (code) {
    case "workout_sessions":
      return `The plan has ${actual} ${actual === 1 ? "workout" : "workouts"} a week; coaching setup says ${expected}.`;
    case "meal_slots":
      return `The plan has ${actual} ${actual === 1 ? "meal" : "meals"} on some days; coaching setup says ${expected}.`;
    case "workout_weekdays":
      return `${expected - actual} of ${expected} workouts have no day, so they are not on the calendar.`;
    case "meal_weekdays":
      return `${expected - actual} of ${expected} meals have no days, so they are not on the calendar.`;
  }
}

/** The plan and the coaching setup disagree: one quiet strip, with the ways to settle it. */
export function PlanConsistencyNotice({
  warnings,
  acknowledged,
  acting = false,
  onAcknowledge,
  onAdjustPlan,
  planTo,
  configureTo,
  showPlanLink,
  showConfigureLink,
}: {
  warnings: readonly ConsistencyWarning[];
  acknowledged: boolean;
  acting?: boolean;
  onAcknowledge?: () => void;
  onAdjustPlan?: () => void;
  planTo: string;
  configureTo: string;
  showPlanLink: boolean;
  showConfigureLink: boolean;
}) {
  if (warnings.length === 0 || acknowledged) return null;
  return (
    <section
      className="attention-banner"
      role="status"
      aria-label="Plan and coaching setup differ"
      data-testid="plan-consistency"
    >
      <AlertTriangle size={18} strokeWidth={1.9} aria-hidden />
      <ul>
        {warnings.map((warning) => (
          <li key={warning.code}>{sentence(warning)}</li>
        ))}
      </ul>
      <div className="attention-banner-actions">
        {showPlanLink ? (
          onAdjustPlan ? (
            <button type="button" disabled={acting} onClick={onAdjustPlan}>
              Adjust plan
            </button>
          ) : (
            <Link to={planTo}>Adjust plan</Link>
          )
        ) : null}
        {showConfigureLink ? <Link to={configureTo}>Change setup</Link> : null}
        {onAcknowledge ? (
          <button type="button" disabled={acting} onClick={onAcknowledge}>
            Keep both
          </button>
        ) : null}
      </div>
    </section>
  );
}
