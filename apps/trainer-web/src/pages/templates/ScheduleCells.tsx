import { formatNumber } from "@fitbud/core";
import type { PlanTemplateListItem, PlanTemplateType } from "@fitbud/contracts";
import { WEEK_ORDER, count, weekdayLong } from "../../components/plan-view/planView";

type Props = {
  templateType: PlanTemplateType;
  summary: PlanTemplateListItem["structureSummary"];
};

const range = ({ min, max }: { min: number; max: number }) =>
  min === max ? formatNumber(max) : `${formatNumber(min)}–${formatNumber(max)}`;

function Dash({ says }: { says: string }) {
  return (
    <span className="tpl-none">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{says}</span>
    </span>
  );
}

/** When the template asks for something: training weekdays, or meals a day. */
export function ScheduleCell({ templateType, summary }: Props) {
  if (!summary) return <Dash says="Schedule not known" />;
  if (templateType === "nutrition") {
    const { mealsPerDay: perDay, meals } = summary;
    if (!perDay) return <span className="tpl-sched-t">{count(meals, "meal")}</span>;
    return (
      <span className="tpl-sched">
        <span className="tpl-sched-t">
          {range(perDay)} {perDay.max === 1 ? "meal" : "meals"} a day
        </span>
        <span className="tpl-bars is-meal" aria-hidden="true">
          {Array.from({ length: Math.min(8, perDay.max) }, (_, i) => (
            <i key={i} className="is-on" />
          ))}
        </span>
      </span>
    );
  }
  const weekdays = summary.trainingWeekdays;
  if (!weekdays) return <span className="tpl-sched-t">{count(summary.workoutDays, "day")}</span>;
  const on = WEEK_ORDER.filter((day) => weekdays.includes(day));
  return (
    <span className="tpl-sched">
      <span className="tpl-sched-t">
        {on.length > 0 ? count(on.length, "day") : count(summary.workoutDays, "workout")}
      </span>
      <span className="tpl-bars" aria-hidden="true">
        {WEEK_ORDER.map((day) => (
          <i key={day} className={on.includes(day) ? "is-on" : undefined} />
        ))}
      </span>
      <span className="sr-only">
        {on.length > 0 ? `: ${on.map(weekdayLong).join(", ")}` : ", not on a weekday yet"}
      </span>
    </span>
  );
}

/** What it adds up to: sets for training, kcal a day for meals. */
export function TotalCell({ templateType, summary }: Props) {
  if (!summary) return <Dash says="Total not known" />;
  if (templateType === "nutrition") {
    if (!summary.kcalPerDay) return <Dash says="kcal not known" />;
    return <span className="tpl-total">{range(summary.kcalPerDay)} kcal</span>;
  }
  return (
    <span className="tpl-total">
      {summary.sets === undefined
        ? count(summary.exercises, "exercise")
        : count(summary.sets, "set")}
    </span>
  );
}
