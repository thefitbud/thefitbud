import type { StrengthWeekCount } from "@fitbud/contracts";
import type { ChartPoint } from "./MetricLineChart";

const W = 60;
const H = 24;
const PAD = 3;

function dayNumber(localDate: string): number {
  return Date.parse(`${localDate}T00:00:00.000Z`) / 86_400_000;
}

/**
 * A metric's entries as a small line, no axis: only the shape. The value and the change are
 * written beside it, so it is hidden from a screen reader. One entry has no line.
 */
export function SparkLine({
  points,
  domain,
}: {
  points: readonly ChartPoint[];
  /** Ratings run 1 to 5; otherwise the line is fitted to its own values. */
  domain?: [number, number];
}) {
  if (points.length < 2) return null;
  const values = points.map((point) => point.value);
  const low = domain?.[0] ?? Math.min(...values);
  const high = domain?.[1] ?? Math.max(...values);
  const start = dayNumber(points[0]!.localDate);
  const span = Math.max(1, dayNumber(points.at(-1)!.localDate) - start);
  const at = points.map((point) => ({
    x: PAD + ((dayNumber(point.localDate) - start) / span) * (W - PAD * 2),
    // A flat line sits in the middle.
    y: high === low ? H / 2 : PAD + ((high - point.value) / (high - low)) * (H - PAD * 2),
  }));
  const last = at.at(-1)!;
  return (
    <svg
      className="pg-spark"
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      data-testid="pg-spark"
    >
      <polyline points={at.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} />
      <circle cx={last.x} cy={last.y} r="2.4" />
    </svg>
  );
}

/** Finished (solid) over planned (pale) workouts of the last weeks. */
export function SparkBars({ weeks }: { weeks: readonly StrengthWeekCount[] }) {
  if (weeks.length < 2) return null;
  const top = Math.max(1, ...weeks.map((week) => Math.max(week.planned, week.count)));
  const slot = W / weeks.length;
  const bar = Math.min(7, slot - 2);
  const tall = (value: number) => (value / top) * (H - 2);
  return (
    <svg className="pg-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {weeks.map((week, index) => {
        const x = slot * index + (slot - bar) / 2;
        return (
          <g key={week.weekStart}>
            <rect
              className="pg-bar-planned"
              x={x}
              width={bar}
              y={H - tall(week.planned)}
              height={tall(week.planned)}
              rx={1.5}
            />
            <rect
              className="pg-bar-done"
              x={x}
              width={bar}
              y={H - tall(week.count)}
              height={tall(week.count)}
              rx={1.5}
            />
          </g>
        );
      })}
    </svg>
  );
}
