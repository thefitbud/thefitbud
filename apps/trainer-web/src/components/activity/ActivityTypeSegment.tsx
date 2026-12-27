export type ActivityView = "changes" | "workout" | "meal" | "checkin";
export type ActivityLogType = Exclude<ActivityView, "changes">;

function Segment<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="ui-seg act-seg" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          className={value === option ? "is-on" : undefined}
          aria-pressed={value === option}
          onClick={() => {
            if (value !== option) onChange(option);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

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
    <Segment
      label="Activity view"
      options={[
        ["changes", "Changes"],
        ["log", "Full log"],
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
    <Segment
      label="Activity type"
      options={[
        ["workout", "Workouts"],
        ["meal", "Meals"],
        ["checkin", "Check-ins"],
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
