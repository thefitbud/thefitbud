import { useState } from "react";
import { Link } from "react-router-dom";
import type {
  StrengthExercise,
  StrengthPoint,
  StrengthReadModel,
  StrengthSession,
  StrengthWeekCount,
} from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { Seg } from "../../components/ui";
import { MetricLineChart, useWidth, type ChartPoint } from "./MetricLineChart";
import { formatPointDate, styleAt } from "./metricKeys";
import type { MetricRange } from "./useProgressMetrics";

type Mode = "top" | "total";

type Props = {
  model: StrengthReadModel;
  range: MetricRange;
  /** Client-local today, YYYY-MM-DD. */
  today: string;
  exerciseId: string | null;
  onExercise: (exerciseId: string) => void;
};

// Loads keep their hundredths ("18.75 kg"): logged kg are stored to two decimals.
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** "67.5 kg × 6", "Bodyweight × 9", "12 reps". */
export function formatSet(point: StrengthPoint, exercise: StrengthExercise): string {
  if (exercise.chartBy === "reps") {
    return point.reps === 1 ? "1 rep" : `${point.reps ?? 0} reps`;
  }
  const load =
    point.topLoadKg === null
      ? "Bodyweight"
      : `${NUMBER.format(point.topLoadKg)} kg`;
  return point.reps === null ? load : `${load} × ${point.reps}`;
}

/** Monday of the week that holds `localDate`. */
export function weekStartOf(localDate: string): string {
  const date = new Date(`${localDate}T00:00:00.000Z`);
  const back = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/** The exercise to open first: the one with the most charted sessions, then by name. */
export function defaultExercise(exercises: StrengthExercise[]): string | null {
  const sorted = [...exercises].sort(
    (a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name),
  );
  return sorted[0]?.exerciseId ?? null;
}

function chartPoints(
  exercise: StrengthExercise,
  mode: Mode,
): { points: ChartPoint[]; unit: "kg" | "reps"; left: number } {
  const unit = exercise.chartBy === "reps" ? "reps" : "kg";
  const points: ChartPoint[] = [];
  let left = 0;
  for (const point of exercise.points) {
    const value =
      exercise.chartBy === "reps"
        ? mode === "top"
          ? point.reps
          : point.totalReps
        : mode === "top"
          ? point.topLoadKg
          : point.volumeKg;
    if (value === null) left += 1;
    else points.push({ localDate: point.localDate, value });
  }
  return { points, unit, left };
}

function subtitleFor(exercise: StrengthExercise, mode: Mode): string {
  if (exercise.chartBy === "reps") {
    return mode === "top"
      ? "Bodyweight lift: most reps in one set, each session"
      : "Bodyweight lift: reps added up for each session";
  }
  return mode === "top"
    ? "Heaviest set of each session"
    : "Reps × kg added up for each session";
}

function rangeWords(range: MetricRange): string {
  if (range.range === "all") return "since start";
  if (range.range === "4w") return "in 4 weeks";
  if (range.range === "12w") return "in 12 weeks";
  return "in this range";
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 7.2v4M8 4.9v.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** Frame 160e lower half: completed (solid) against planned (pale) workouts per week. */
export function WeeklyBars({
  weeks,
  today,
}: {
  weeks: StrengthWeekCount[];
  today: string;
}) {
  const { ref, width } = useWidth(720);
  const thisWeek = weekStartOf(today);
  const top = Math.max(2, ...weeks.map((week) => Math.max(week.planned, week.count)));
  const max = top % 2 === 0 ? top : top + 1;
  const height = 150;
  const pad = { top: 22, right: 8, bottom: 26, left: 34 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(1, weeks.length);
  const barW = Math.min(40, slot * 0.6);
  const y = (value: number) => pad.top + innerH - (value / max) * innerH;
  const showCounts = slot >= 44;
  const label = (week: StrengthWeekCount) =>
    week.weekStart === thisWeek
      ? "This week"
      : `Week of ${formatCivilDate(week.weekStart, { includeWeekday: false })}`;

  // Week labels: the first, the last, and others no closer than about 150 px.
  const labelled = new Set<number>();
  const minGap = Math.max(1, Math.ceil(150 / slot));
  weeks.forEach((_, index) => {
    const last = weeks.length - 1;
    if (index === 0 || index === last) labelled.add(index);
    else if (index % minGap === 0 && last - index >= minGap / 2) labelled.add(index);
  });

  return (
    <div className="pg-chart pg-bars" ref={ref}>
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Workouts completed per week, ${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}`}
    >
      <g className="pg-chart-grid" aria-hidden="true">
        {[0, max / 2, max].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} />
            <text x={pad.left - 10} y={y(tick)} dy="0.32em" textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
      </g>
      {weeks.map((week, index) => {
        const cx = pad.left + slot * index + slot / 2;
        const isLast = index === weeks.length - 1;
        return (
          <g key={week.weekStart}>
            <title>{`${label(week)}: ${week.count} of ${week.planned} planned workouts completed`}</title>
            {week.planned > 0 ? (
              <rect
                className="pg-bar-planned"
                x={cx - barW / 2}
                width={barW}
                y={y(week.planned)}
                height={y(0) - y(week.planned)}
                rx={4}
              />
            ) : null}
            {week.count > 0 ? (
              <rect
                className="pg-bar-done"
                x={cx - barW / 2}
                width={barW}
                y={y(week.count)}
                height={y(0) - y(week.count)}
                rx={4}
              />
            ) : null}
            {showCounts && week.planned > 0 ? (
              <text
                className="pg-bar-count"
                x={cx}
                y={y(Math.max(week.planned, week.count)) - 6}
                textAnchor="middle"
              >
                {`${week.count} of ${week.planned}`}
              </text>
            ) : null}
            {labelled.has(index) ? (
              <text
                className="pg-bar-week"
                x={cx}
                y={height - 6}
                textAnchor={index === 0 && !isLast ? "start" : isLast && index !== 0 ? "end" : "middle"}
                dx={index === 0 && !isLast ? -barW / 2 : isLast && index !== 0 ? barW / 2 : 0}
              >
                {label(week)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
    </div>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * The current week so far, set beside recent weeks over the same Monday-to-today days, so
 * a part-done week is not read against whole ones. The full current week is labelled
 * separately in the header above.
 */
export function SameDays({
  weeks,
  elapsedDays,
  today,
}: {
  weeks: StrengthWeekCount[];
  elapsedDays: number;
  today: string;
}) {
  const thisWeek = weekStartOf(today);
  const recent = weeks.filter((week) => week.sameDays).slice(-4).reverse();
  if (recent.length < 2) return null;
  const span = elapsedDays === 1 ? WEEKDAYS[0]! : `${WEEKDAYS[0]}–${WEEKDAYS[elapsedDays - 1]}`;
  return (
    <div className="pg-same-days">
      <p className="pg-same-days-title">Same days of each week · {span}</p>
      <ul>
        {recent.map((week) => (
          <li
            key={week.weekStart}
            className={week.weekStart === thisWeek ? "is-now" : undefined}
          >
            <b>
              {week.sameDays!.count} of {week.sameDays!.planned}
            </b>
            <span>
              {week.weekStart === thisWeek
                ? "This week so far"
                : `Week of ${formatCivilDate(week.weekStart, { includeWeekday: false })}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Finished workouts against planned ones: this week next to the last ones, then every week. */
export function WorkoutsPanel({
  model,
  range,
  today,
}: Pick<Props, "model" | "range" | "today">) {
  const weeks = model.workoutsPerWeek;
  const done = weeks.reduce((sum, week) => sum + week.count, 0);
  const planned = weeks.reduce((sum, week) => sum + week.planned, 0);
  const current = weeks.at(-1)?.weekStart === weekStartOf(today) ? weeks.at(-1) : undefined;

  return (
    <>
      <div className="pg-panel-head">
        <div>
          <h2 id="pg-panel-title">Workouts done</h2>
          <p className="pg-subtitle">
            {done} of {planned} {rangeWords(range)}
            {current ? ` · ${current.count} of ${current.planned} in the full week` : ""}
          </p>
        </div>
      </div>
      {weeks.length ? (
        <>
          {current && model.elapsedDays ? (
            <SameDays weeks={weeks} elapsedDays={model.elapsedDays} today={today} />
          ) : null}
          <div className="pg-weeks-head">
            <h3>Each week</h3>
            <ul className="pg-bar-key" aria-hidden="true">
              <li className="is-done">Done</li>
              <li>Planned</li>
            </ul>
          </div>
          <WeeklyBars weeks={weeks} today={today} />
        </>
      ) : (
        <p className="pg-empty" role="status">
          No workouts planned or logged in this range.
        </p>
      )}
    </>
  );
}

/** "60 kg × 8", "BW × 12", "15 reps": one set as it was logged. */
export function formatLoggedSet(set: StrengthSession["sets"][number]): string {
  if (!set.load) return set.reps === null ? "Done" : set.reps === 1 ? "1 rep" : `${set.reps} reps`;
  return set.reps === null ? set.load : `${set.load} × ${set.reps}`;
}

/** The last sessions of one lift set by set; a row opens that day's log. */
function SetHistory({
  exercise,
  relationshipId,
}: {
  exercise: StrengthExercise;
  relationshipId: string;
}) {
  const sessions = exercise.recentSessions ?? [];
  if (!sessions.length) return null;
  const columns = Math.max(...sessions.map((session) => session.sets.length));
  return (
    <div className="pg-sets">
      <h3 id="pg-sets-title">Every set</h3>
      <p className="pg-subtitle">
        {sessions.length < exercise.sessions
          ? `The last ${sessions.length} sessions, as logged`
          : "As logged, newest first"}
      </p>
      <div className="pg-table-wrap">
        <table className="pg-table is-linked" aria-labelledby="pg-sets-title">
          <thead>
            <tr>
              <th scope="col">Date</th>
              {Array.from({ length: columns }, (_, index) => (
                <th scope="col" key={index}>
                  Set {index + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.assignmentId}>
                <th scope="row">
                  <Link
                    to={`/clients/${relationshipId}/activity?item=workout:${session.assignmentId}`}
                    aria-label={`Open the workout of ${formatPointDate(session.localDate)}`}
                  >
                    {formatPointDate(session.localDate)}
                  </Link>
                </th>
                {Array.from({ length: columns }, (_, index) => (
                  <td className="pg-num" key={index}>
                    {session.sets[index] ? (
                      formatLoggedSet(session.sets[index])
                    ) : (
                      <span aria-hidden="true">–</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** One lift: where it started, where it is, its chart, and every set of the last sessions. */
export function ExercisePanel({
  model,
  range,
  exerciseId,
  onExercise,
  relationshipId,
}: Omit<Props, "today"> & { relationshipId: string }) {
  const [mode, setMode] = useState<Mode>("top");
  const [showSets, setShowSets] = useState(false);
  const exercise =
    model.exercises.find((row) => row.exerciseId === exerciseId) ??
    model.exercises.find((row) => row.exerciseId === defaultExercise(model.exercises));
  const chart = exercise ? chartPoints(exercise, mode) : null;
  const first = exercise?.points[0];
  const latest = exercise?.points.at(-1);

  const uncharted = model.notCharted;

  return (
    <>
      <div className="pg-panel-head">
        <div>
          <h2 id="pg-panel-title">Exercise history</h2>
          {exercise ? (
            <p className="pg-subtitle">
              {subtitleFor(exercise, mode)}
            </p>
          ) : null}
        </div>
        {exercise ? (
          <div className="pg-head-controls">
            <label className="pg-select">
              <span className="sr-only">Exercise</span>
              <select
                value={exercise.exerciseId}
                onChange={(event) => onExercise(event.target.value)}
              >
                {model.exercises.map((row) => (
                  <option key={row.exerciseId} value={row.exerciseId}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            <Seg<Mode>
              aria-label="Chart value"
              options={[
                { value: "top", label: "Top set" },
                {
                  value: "total",
                  label: exercise.chartBy === "reps" ? "Total reps" : "Total reps × kg",
                },
              ]}
              value={mode}
              onChange={setMode}
            />
          </div>
        ) : null}
      </div>

      {exercise && first && latest && chart ? (
        <>
          <dl className="pg-stats">
            <div>
              <dt>
                {range.range === "all" ? "First logged" : "First in range"} ·{" "}
                {formatPointDate(first.localDate)}
              </dt>
              <dd className="pg-stat-num">{formatSet(first, exercise)}</dd>
            </div>
            <div>
              <dt>Latest · {formatPointDate(latest.localDate)}</dt>
              <dd className="pg-stat-num">{formatSet(latest, exercise)}</dd>
            </div>
            <div>
              <dt>Sessions with this lift</dt>
              <dd>
                <span className="pg-stat-num">{exercise.sessions}</span>{" "}
                <span className="pg-stat-note">of {exercise.plannedSessions} planned</span>
              </dd>
            </div>
          </dl>
          {chart.points.length ? (
            <MetricLineChart
              label={`${exercise.name}, ${mode === "top" ? "top set" : "total"} in ${chart.unit} per session, from ${formatPointDate(chart.points[0]!.localDate)} to ${formatPointDate(chart.points.at(-1)!.localDate)}`}
              series={[
                {
                  key: exercise.exerciseId,
                  label: exercise.name,
                  unit: chart.unit,
                  points: chart.points,
                  style: styleAt(0),
                },
              ]}
              gaps={{}}
              height={200}
            />
          ) : null}
          {chart.left > 0 ? (
            <p className="pg-chart-note">
              {chart.left === 1
                ? "1 session with bodyweight sets only is not on this kg chart."
                : `${chart.left} sessions with bodyweight sets only are not on this kg chart.`}
            </p>
          ) : null}
          <SetHistory exercise={exercise} relationshipId={relationshipId} />
        </>
      ) : (
        <p className="pg-empty" role="status">
          No lifts logged in this range.
        </p>
      )}

      {uncharted.sets > 0 ? (
        <div className="pg-banner">
          <div className="pg-banner-row">
            <InfoIcon />
            <p>
              {uncharted.sets === 1 ? "1 set" : `${uncharted.sets} sets`} not charted: load
              logged as text ("RPE 8", "red band"). Bodyweight lifts chart reps instead.
            </p>
            <button
              type="button"
              className="pg-link-btn"
              aria-expanded={showSets}
              aria-controls="pg-uncharted"
              onClick={() => setShowSets((open) => !open)}
            >
              {showSets ? "Hide sets" : "See sets"}
            </button>
          </div>
          {showSets ? (
            <ul id="pg-uncharted" className="pg-uncharted">
              {uncharted.items.map((item, index) => (
                <li key={`${item.localDate}-${index}`}>
                  <span>{formatPointDate(item.localDate)}</span>
                  <span>{item.exerciseName}</span>
                  <span>
                    {item.loadLabel}
                    {item.reps !== null ? ` × ${item.reps}` : ""}
                  </span>
                </li>
              ))}
              {uncharted.items.length < uncharted.sets ? (
                <li className="pg-uncharted-more">
                  Showing the latest {uncharted.items.length}.
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
