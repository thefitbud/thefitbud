import { ClipboardCheck, Dumbbell, ListChecks, UtensilsCrossed } from "lucide-react";

export type ActivityView = "changes" | "workout" | "meal" | "checkin";

const OPTIONS = [
  ["changes", "Changes", ListChecks],
  ["workout", "Workouts", Dumbbell],
  ["meal", "Meals", UtensilsCrossed],
  ["checkin", "Check-ins", ClipboardCheck],
] as const;

/**
 * Changes is the chronological list of deviations; the other three are the
 * full log of every workout, meal and check-in ("View log").
 */
export function ActivityTypeSegment({
  value,
  onChange,
}: {
  value: ActivityView;
  onChange: (next: ActivityView) => void;
}) {
  return (
    <div className="ui-seg activity-type-segment" role="group" aria-label="Activity type">
      {OPTIONS.map(([type, label, TypeIcon]) => (
        <button
          key={type}
          type="button"
          className={value === type ? "is-on" : undefined}
          aria-pressed={value === type}
          onClick={() => onChange(type)}
        >
          <TypeIcon className="ui-i" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
