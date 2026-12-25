import type { MealPrescription, PlanContent, WorkoutDay } from "@fitbud/contracts";
import { Check, TriangleAlert } from "lucide-react";
import { moveSessionToWeekday, updateMeal } from "../plan-composition";
import { WEEK_ORDER, weekdayShort } from "./weekdays";

type Change = (update: (current: PlanContent) => PlanContent) => void;

/** The workout's weekday, chosen on the workout itself. */
export function WorkoutWeekdayPicker({
  day,
  days,
  onChange,
  readOnly,
}: {
  day: WorkoutDay;
  days: readonly WorkoutDay[];
  onChange: Change;
  readOnly: boolean;
}) {
  const unset = day.weekday == null;
  return (
    <fieldset className="weekday-pick" data-schedule-focus="workout">
      <legend>Weekday</legend>
      <div className="weekday-pick-row">
        {WEEK_ORDER.map((weekday) => {
          const holder = days.find((other) => other.id !== day.id && other.weekday === weekday);
          const on = day.weekday === weekday;
          // Swapping needs a weekday to give back; without one the day is taken.
          const taken = Boolean(holder) && unset;
          const hint = holder
            ? unset
              ? `${weekdayShort(weekday)}, taken by ${holder.name}`
              : `${weekdayShort(weekday)}, swaps with ${holder.name}`
            : weekdayShort(weekday);
          return (
            <label
              key={weekday}
              className={["weekday-chip", on ? "is-on" : "", taken ? "is-taken" : ""]
                .filter(Boolean)
                .join(" ")}
              title={hint}
            >
              <input
                type="radio"
                name={`weekday-${day.id}`}
                aria-label={hint}
                checked={on}
                disabled={readOnly || taken}
                onChange={() =>
                  onChange((current) => moveSessionToWeekday(current, day.id, weekday))
                }
              />
              {on ? <Check size={14} strokeWidth={2.5} aria-hidden /> : null}
              {weekdayShort(weekday)}
            </label>
          );
        })}
      </div>
      {unset ? (
        <p className="weekday-missing">
          <TriangleAlert size={14} strokeWidth={2} aria-hidden />
          No weekday yet, so this workout won&apos;t be scheduled.
        </p>
      ) : null}
    </fieldset>
  );
}

/** The days a meal is on. */
export function MealDaysPicker({
  meal,
  onChange,
  readOnly,
}: {
  meal: MealPrescription;
  onChange: Change;
  readOnly: boolean;
}) {
  const applicable = meal.applicableWeekdays ?? [];
  const set = (days: number[]) =>
    onChange((current) => updateMeal(current, meal.id, { applicableWeekdays: days }));
  return (
    <fieldset className="weekday-pick" data-schedule-focus="nutrition">
      <legend>Days</legend>
      <div className="weekday-pick-row">
        {WEEK_ORDER.map((weekday) => {
          const on = applicable.includes(weekday);
          return (
            <label key={weekday} className={on ? "weekday-chip is-on" : "weekday-chip"}>
              <input
                type="checkbox"
                checked={on}
                disabled={readOnly}
                onChange={() =>
                  set(
                    on
                      ? applicable.filter((value) => value !== weekday)
                      : [...applicable, weekday].sort((a, b) => a - b),
                  )
                }
              />
              {on ? <Check size={14} strokeWidth={2.5} aria-hidden /> : null}
              {weekdayShort(weekday)}
            </label>
          );
        })}
      </div>
      {!readOnly && applicable.length < 7 ? (
        <button type="button" className="button-link weekday-all" onClick={() => set([0, 1, 2, 3, 4, 5, 6])}>
          Every day
        </button>
      ) : null}
      {applicable.length === 0 ? (
        <p className="weekday-missing">
          <TriangleAlert size={14} strokeWidth={2} aria-hidden />
          No days yet, so this meal won&apos;t be scheduled.
        </p>
      ) : null}
    </fieldset>
  );
}
