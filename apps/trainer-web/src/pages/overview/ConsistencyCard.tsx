import { useState } from "react";
import type { WeekReadModel } from "@fitbud/contracts";
import {
  addDaysToLocalDate,
  formatCivilDate,
  formatLocalDate,
  formatNumber,
} from "@fitbud/core";
import { ChevronLeft, ChevronRight, Dumbbell, Utensils } from "lucide-react";
import { Card, CardLink, IconTile } from "../../components/card/Card";
import { DayMarkLegend } from "../../components/day-marks/DayMarks";
import { mealsMark, workoutMark } from "../../components/day-marks/marks";
import { useClientWeek } from "../../components/day-marks/useClientWeek";
import { WeekBoard, WeekBoardSkeleton } from "../../components/day-marks/WeekBoard";
import { Button } from "../../components/ui";

type Nutrition = NonNullable<WeekReadModel["todayNutrition"]>;

/** "Sun 20 – Sat 26 Dec", or both months when the days cross one. */
export function dayRange(from: string, to: string): string {
  const a = formatCivilDate(from);
  const b = formatCivilDate(to);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? a.split(" ").slice(0, 2).join(" ") : a} – ${b}`;
}

/** The figures are always printed beside the bar; the bar alone says nothing. */
function Bar({ value, max, tone }: { value: number; max: number; tone: string }) {
  const width = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <span className="ov-bar" aria-hidden="true">
      <i className={`is-${tone}`} style={{ width: `${width}%` }} />
    </span>
  );
}

function FoodToday({ nutrition }: { nutrition: Nutrition }) {
  const { logged, assigned } = nutrition;
  const rows = [
    ["Protein", logged.proteinG, assigned?.proteinG, "protein"],
    ["Carbs", logged.carbsG, assigned?.carbsG, "carbs"],
    ["Fat", logged.fatG, assigned?.fatG, "fat"],
  ] as const;
  return (
    <div className="ov-food">
      <div className="ov-macro is-kcal">
        <span>Energy</span>
        <b>
          {formatNumber(logged.kcal)}
          {assigned?.kcal ? <small> of {formatNumber(assigned.kcal)}</small> : null} kcal
        </b>
        <Bar value={logged.kcal} max={assigned?.kcal ?? 0} tone="kcal" />
      </div>
      {rows.map(([name, value, planned, tone]) => (
        <div className="ov-macro" key={name}>
          <span>{name}</span>
          <b>
            {formatNumber(value)}
            {planned ? <small> of {formatNumber(planned)}</small> : null} g
          </b>
          <Bar value={value} max={planned ?? 0} tone={tone} />
        </div>
      ))}
    </div>
  );
}

/**
 * How the client is keeping to the plan: 7 days as marks, the same days and
 * counts as Home and the Clients list, and the chosen day in words underneath.
 */
export function ConsistencyCard({
  relationshipId,
  timeZone,
  startedOn,
  refreshKey,
}: {
  relationshipId: string;
  timeZone: string;
  /** First day of coaching; there is nothing to page back to before it. */
  startedOn: string | null;
  refreshKey?: unknown;
}) {
  const today = formatLocalDate(new Date(), timeZone);
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const end = addDaysToLocalDate(today, -7 * back);
  const start = addDaysToLocalDate(end, -6);
  const { week, failed, retry } = useClientWeek(relationshipId, end, refreshKey);

  const selected = picked && picked >= start && picked <= end ? picked : end;
  const day = week?.days.find((d) => d.date === selected);
  const meals = day ? mealsMark(day, today) : { label: "", count: undefined };
  const nutrition = week?.todayNutrition;
  const page = (by: number) => {
    setBack((n) => Math.max(0, n + by));
    setPicked(null);
  };

  return (
    <Card
      title="Consistency"
      testId="ov-consistency"
      action={
        <span className="ov-pager" role="group" aria-label="Which 7 days">
          {back > 0 ? (
            <button type="button" className="fc-link" onClick={() => page(-back)}>
              Last 7 days
            </button>
          ) : null}
          <button
            type="button"
            className="ov-page"
            aria-label="Earlier 7 days"
            disabled={startedOn !== null && start <= startedOn}
            onClick={() => page(1)}
          >
            <ChevronLeft size={17} aria-hidden />
          </button>
          <span className="ov-range" aria-live="polite">
            {dayRange(start, end)}
          </span>
          <button
            type="button"
            className="ov-page"
            aria-label="Later 7 days"
            disabled={back === 0}
            onClick={() => page(-1)}
          >
            <ChevronRight size={17} aria-hidden />
          </button>
        </span>
      }
    >
      {failed ? (
        <p className="fc-none" role="alert">
          Couldn&apos;t load these days.{" "}
          <Button variant="ghost" size="sm" onClick={retry}>
            Retry
          </Button>
        </p>
      ) : (
        <div className="fc-body">
          {week ? (
            <WeekBoard
              days={week.days}
              today={today}
              label={`Consistency, ${dayRange(start, end)}`}
              selected={selected}
              onSelect={setPicked}
            />
          ) : (
            <WeekBoardSkeleton />
          )}
          <DayMarkLegend />
        </div>
      )}
      {day ? (
        <div className="ov-daybox" data-testid="ov-day">
          <div className="ov-daybox-h">
            <h3>{selected === today ? `Today, ${formatCivilDate(selected)}` : formatCivilDate(selected)}</h3>
            <CardLink
              to={`/clients/${relationshipId}/activity?date=${selected}`}
              label={`See everything logged on ${formatCivilDate(selected)}`}
            >
              See what was logged
            </CardLink>
          </div>
          <div className="ov-daybox-b">
            <div className="ov-dayline">
              <IconTile icon={Dumbbell} tone="workout" />
              <span className="fc-row-tx">
                <b>{day.state === "rest" ? "Rest day" : (day.workoutLabel ?? "Workout")}</b>
                <span>{day.state === "rest" ? "No workout planned" : workoutMark(day, today).label}</span>
              </span>
            </div>
            <div className="ov-dayline">
              <IconTile icon={Utensils} tone="meal" />
              <span className="fc-row-tx">
                <b>Meals</b>
                <span>
                  {meals.label}
                  {selected === today && meals.count ? " so far" : ""}
                </span>
              </span>
            </div>
          </div>
          {nutrition && nutrition.date === selected ? <FoodToday nutrition={nutrition} /> : null}
        </div>
      ) : null}
    </Card>
  );
}
