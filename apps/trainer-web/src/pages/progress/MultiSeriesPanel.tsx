import { Plus } from "lucide-react";
import type {
  ProgressMetricKey,
  ProgressMetricSeries,
} from "@fitbud/contracts";
import { MetricLineChart, seriesColor, type ChartSeries } from "./MetricLineChart";
import {
  formatMetricDifference,
  formatMetricValue,
  formatPointDate,
  metricLabel,
  styleAt,
} from "./metricKeys";
import { KpiRow, kpiDifference, kpiValue, workoutsKpi, type Kpi, type WorkoutsKpi } from "./KpiRow";

type Props = {
  kind: "body" | "ratings";
  /** The lines on the chart: the focused key first. */
  keys: ProgressMetricKey[];
  /** Every key of the group with entries; the ones not on the chart can be added from the key. */
  available: ProgressMetricKey[];
  onToggle: (key: ProgressMetricKey) => void;
  series: Partial<Record<ProgressMetricKey, ProgressMetricSeries>>;
  clientFirstName: string;
  /** Finished and planned workouts in the range, from the logs; the KPI is left out when null. */
  workouts?: WorkoutsKpi | null;
};

function entriesText(count: number): string {
  return count === 1 ? "1 entry" : `${count} entries`;
}

function Swatch({ style }: { style: ChartSeries["style"] }) {
  return (
    <svg width="18" height="6" aria-hidden="true">
      <line
        x1="1"
        x2="17"
        y1="3"
        y2="3"
        style={{ stroke: seriesColor(style) }}
        strokeWidth="3"
        strokeDasharray={style.dash}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The chart key is also where lines are added and removed: one place for both. */
function LineKey({
  rows,
  available,
  onToggle,
}: {
  rows: ChartSeries[];
  available: ProgressMetricKey[];
  onToggle: (key: ProgressMetricKey) => void;
}) {
  const [focus] = rows;
  const order = [
    ...rows.slice(0, 1).map((row) => row.key),
    ...available.filter((key) => key !== focus?.key),
  ] as ProgressMetricKey[];
  return (
    <ul className="pg-lines" aria-label="Chart key">
      {order.map((key) => {
        const row = rows.find((candidate) => candidate.key === key);
        const only = Boolean(row) && rows.length === 1;
        return (
          <li key={key}>
            <label className={row ? "is-on" : undefined}>
              <input
                type="checkbox"
                className="sr-only"
                checked={Boolean(row)}
                disabled={only}
                aria-label={`Show ${metricLabel(key)} on the chart`}
                onChange={() => onToggle(key)}
              />
              {row ? <Swatch style={row.style} /> : <Plus size={13} aria-hidden />}
              {row ? `${row.label} · ${row.style.name}` : metricLabel(key)}
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** Frames 160b (ratings on a 1 to 5 axis) and 160c (several measurements together). */
export function MultiSeriesPanel({
  kind,
  keys,
  available,
  onToggle,
  series,
  clientFirstName,
  workouts = null,
}: Props) {
  const rows: ChartSeries[] = keys.map((key, index) => ({
    key,
    label: metricLabel(key),
    unit: series[key]?.unit ?? (kind === "ratings" ? null : "cm"),
    points: series[key]?.points ?? [],
    style: styleAt(index),
  }));
  const withData = rows.filter((row) => row.points.length > 0);
  // One metric only: the title names it and the numbers above the chart cover it.
  const alone = rows.length === 1 && available.length === 1;
  const counts = new Set(rows.map((row) => row.points.length));

  const title =
    kind === "ratings"
      ? "Ratings, 1 to 5"
      : rows.length === 1
        ? rows[0]!.label
        : "Body measurements";
  const subtitle =
    kind === "ratings"
      ? `${clientFirstName}'s own answers in check-ins · 1 is very low, 5 is very high`
      : `Measured in check-ins and logged entries · ${
          counts.size === 1
            ? `${entriesText(rows[0]?.points.length ?? 0)}${rows.length > 1 ? " each" : ""}`
            : `entries: ${rows.map((row) => `${row.label.toLowerCase()} ${row.points.length}`).join(", ")}`
        }`;

  const first = withData
    .flatMap((row) => row.points)
    .map((point) => point.localDate)
    .sort()[0];
  const last = withData
    .flatMap((row) => row.points)
    .map((point) => point.localDate)
    .sort()
    .at(-1);

  // KPIs follow the metric selected in the rail (the first row).
  const focus = rows[0];
  const focusFirst = focus?.points[0];
  const focusLast = focus?.points.at(-1);
  const kpis: Kpi[] = [];
  if (focus && focusFirst && focusLast) {
    kpis.push({
      key: "latest",
      label: `${focus.label} · ${formatPointDate(focusLast.localDate)}`,
      ...kpiValue(focusLast.value, focus.unit),
    });
    if (focus.points.length > 1) {
      kpis.push({
        key: "change",
        label: `Since ${formatPointDate(focusFirst.localDate)}`,
        ...kpiDifference(focusLast.value - focusFirst.value, focus.unit),
      });
    }
  }
  const done = workoutsKpi(workouts, "Workouts done");
  if (kpis.length && done) kpis.push(done);

  return (
    <>
      <div className="pg-panel-head">
        <div>
          <h2 id="pg-panel-title">{title}</h2>
          <p className="pg-subtitle">
            {subtitle}
          </p>
        </div>
      </div>

      {withData.length && first && last ? (
        <>
          <KpiRow items={kpis} />
          {alone ? null : <LineKey rows={rows} available={available} onToggle={onToggle} />}
          <MetricLineChart
            area={withData.length === 1}
            label={`${title}: ${rows.map((row) => row.label).join(", ")}, from ${formatPointDate(first)} to ${formatPointDate(last)}`}
            series={withData}
            fixedDomain={kind === "ratings" ? [1, 5] : undefined}
          />
          {kind === "ratings" ? (
            <dl className="pg-stats pg-stats-below">
              {rows.map((row) => {
                const latest = row.points.at(-1);
                return (
                  <div key={row.key}>
                    <dt>{row.label} · latest</dt>
                    <dd>
                      {latest ? (
                        <>
                          <span className="pg-stat-num">{latest.value}</span>{" "}
                          <span className="pg-stat-note">
                            of 5 · {formatPointDate(latest.localDate)}
                          </span>
                        </>
                      ) : (
                        <span className="pg-stat-note">
                          Not answered in this range
                        </span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ) : alone ? null : (
            <table className="pg-table pg-change-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Measurement</span>
                  </th>
                  <th scope="col">Start</th>
                  <th scope="col">Latest</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const start = row.points[0];
                  const end = row.points.at(-1);
                  return (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      <td className="pg-num">
                        {start ? (
                          <>
                            {formatMetricValue(start.value, row.unit)}
                            <span className="pg-cell-date">
                              {" "}
                              · {formatPointDate(start.localDate)}
                            </span>
                          </>
                        ) : (
                          "No entries"
                        )}
                      </td>
                      <td className="pg-num">
                        {end ? (
                          <>
                            {formatMetricValue(end.value, row.unit)}
                            <span className="pg-cell-date">
                              {" "}
                              · {formatPointDate(end.localDate)}
                            </span>
                          </>
                        ) : (
                          "No entries"
                        )}
                      </td>
                      <td className="pg-num">
                        {start && end && row.points.length > 1
                          ? formatMetricDifference(
                              end.value - start.value,
                              row.unit,
                            )
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      ) : (
        <p className="pg-empty" role="status">
          {kind === "ratings"
            ? "No ratings answered in this range."
            : "No measurements entered in this range."}
        </p>
      )}
    </>
  );
}
