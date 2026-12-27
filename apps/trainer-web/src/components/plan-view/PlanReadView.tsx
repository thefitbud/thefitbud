import { useEffect, useId, useState, type ReactNode } from "react";
import type { MealPrescription, PlanContent, WorkoutDay } from "@fitbud/contracts";
import { formatNumber } from "@fitbud/core";
import { formatMealTime } from "../builder/formatters";
import { LibraryThumb } from "../ui/LibraryThumb";
import { Seg } from "../ui";
import { PlanBoard, type BoardColumn } from "./PlanBoard";
import { WeekStrip, type StripItem } from "./WeekStrip";
import {
  WEEK_ORDER,
  count,
  daySets,
  exerciseLine,
  exerciseTargets,
  exerciseWhere,
  foodAmount,
  foodKcal,
  foodTotals,
  kcalText,
  mealsOn,
  sameMealsEveryDay,
  unplacedMeals,
  unplacedWorkouts,
  weekdayLong,
  weekdayShort,
  weekdaysText,
  workoutsOn,
} from "./planView";
import "./plan-view.css";

/** The strip card for work the plan holds but has not put on a weekday. */
export const UNPLACED = "unplaced";

/** One session, every set visible. No inputs: this is for reading. */
export function WorkoutDayCard({
  day,
  title,
  action,
}: {
  day: WorkoutDay;
  title?: string;
  action?: ReactNode;
}) {
  const rows = [...day.exercises]
    .sort((a, b) => a.order - b.order)
    .map((exercise) => ({ exercise, targets: exerciseTargets(exercise) }));
  // A column nobody filled in only adds dashes.
  const showLoad = rows.some(({ targets }) => targets.load != null);
  const showRest = rows.some(({ targets }) => targets.rest != null);
  return (
    <section className="pv-card" aria-label={day.name}>
      <header className="pv-card-h">
        <div>
          <h3>{day.name}</h3>
          <p>
            {[title, count(day.exercises.length, "exercise"), count(daySets(day), "set")]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {day.required === false ? <span className="pv-tag">Optional</span> : null}
        {action}
      </header>
      {day.instructions?.trim() ? <p className="pv-cue">{day.instructions.trim()}</p> : null}
      {day.exercises.length > 0 ? (
        <div className="pv-table-wrap">
          <table className="pv-table">
            <thead>
              <tr>
                <th scope="col">Exercise</th>
                <th scope="col">Sets</th>
                <th scope="col">Reps</th>
                {showLoad ? <th scope="col">Load</th> : null}
                {showRest ? <th scope="col">Rest</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ exercise, targets }) => {
                  const where = exerciseWhere(exercise);
                  return (
                    <tr key={exercise.id}>
                      <th scope="row">
                        <span className="pv-ex">
                          <LibraryThumb
                            name={exercise.name}
                            libraryItemId={exercise.sourceExerciseLibraryItemId}
                          />
                          <span>
                            <b>{exercise.name}</b>
                            {where ? <span>{where}</span> : null}
                            {exercise.instructions?.trim() ? (
                              <span className="pv-ex-cue">{exercise.instructions.trim()}</span>
                            ) : null}
                          </span>
                        </span>
                      </th>
                      <td data-label="Sets">{targets.sets}</td>
                      <td data-label="Reps">{targets.reps ?? "–"}</td>
                      {showLoad ? <td data-label="Load">{targets.load ?? "–"}</td> : null}
                      {showRest ? <td data-label="Rest">{targets.rest ?? "–"}</td> : null}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="pv-none">No exercises in this session yet.</p>
      )}
    </section>
  );
}

/** One meal and its foods. `days` says when it applies if that is not obvious. */
export function MealCard({ meal, days }: { meal: MealPrescription; days?: string }) {
  const totals = foodTotals(meal.items);
  return (
    <section className="pv-card" aria-label={meal.name}>
      <header className="pv-card-h">
        <div>
          <h3>{meal.name}</h3>
          <p>{[formatMealTime(meal.localTime), days].filter(Boolean).join(" · ")}</p>
        </div>
        {meal.items.length > 0 ? <b className="pv-kcal">{kcalText(meal.items)}</b> : null}
      </header>
      {meal.instructions?.trim() ? <p className="pv-cue">{meal.instructions.trim()}</p> : null}
      {meal.items.length > 0 ? (
        <>
          <ul className="pv-foods">
            {meal.items.map((item, i) => (
              <li key={`${item.name}-${i}`}>
                <span>
                  <b>{item.name}</b>
                  <span>{foodAmount(item)}</span>
                </span>
                <span>{foodKcal(item) ?? "Not known"}</span>
              </li>
            ))}
          </ul>
          <p className="pv-macros">
            {[
              ["Protein", totals.proteinG],
              ["Carbs", totals.carbsG],
              ["Fat", totals.fatG],
            ].map(([name, grams]) => (
              <span key={name}>
                {name} <b>{formatNumber(Number(grams))} g</b>
              </span>
            ))}
          </p>
        </>
      ) : (
        <p className="pv-none">No foods in this meal yet.</p>
      )}
    </section>
  );
}

/** The week as strip cards, plus one for workouts with no weekday. */
export function trainingStrip(content: PlanContent): StripItem[] {
  const items = WEEK_ORDER.map((weekday): StripItem => {
    const days = workoutsOn(content, weekday);
    if (days.length === 0) {
      return { id: String(weekday), title: weekdayShort(weekday), name: "Rest" };
    }
    return {
      id: String(weekday),
      title: weekdayShort(weekday),
      name: days.map((day) => day.name).join(" + "),
      meta: count(
        days.reduce((sum, day) => sum + daySets(day), 0),
        "set",
      ),
      bars: days.reduce((sum, day) => sum + day.exercises.length, 0),
    };
  });
  const loose = unplacedWorkouts(content);
  if (loose.length > 0) {
    items.push({
      id: UNPLACED,
      title: "No day yet",
      name: count(loose.length, "workout"),
      bars: loose.length,
    });
  }
  return items;
}

function nutritionStrip(content: PlanContent): StripItem[] {
  const items = WEEK_ORDER.map((weekday): StripItem => {
    const meals = mealsOn(content, weekday);
    return {
      id: String(weekday),
      title: weekdayShort(weekday),
      name: meals.length > 0 ? count(meals.length, "meal") : "No meals",
      meta: kcalText(meals.flatMap((meal) => meal.items)) || undefined,
      bars: meals.length,
    };
  });
  const loose = unplacedMeals(content);
  if (loose.length > 0) {
    items.push({
      id: UNPLACED,
      title: "No day yet",
      name: count(loose.length, "meal"),
      bars: loose.length,
    });
  }
  return items;
}

export function trainingBoard(content: PlanContent): BoardColumn[] {
  return WEEK_ORDER.map((weekday) => {
    const days = workoutsOn(content, weekday);
    const sets = days.reduce((sum, day) => sum + daySets(day), 0);
    return {
      id: String(weekday),
      title: weekdayShort(weekday),
      name: days.length > 0 ? days.map((day) => day.name).join(" + ") : "Rest",
      meta: days.length > 0 ? count(sets, "set") : undefined,
      empty: "Rest day",
      items: days.flatMap((day) =>
        [...day.exercises]
          .sort((a, b) => a.order - b.order)
          .map((exercise) => ({
            id: exercise.id,
            title: exercise.name,
            meta: exerciseLine(exercise),
          })),
      ),
    };
  });
}

export function mealBoard(meals: readonly MealPrescription[]): BoardColumn[] {
  return meals.map((meal) => ({
    id: meal.id,
    title: meal.name,
    name: formatMealTime(meal.localTime) || "Any time",
    meta: kcalText(meal.items) || undefined,
    empty: "No foods yet",
    items: meal.items.map((item, i) => ({
      id: `${meal.id}-${i}`,
      title: item.name,
      meta: [foodAmount(item), foodKcal(item)].filter(Boolean).join(" · "),
    })),
  }));
}

export type PlanHalf = "training" | "nutrition";

/** What is on screen. No weekday for meals that are the same every day, or work not on a day yet. */
export type PlanShown = { half: PlanHalf; weekday?: number };

/**
 * A plan to read: the week, then the selected day in full, or the whole week at
 * once. The template view, the client's Plan page and older versions all use it
 * (D-WEB-23).
 */
export function PlanReadView({
  content,
  initialHalf,
  initialWeekday,
  sessionAction,
  onShow,
}: {
  content: PlanContent;
  initialHalf?: PlanHalf;
  /** Open on this day (today, for a client's running plan). */
  initialWeekday?: number;
  /** What the trainer can do with one session, at the right of its title. */
  sessionAction?: (day: WorkoutDay) => ReactNode;
  /** Hears the half and day on screen, so a phone beside the plan can follow. Pass a stable function. */
  onShow?: (shown: PlanShown) => void;
}) {
  const panelId = useId();
  const hasTraining = content.workoutDays.length > 0;
  const hasMeals = content.mealPrescriptions.length > 0;
  const [half, setHalf] = useState<PlanHalf>(
    initialHalf === "nutrition" && hasMeals ? "nutrition" : hasTraining ? "training" : "nutrition",
  );
  const [view, setView] = useState<"day" | "all">("day");
  const everyDay = half === "nutrition" && sameMealsEveryDay(content);
  const strip = half === "training" ? trainingStrip(content) : nutritionStrip(content);
  const preferred =
    strip.find((item) => item.id === String(initialWeekday) && (item.bars || item.meta)) ??
    strip.find((item) => item.bars) ??
    strip[0]!;
  const [picked, setPicked] = useState<string | null>(null);
  const day = strip.some((item) => item.id === picked) ? picked! : preferred.id;

  const weekday = day === UNPLACED ? null : Number(day);
  const shownDay = everyDay ? undefined : (weekday ?? undefined);
  useEffect(() => onShow?.({ half, weekday: shownDay }), [half, shownDay, onShow]);

  const sessions =
    weekday === null ? unplacedWorkouts(content) : workoutsOn(content, weekday);
  const meals = weekday === null ? unplacedMeals(content) : mealsOn(content, weekday);
  const dayName = weekday === null ? "Not on a day yet" : weekdayLong(weekday);
  const showStrip = !everyDay && !(half === "training" && view === "all");
  const heading =
    half === "training" ? "Weekly schedule" : everyDay ? "Every day" : "Meals by day";

  return (
    <div className="pv">
      <div className="pv-bar">
        {hasTraining && hasMeals ? (
          <>
            <h2 className="sr-only">{heading}</h2>
            <Seg
              aria-label="Part of the plan"
              value={half}
              onChange={setHalf}
              options={[
                { value: "training", label: "Training" },
                { value: "nutrition", label: "Nutrition" },
              ]}
            />
          </>
        ) : (
          <h2 className="pv-bar-t">{heading}</h2>
        )}
        <Seg
          aria-label="How much to show"
          value={view}
          onChange={setView}
          options={
            half === "training"
              ? [
                  { value: "day", label: "One day" },
                  { value: "all", label: "Full week" },
                ]
              : [
                  { value: "day", label: "Details" },
                  { value: "all", label: "Side by side" },
                ]
          }
        />
      </div>

      {showStrip ? (
        <WeekStrip
          items={strip}
          value={day}
          onChange={setPicked}
          label="Day of the week"
          tone={half === "training" ? "workout" : "meal"}
          controls={panelId}
        />
      ) : null}

      <div id={panelId} role={showStrip ? "tabpanel" : undefined} aria-label={showStrip ? dayName : undefined}>
        {half === "training" ? (
          view === "all" ? (
            <PlanBoard columns={trainingBoard(content)} label="Full week" />
          ) : sessions.length > 0 ? (
            <div className="pv-stack">
              {sessions.map((session) => (
                <WorkoutDayCard
                  key={session.id}
                  day={session}
                  title={dayName}
                  action={sessionAction?.(session)}
                />
              ))}
            </div>
          ) : (
            <p className="pv-rest">{dayName} is a rest day.</p>
          )
        ) : meals.length === 0 ? (
          <p className="pv-rest">No meals planned on {dayName}.</p>
        ) : view === "all" ? (
          <PlanBoard columns={mealBoard(meals)} label={`Meals, ${dayName}`} tone="meal" />
        ) : (
          <div className="pv-meals">
            {meals.map((meal) => (
              <MealCard
                key={meal.id}
                meal={meal}
                days={everyDay ? undefined : weekdaysText(meal.applicableWeekdays)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

