import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type {
  ProgressMetricKey,
  ProgressMetricSeries,
  StrengthWeekCount,
} from "@fitbud/contracts";
import { SparkBars, SparkLine } from "./Spark";
import {
  BODY_KEYS,
  RATING_KEYS,
  WEIGHT_KEYS,
  formatMetricDifference,
  formatMetricValue,
  metricLabel,
  type MetricGroup,
} from "./metricKeys";

export type RailView = { group: MetricGroup; focus: ProgressMetricKey };

/** The two "Training" rows, from the workout logs (frame 160e). */
export type WorkoutsRow = "completed" | "exercises";

export type WorkoutsSummary = {
  /** Finished workouts since start. */
  completed: number;
  /** Planned workouts since start. */
  planned: number;
  /** Lifts with charted sets. */
  lifts: number;
  /** The latest weeks of the range, oldest first, for the small bars. */
  weeks: StrengthWeekCount[];
};

type Props = {
  /** All-time series per key: decides which rows are listed. */
  series: Partial<Record<ProgressMetricKey, ProgressMetricSeries>>;
  /**
   * The series the values and changes are read from: the selected range, like the KPI row
   * (or the all-time series while the range loads, with `scope` saying so).
   */
  valueSeries: Partial<Record<ProgressMetricKey, ProgressMetricSeries>>;
  /** What window every figure in the list covers, said once at its top: "last 12 weeks", "all time". */
  scope: string;
  view: RailView;
  /** The metric on the right-hand scale (frame 160d), shown in the compare colour. */
  compare: ProgressMetricKey | null;
  /** Shown when the client has planned or logged workouts. */
  workouts: WorkoutsSummary | null;
  /** The selected workouts row; when set, no metric row is selected. */
  workoutsRow: WorkoutsRow | null;
  /** Lists the two workouts rows as "No entries" when there is no summary (frame 161). */
  showEmptyWorkouts: boolean;
  /** Keys the client's check-in form asks: listed as "No entries" until answered (frames 160g, 161). */
  formKeys: readonly ProgressMetricKey[];
  photoDates: number;
  /** The photos view (frame 160f) is open; no other row is selected. */
  photosOpen: boolean;
  relationshipId: string;
  onSelect: (group: MetricGroup, key: ProgressMetricKey) => void;
  onWorkouts: (row: WorkoutsRow) => void;
  onPhotos: () => void;
};

const NO_ENTRIES = "No entries";

function latestValue(
  key: ProgressMetricKey,
  row: ProgressMetricSeries | undefined,
): string {
  const last = row?.points.at(-1);
  if (!last) return NO_ENTRIES;
  // One body measurement is a single reading, not a latest value (frame 160g).
  if (row!.points.length === 1 && row!.unit === "cm" && key !== "weight") {
    return "1 entry";
  }
  return formatMetricValue(last.value, row!.unit);
}

/**
 * The change under a rail value: a measurement against the first entry, a 1 to 5 rating
 * against the entry before it. Nothing when there is one entry or no change to show.
 */
function changeText(row: ProgressMetricSeries | undefined): string | null {
  const points = row?.points ?? [];
  if (points.length < 2) return null;
  const last = points.at(-1)!;
  const base = row!.unit === null ? points.at(-2)! : points[0]!;
  return formatMetricDifference(last.value - base.value, row!.unit);
}

export function hasPoints(row: ProgressMetricSeries | undefined): boolean {
  return (row?.points.length ?? 0) > 0;
}

type RailEntry = { group: MetricGroup; key: ProgressMetricKey };

/**
 * Every metric the client has, with its latest value, its change and a small line of its
 * entries, so the trainer sees what moved before opening one (D-WEB-25). Each group is a tab
 * list; the open metric is charted beside it.
 */
export function MetricRail({
  series,
  valueSeries,
  scope,
  view,
  compare,
  workouts,
  workoutsRow,
  showEmptyWorkouts,
  formKeys,
  photoDates,
  photosOpen,
  relationshipId,
  onSelect,
  onWorkouts,
  onPhotos,
}: Props) {
  const listed = (key: ProgressMetricKey) =>
    hasPoints(series[key]) || formKeys.includes(key);
  const bodyEntries: RailEntry[] = [
    ...WEIGHT_KEYS.map((key) => ({ group: "weight" as const, key })),
    ...BODY_KEYS.filter(listed).map((key) => ({ group: "body" as const, key })),
  ];
  const ratingEntries: RailEntry[] = RATING_KEYS.filter(listed).map((key) => ({
    group: "ratings" as const,
    key,
  }));

  const isSelected = (group: MetricGroup, key: ProgressMetricKey) =>
    workoutsRow === null &&
    !photosOpen &&
    view.group === group &&
    view.focus === key;

  function rowClass(selected: boolean, compared = false) {
    return `pg-rail-tab${selected ? " is-selected" : ""}${compared ? " is-compared" : ""}`;
  }

  function emptyRow(key: string, label: string) {
    return (
      <button
        key={key}
        type="button"
        role="tab"
        aria-selected={false}
        aria-disabled="true"
        disabled
        className="pg-rail-tab is-empty"
      >
        <span className="pg-rail-label">{label}</span>
        <span className="pg-rail-value">{NO_ENTRIES}</span>
      </button>
    );
  }

  function metricRow({ group, key }: RailEntry) {
    // Weight stays selectable with no entries: it is the default view.
    if (group !== "weight" && !hasPoints(series[key])) {
      return emptyRow(key, metricLabel(key));
    }
    const selected = isSelected(group, key);
    const compared = compare === key && workoutsRow === null;
    const values = valueSeries[key];
    const change = changeText(values);
    return (
      <button
        key={key}
        type="button"
        role="tab"
        aria-selected={selected}
        aria-controls="pg-panel"
        className={rowClass(selected, compared)}
        onClick={() => onSelect(group, key)}
      >
        <span className="pg-rail-label">
          {metricLabel(key)}
          {compared ? <span className="sr-only"> (compared)</span> : null}
        </span>
        <SparkLine
          points={values?.points ?? []}
          domain={group === "ratings" ? [1, 5] : undefined}
        />
        <span className="pg-rail-figures">
          <span className="pg-rail-value">{latestValue(key, values)}</span>
          {change ? (
            <span className="pg-rail-change">
              <span className="sr-only">Change </span>
              {change}
            </span>
          ) : null}
        </span>
      </button>
    );
  }

  function group(id: string, text: string, rows: ReactNode) {
    return (
      <div className="pg-rail-group">
        <p className="pg-rail-heading" id={id}>
          {text}
        </p>
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-labelledby={id}
          className="pg-rail-tabs"
        >
          {rows}
        </div>
      </div>
    );
  }

  const workoutsOpen = (row: WorkoutsRow) => workoutsRow === row && !photosOpen;

  return (
    <aside className="pg-rail fc" aria-label="Metrics">
      <p className="pg-rail-top">
        Latest value and change, <span data-testid="pg-rail-scope">{scope}</span>
      </p>
      {group("pg-rail-body", "Body", bodyEntries.map(metricRow))}
      {workouts || showEmptyWorkouts
        ? group(
            "pg-rail-workouts",
            "Training",
            workouts ? (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workoutsOpen("completed")}
                  aria-controls="pg-panel"
                  className={rowClass(workoutsOpen("completed"))}
                  onClick={() => onWorkouts("completed")}
                >
                  <span className="pg-rail-label">Workouts done</span>
                  <SparkBars weeks={workouts.weeks} />
                  <span className="pg-rail-figures">
                    <span className="pg-rail-value">
                      {`${workouts.completed} of ${workouts.planned}`}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workoutsOpen("exercises")}
                  aria-controls="pg-panel"
                  className={rowClass(workoutsOpen("exercises"))}
                  onClick={() => onWorkouts("exercises")}
                >
                  <span className="pg-rail-label">Exercise history</span>
                  <span className="pg-rail-figures">
                    <span className="pg-rail-value">
                      {workouts.lifts === 1 ? "1 lift" : `${workouts.lifts} lifts`}
                    </span>
                  </span>
                </button>
              </>
            ) : (
              <>
                {emptyRow("completed", "Workouts done")}
                {emptyRow("exercises", "Exercise history")}
              </>
            ),
          )
        : null}
      {ratingEntries.length
        ? group("pg-rail-ratings", "Check-in answers", ratingEntries.map(metricRow))
        : null}
      {group(
        "pg-rail-photos",
        "Photos",
        photoDates === 0 ? (
          emptyRow("photos", "Progress photos")
        ) : (
          <button
            type="button"
            role="tab"
            aria-selected={photosOpen}
            aria-controls="pg-panel"
            className={rowClass(photosOpen)}
            onClick={onPhotos}
          >
            <span className="pg-rail-label">Progress photos</span>
            <span className="pg-rail-figures">
              <span className="pg-rail-value">
                {photoDates === 1 ? "1 date" : `${photoDates} dates`}
              </span>
            </span>
          </button>
        ),
      )}
      <p className="pg-rail-foot">
        Your own questions are not charted.{" "}
        <Link to={`/clients/${relationshipId}/check-ins`}>See answers in Check-ins</Link>
      </p>
    </aside>
  );
}
