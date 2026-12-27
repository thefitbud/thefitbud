import type { WeekDay, WeekReadModel } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { Dumbbell, Utensils } from "lucide-react";
import { CardLink, IconTile } from "../card/Card";
import { mealsMark, workoutMark } from "./marks";
import "./day-panel.css";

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
    <span className="dm-bar" aria-hidden="true">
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
    <div className="dm-food">
      <div className="dm-macro is-kcal">
        <span>Energy</span>
        <b>
          {formatNumber(logged.kcal)}
          {assigned?.kcal ? <small> of {formatNumber(assigned.kcal)}</small> : null} kcal
        </b>
        <Bar value={logged.kcal} max={assigned?.kcal ?? 0} tone="kcal" />
      </div>
      {rows.map(([name, value, planned, tone]) => (
        <div className="dm-macro" key={name}>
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

/** The day chosen on a week board, in words, with a link to what was logged. */
export function DayPanel({
  relationshipId,
  day,
  today,
  nutrition,
  testId,
}: {
  relationshipId: string;
  day: WeekDay;
  today: string;
  nutrition?: WeekReadModel["todayNutrition"];
  testId?: string;
}) {
  const meals = mealsMark(day, today);
  const isToday = day.date === today;
  return (
    <div className="dm-daybox" data-testid={testId}>
      <div className="dm-daybox-h">
        <h3>{isToday ? `Today, ${formatCivilDate(day.date)}` : formatCivilDate(day.date)}</h3>
        <CardLink
          to={`/clients/${relationshipId}/activity?date=${day.date}`}
          label={`See everything logged on ${formatCivilDate(day.date)}`}
        >
          See what was logged
        </CardLink>
      </div>
      <div className="dm-daybox-b">
        <div className="dm-dayline">
          <IconTile icon={Dumbbell} tone="workout" />
          <span className="fc-row-tx">
            <b>{day.state === "rest" ? "Rest day" : (day.workoutLabel ?? "Workout")}</b>
            <span>{day.state === "rest" ? "No workout planned" : workoutMark(day, today).label}</span>
          </span>
        </div>
        <div className="dm-dayline">
          <IconTile icon={Utensils} tone="meal" />
          <span className="fc-row-tx">
            <b>Meals</b>
            <span>
              {meals.label}
              {isToday && meals.count ? " so far" : ""}
            </span>
          </span>
        </div>
      </div>
      {nutrition && nutrition.date === day.date ? <FoodToday nutrition={nutrition} /> : null}
    </div>
  );
}
