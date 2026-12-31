import { Seg } from "../ui/Seg";

export type ActivityView = "changes" | "workout" | "meal" | "checkin";
export type ActivityLogType = Exclude<ActivityView, "changes">;

/**
 * Changes is what the client did differently, newest first; Full log is every
 * workout, meal and check-in, one kind at a time.
 */
export function ActivityViewSegment({
  view,
  onChange,
}: {
  view: "changes" | "log";
  onChange: (next: "changes" | "log") => void;
}) {
  return (
    <Seg
      aria-label="Activity view"
      options={[
        { value: "changes", label: "Changes" },
        { value: "log", label: "Full log" },
      ]}
      value={view}
      onChange={onChange}
    />
  );
}

export function ActivityTypeSegment({
  value,
  onChange,
}: {
  value: ActivityLogType;
  onChange: (next: ActivityLogType) => void;
}) {
  return (
    <Seg
      aria-label="Activity type"
      options={[
        { value: "workout", label: "Workouts" },
        { value: "meal", label: "Meals" },
        { value: "checkin", label: "Check-ins" },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
