import type { ReactNode } from "react";
import type { WeekDay } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { Dumbbell, Utensils } from "lucide-react";
import { DayMarkCell } from "./DayMarks";
import { daysTotal, markFor, mealsMark, workoutMark, type MarkDomain } from "./marks";
import "./day-marks.css";

function dayWords(day: WeekDay, today: string): string {
  const workout = workoutMark(day, today);
  const name = day.workoutLabel && day.workoutLabel !== "Rest" ? `${day.workoutLabel}, ` : "";
  return `${formatCivilDate(day.date)}. ${name}${workout.label}. Meals: ${mealsMark(day, today).label}.`;
}

/**
 * A client's week on a card: one column a day, workouts over meals. With
 * `onSelect` each day is a button and the chosen one stands out; without it the
 * board is only read (D-WEB-18).
 */
export function WeekBoard({
  days,
  today,
  label,
  corner,
  selected,
  onSelect,
}: {
  days: readonly WeekDay[];
  today: string;
  label: string;
  corner?: ReactNode;
  selected?: string;
  onSelect?: (date: string) => void;
}) {
  const total = (domain: MarkDomain) => {
    const { done, of } = daysTotal(domain, days, today);
    if (of === 0) {
      return days.every((day) => markFor(domain, day, today).kind === "none")
        ? "None planned"
        : "Nothing due yet";
    }
    return `${done} of ${of} ${domain === "workouts" ? "completed" : "eaten"}`;
  };
  return (
    <div className="dm-board" role="group" aria-label={label}>
      <div className="dm-board-names">
        <div className="dm-board-corner">{corner}</div>
        <div className="dm-board-name is-workouts">
          <Dumbbell size={16} strokeWidth={1.9} aria-hidden />
          <span>
            <b>Workouts</b>
            <span>{total("workouts")}</span>
          </span>
        </div>
        <div className="dm-board-name is-meals">
          <Utensils size={16} strokeWidth={1.9} aria-hidden />
          <span>
            <b>Meals</b>
            <span>{total("meals")}</span>
          </span>
        </div>
      </div>
      <div className="dm-board-days">
        {days.map((day) => {
          const [weekday, date] = formatCivilDate(day.date).split(" ");
          const isToday = day.date === today;
          const body = (
            <>
              <span className={`dm-day${isToday ? " is-today" : ""}`} aria-hidden>
                <span>{isToday ? "Today" : weekday}</span>
                <b>{date}</b>
              </span>
              <span aria-hidden>
                <DayMarkCell mark={workoutMark(day, today)} today={isToday} />
              </span>
              <span aria-hidden>
                <DayMarkCell mark={mealsMark(day, today)} today={isToday} />
              </span>
            </>
          );
          return onSelect ? (
            <button
              key={day.date}
              type="button"
              className={`dm-board-day${day.date === selected ? " is-on" : ""}`}
              aria-pressed={day.date === selected}
              aria-label={dayWords(day, today)}
              onClick={() => onSelect(day.date)}
            >
              {body}
            </button>
          ) : (
            <div key={day.date} className="dm-board-day" role="img" aria-label={dayWords(day, today)}>
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Same shape while the week loads. */
export function WeekBoardSkeleton() {
  return (
    <div className="dm-board" data-loading aria-hidden>
      <div className="dm-board-names">
        <div className="dm-board-corner" />
        <div className="dm-board-name" />
        <div className="dm-board-name" />
      </div>
      <div className="dm-board-days">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="dm-board-day">
            <span className="dm-day" />
            <span className="dm-cell is-skel" />
            <span className="dm-cell is-skel" />
          </div>
        ))}
      </div>
    </div>
  );
}
