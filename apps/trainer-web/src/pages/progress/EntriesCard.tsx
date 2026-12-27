import { useState } from "react";
import { Link } from "react-router-dom";
import type {
  Measurement,
  MeasurementType,
  ProgressMetricKey,
  ProgressMetricPoint,
} from "@fitbud/contracts";
import { formatLocalDate } from "@fitbud/core";
import { Card } from "../../components/card/Card";
import { coachEntryTag, isWithinWindow } from "../log-entry/logEntryModel";
import {
  formatMetricDifference,
  formatMetricValue,
  formatPointDate,
  metricLabel,
} from "./metricKeys";

const LATEST_ROWS = 5;

/** The stored measurement type of a charted key. Arm and thigh come only from check-ins. */
const TYPE_OF_KEY: Partial<Record<ProgressMetricKey, MeasurementType>> = {
  weight: "body_weight_kg",
  waist: "waist_cm",
  hips: "hip_cm",
  chest: "chest_cm",
};

type Props = {
  metric: ProgressMetricKey;
  unit: string;
  points: readonly ProgressMetricPoint[];
  measurements: readonly Measurement[];
  /** Set when the stored measurements did not load: values stay, corrections need them. */
  measurementsError: string | null;
  onRetry: () => void;
  relationshipId: string;
  clientTimezone: string;
  /** Client-local today, YYYY-MM-DD. */
  today: string;
  ended: boolean;
  /** Left out while there are too few entries to read a change from. */
  showChange?: boolean;
};

/**
 * The values behind the chart, newest first: when, how much, the change from the entry
 * before, and where it came from. An entry of the last 7 days that did not come from a
 * check-in can be corrected here.
 */
export function EntriesCard({
  metric,
  unit,
  points,
  measurements,
  measurementsError,
  onRetry,
  relationshipId,
  clientTimezone,
  today,
  ended,
  showChange = true,
}: Props) {
  const [showAll, setShowAll] = useState(false);
  const type = TYPE_OF_KEY[metric];
  const stored = new Map<string, Measurement[]>();
  for (const row of measurements) {
    if (row.type !== type || row.source === "checkin" || row.checkinId !== null) continue;
    const day = formatLocalDate(new Date(row.observedAt), clientTimezone);
    stored.set(day, [...(stored.get(day) ?? []), row]);
  }
  const rows = points
    .map((point, index) => ({ point, previous: points[index - 1] }))
    .reverse();
  const shown = showAll ? rows : rows.slice(0, LATEST_ROWS);
  const canCorrect = (day: string) => !ended && isWithinWindow(day, today);
  const anyEdit = shown.some(({ point }) => canCorrect(point.localDate) && stored.has(point.localDate));

  return (
    <Card
      title={showAll ? "All entries in this range" : "Latest entries"}
      sub={`${metricLabel(metric)}, values as entered`}
      testId="pg-entries"
      level={3}
      action={
        rows.length > LATEST_ROWS ? (
          <button
            type="button"
            className="fc-link"
            aria-expanded={showAll}
            aria-controls="pg-entries-table"
            onClick={() => setShowAll((current) => !current)}
          >
            {showAll ? "Show latest only" : `View all ${rows.length}`}
          </button>
        ) : undefined
      }
    >
      {measurementsError && !ended ? (
        <p className="pg-entries-note" role="alert">
          {measurementsError} Entries can’t be corrected until this loads.{" "}
          <button type="button" className="fc-link" onClick={onRetry}>
            Try again
          </button>
        </p>
      ) : null}
      <div className="pg-table-wrap">
        <table className="pg-table" id="pg-entries-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col" className="is-r">
                {metricLabel(metric)}
              </th>
              {showChange ? (
                <th scope="col" className="is-r">
                  Change
                </th>
              ) : null}
              <th scope="col" className="pg-src">Source</th>
              {anyEdit ? (
                <th scope="col">
                  <span className="sr-only">Correct</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ point, previous }) => {
              const day = formatPointDate(point.localDate);
              const entries = stored.get(point.localDate) ?? [];
              const tag = entries.map((row) => coachEntryTag(row, clientTimezone)).find(Boolean);
              return (
                <tr key={point.localDate}>
                  <td>{day}</td>
                  <td className="pg-num is-r pg-strong">{formatMetricValue(point.value, unit)}</td>
                  {showChange ? (
                    <td className="pg-num is-r">
                      {previous ? formatMetricDifference(point.value - previous.value, unit) : "—"}
                    </td>
                  ) : null}
                  <td className="pg-src">
                    {point.checkinId ? (
                      <Link
                        className="progress-checkin-link"
                        to={`/clients/${relationshipId}/check-ins/${point.checkinId}`}
                      >
                        From check-in
                      </Link>
                    ) : (
                      (tag ?? "Measurement entry")
                    )}
                  </td>
                  {anyEdit ? (
                    <td className="is-r">
                      {canCorrect(point.localDate)
                        ? entries.map((row) => (
                            <Link
                              key={row.id}
                              className="fc-link le-entry-link"
                              aria-label={`Edit ${metricLabel(metric)} ${day}, ${row.value} ${row.unit}`}
                              to={`/clients/${relationshipId}/log-entry/measurement/${row.id}`}
                            >
                              {/* Not the value on this line, or one of two: name it. */}
                              {entries.length > 1 || row.value !== point.value
                                ? `Edit ${row.value} ${row.unit}`
                                : "Edit"}
                            </Link>
                          ))
                        : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
