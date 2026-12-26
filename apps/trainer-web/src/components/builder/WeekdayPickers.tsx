import type { KeyboardEvent } from "react";
import type { MealPrescription, WorkoutDay } from "@fitbud/contracts";
import { Check, TriangleAlert } from "lucide-react";
import { moveSessionToWeekday, updateMeal } from "../plan-composition";
import { Button } from "../ui";
import type { Change } from "./change";
import { WEEK_ORDER, weekdayShort } from "./weekdays";

/**
 * Arrow keys look at the other days without choosing one: every choice moves a
 * workout, and may swap it with another. Space or Enter chooses.
 */
function lookWithArrows(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    event.target.click();
    return;
  }
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const days = [
    ...event.currentTarget.querySelectorAll<HTMLInputElement>("input:not(:disabled)"),
  ];
  const at = days.indexOf(event.target as HTMLInputElement);
  days[(at + step + days.length) % days.length]?.focus();
}

/** The workout's weekday, chosen on the workout itself. */
export function WorkoutWeekdayPicker({
  day,
  days,
  onChange,
  onPicked,
}: {
  day: WorkoutDay;
  days: readonly WorkoutDay[];
  onChange: Change;
  onPicked: (weekday: number) => void;
}) {
  const unset = day.weekday == null;
  const swaps = !unset && days.some((other) => other.id !== day.id && other.weekday != null);
  return (
    <fieldset className="pb-days" data-schedule-focus="workout">
      <legend>{unset ? "Pick a weekday" : "Move to"}</legend>
      <div className="pb-days-row" onKeyDown={lookWithArrows}>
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
              className={["pb-day", on ? "is-on" : "", taken ? "is-taken" : ""]
                .filter(Boolean)
                .join(" ")}
              title={hint}
            >
              <input
                type="radio"
                name={`weekday-${day.id}`}
                aria-label={hint}
                checked={on}
                disabled={taken}
                onChange={() => {
                  onChange((current) => moveSessionToWeekday(current, day.id, weekday));
                  onPicked(weekday);
                }}
              />
              {on ? <Check size={14} strokeWidth={2.5} aria-hidden /> : null}
              {weekdayShort(weekday)}
            </label>
          );
        })}
      </div>
      {unset ? (
        <p className="pb-warn">
          <TriangleAlert size={14} strokeWidth={2} aria-hidden />
          No weekday yet, so this workout won&apos;t be scheduled.
        </p>
      ) : swaps ? (
        <p className="pb-hint">Picking a day that has a workout swaps the two.</p>
      ) : null}
    </fieldset>
  );
}

/** The days a meal is on. */
export function MealDaysPicker({
  meal,
  onChange,
}: {
  meal: MealPrescription;
  onChange: Change;
}) {
  const applicable = meal.applicableWeekdays ?? [];
  const set = (days: number[]) =>
    onChange((current) => updateMeal(current, meal.id, { applicableWeekdays: days }));
  return (
    <fieldset className="pb-days" data-schedule-focus="nutrition">
      <legend>Days</legend>
      <div className="pb-days-row">
        {WEEK_ORDER.map((weekday) => {
          const on = applicable.includes(weekday);
          return (
            <label key={weekday} className={on ? "pb-day is-on" : "pb-day"}>
              <input
                type="checkbox"
                checked={on}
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
      {applicable.length < 7 ? (
        <Button variant="ghost" className="pb-link" onClick={() => set([0, 1, 2, 3, 4, 5, 6])}>
          Every day
        </Button>
      ) : null}
      {applicable.length === 0 ? (
        <p className="pb-warn">
          <TriangleAlert size={14} strokeWidth={2} aria-hidden />
          No days yet, so this meal won&apos;t be scheduled.
        </p>
      ) : null}
    </fieldset>
  );
}
