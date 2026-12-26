import { useState } from "react";
import type { PlanContent } from "@fitbud/contracts";
import { sortedByOrder } from "../plan-composition";
import {
  WEEK_ORDER,
  exerciseLine,
  foodAmount,
  mealMeta,
  mealsOn,
  weekdayLong,
  weekdayShort,
  workoutsOn,
} from "../plan-view/planView";
import { Chip, SidePanel } from "../ui";

/** One day of the plan as the client gets it: every set, cue, food and swap. */
export function PlanPreview({
  content,
  clientName,
  onClose,
}: {
  content: PlanContent;
  clientName?: string;
  onClose: () => void;
}) {
  const [weekday, setWeekday] = useState<number>(
    () =>
      WEEK_ORDER.find((value) => workoutsOn(content, value).length > 0) ??
      WEEK_ORDER.find((value) => mealsOn(content, value).length > 0) ??
      WEEK_ORDER[0],
  );
  const sessions = workoutsOn(content, weekday);
  const meals = mealsOn(content, weekday);
  return (
    <SidePanel open onClose={onClose} title={`Preview as ${clientName ?? "client"}`}>
      <div className="pb-preview">
        <div className="pb-preview-days" role="group" aria-label="Preview day">
          {WEEK_ORDER.map((value) => (
            <Chip key={value} selected={value === weekday} onClick={() => setWeekday(value)}>
              {weekdayShort(value)}
            </Chip>
          ))}
        </div>
        {content.workoutDays.length > 0 ? (
          <section aria-label="Workout">
            {sessions.length === 0 ? (
              <p className="pb-preview-none">{weekdayLong(weekday)} is a rest day.</p>
            ) : (
              sessions.map((session) => (
                <div key={session.id} className="pb-preview-part">
                  <h3>{session.name}</h3>
                  {session.instructions?.trim() ? <p>{session.instructions.trim()}</p> : null}
                  <ul>
                    {sortedByOrder(session.exercises).map((exercise) => (
                      <li key={exercise.id}>
                        <b>{exercise.name}</b>
                        <span>{exerciseLine(exercise)}</span>
                        {exercise.instructions?.trim() ? (
                          <span className="pb-cue">{exercise.instructions.trim()}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>
        ) : null}
        {content.mealPrescriptions.length > 0 ? (
          <section aria-label="Meals">
            {meals.length === 0 ? (
              <p className="pb-preview-none">No meals planned on {weekdayLong(weekday)}.</p>
            ) : (
              meals.map((meal) => (
                <div key={meal.id} className="pb-preview-part is-meal">
                  <h3>
                    {meal.name}
                    <span>{mealMeta(meal)}</span>
                  </h3>
                  <ul>
                    {meal.items.map((item, index) => (
                      <li key={`${item.name}-${index}`}>
                        <b>{item.name}</b>
                        <span>{foodAmount(item)}</span>
                      </li>
                    ))}
                    {meal.instructions?.trim() ? (
                      <li>
                        <b>Swaps allowed</b>
                        <span>{meal.instructions.trim()}</span>
                      </li>
                    ) : null}
                  </ul>
                </div>
              ))
            )}
          </section>
        ) : null}
      </div>
    </SidePanel>
  );
}
