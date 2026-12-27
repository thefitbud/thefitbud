import { useState, type CSSProperties } from "react";
import type { MealPrescription } from "@fitbud/contracts";
import { addDaysToLocalDate, formatHhMmTime, formatNumber } from "@fitbud/core";
import { mealsOn } from "../plan-view/planView";
import {
  AppButton,
  Base,
  CoachNote,
  cx,
  DateStrip,
  Glyph,
  IconButton,
  IconTile,
  ListRow,
  Mast,
  PhotoSheet,
  Screen,
  SectionTitle,
  Sheet,
  StatRow,
  TabBar,
  Tap,
} from "./appKit";
import type { PlanPhoneProps } from "./ClientWorkoutPhone";
import {
  cleanName,
  dayNutrition,
  itemKcal,
  kcal,
  mealHeading,
  mealKcal,
  mealSummary,
  mealTotals,
  portionText,
  type DayNutrition,
} from "./mealRules";
import { longDate, weekdayOf, weekOf } from "./weekDates";

/** The client's Diet tab: tap "Eaten as planned" and the day's totals fill. Nothing leaves the page. */
export function ClientMealsPhone({
  content,
  coachFirst,
  planName,
  date,
  onDate,
  onTab,
}: PlanPhoneProps & { planName?: string }) {
  const [eaten, setEaten] = useState<Record<string, string[]>>({});
  const [photos, setPhotos] = useState<string[]>([]);
  const [view, setView] = useState<"today" | "plan">("today");
  // Null leaves it to the app's rule: the first meal still to log is open.
  const [openId, setOpenId] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [insteadId, setInsteadId] = useState<string | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState(date);
  if (openDate !== date) {
    setOpenDate(date);
    setOpenId(null);
    setClosed(false);
    setSheetId(null);
    setInsteadId(null);
    setPhotoId(null);
  }

  const week = weekOf(date);
  const meals = mealsOn(content, weekdayOf(date));
  const eatenIds = new Set(eaten[date]);
  const nutrition = dayNutrition(meals, eatenIds);
  const focusId = meals.find((meal) => !eatenIds.has(meal.id))?.id ?? null;
  const shownId = openId ?? (closed ? null : focusId);
  const mealFor = (id: string | null) => meals.find((meal) => meal.id === id) ?? null;
  const sheetMeal = mealFor(sheetId);
  const instead = mealFor(insteadId);
  const photoKey = (id: string) => `${date} ${id}`;

  function eat(id: string) {
    setEaten((current) => ({ ...current, [date]: [...(current[date] ?? []), id] }));
    setSheetId(null);
    setOpenId(null);
    setClosed(false);
  }

  function toggle(id: string) {
    setOpenId(shownId === id ? null : id);
    setClosed(shownId === id);
  }

  const logged = (localDate: string) => {
    const planned = mealsOn(content, weekdayOf(localDate)).length;
    const count = eaten[localDate]?.length ?? 0;
    return count === 0 ? "" : count >= planned ? "Logged" : "Partly logged";
  };

  return (
    <Base covered={false}>
      <Screen
        mast={
          <Mast
            title="Diet"
            subtitle={`${longDate(date)} · ${coachFirst}’s plan`}
            right={
              <>
                <IconButton icon="book" label="Food library" />
                <IconButton icon="bell" label="Notifications" />
              </>
            }
          >
            <DateStrip
              week={week}
              selected={date}
              onSelect={onDate}
              onWeek={(step) => onDate(addDaysToLocalDate(date, 7 * step))}
              mark={(localDate) => {
                const state = logged(localDate);
                return state ? <span className={cx("phn-dot", state !== "Logged" && "is-part")} /> : null;
              }}
              describe={logged}
            />
          </Mast>
        }
        tabs={<TabBar active="diet" onPick={onTab} />}
      >
        {meals.length > 0 ? (
          <>
            <NutritionPanel nutrition={nutrition} />
            <div className="phn-seg" role="group" aria-label="Meals shown">
              {([["today", "Today"], ["plan", "Assigned plan"]] as const).map(([id, label]) => (
                <Tap
                  key={id}
                  aria-pressed={view === id}
                  className={cx(view === id && "is-on")}
                  onClick={() => setView(id)}
                >
                  {label}
                </Tap>
              ))}
            </div>
          </>
        ) : null}
        {meals.length === 0 ? (
          <div className="phn-card phn-empty">
            <IconTile icon="meal" />
            <p className="phn-h3">No meals planned today</p>
            <p>{coachFirst} hasn’t set meals for today.</p>
            <AppButton label={`Ask ${coachFirst} on WhatsApp`} variant="tint" />
          </div>
        ) : view === "plan" ? (
          <AssignedPlan meals={meals} planName={planName ?? "Your meal plan"} coachFirst={coachFirst} />
        ) : (
          <div>
            <SectionTitle
              title="Today’s meals"
              right={
                <span className="phn-tag" role="status">
                  {eatenIds.size} of {meals.length} logged
                </span>
              }
            />
            <div className="phn-card phn-list">
              {meals.map((meal) => {
                const done = eatenIds.has(meal.id);
                const focus = meal.id === focusId;
                const open = meal.id === shownId;
                const name = cleanName(meal.name);
                const kcalLine = mealKcal(meal);
                return (
                  <div key={meal.id} className="phn-meal">
                    <Tap
                      className="phn-meal-h"
                      aria-label={`${name}, ${done ? "logged" : "planned"}`}
                      aria-expanded={done || focus ? open : undefined}
                      onClick={() => (done || focus ? toggle(meal.id) : setSheetId(meal.id))}
                    >
                      <span className="phn-row-t">
                        <span className="phn-strong">{mealHeading(meal)}</span>
                        <span className="phn-cap phn-2lines">
                          {[kcalLine, mealSummary(meal)].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {done ? (
                        <span className="phn-state is-done">✓ Logged</span>
                      ) : focus ? (
                        <span className="phn-state">Due now</span>
                      ) : null}
                      <span className={cx("phn-turn", open && "is-open")}>
                        <Glyph name={done || focus ? "down" : "next"} size={18} />
                      </span>
                    </Tap>
                    {open && !done ? (
                      <div className="phn-meal-b">
                        <AppButton label="Eaten as planned" onPress={() => eat(meal.id)} />
                        <AppButton label="Something different" variant="tint" onPress={() => setInsteadId(meal.id)} />
                      </div>
                    ) : null}
                    {open && done ? (
                      <div className="phn-meal-b">
                        {photos.includes(photoKey(meal.id)) ? (
                          <div className="phn-photoadded">
                            <Glyph name="check" size={20} />
                            <span className="phn-cap">Photo added for {coachFirst}</span>
                          </div>
                        ) : null}
                        <div className="phn-pair">
                          {photos.includes(photoKey(meal.id)) ? null : (
                            <AppButton
                              label="Add photo"
                              variant="tint"
                              icon="camera"
                              onPress={() => setPhotoId(meal.id)}
                            />
                          )}
                          <AppButton label="Edit" variant="tint" icon="edit" />
                        </div>
                        <Tap className="phn-link is-centred" onClick={() => setSheetId(meal.id)}>
                          See what you logged
                          <Glyph name="arrow" size={16} />
                        </Tap>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <p className="phn-cap phn-hint">Tap a meal to see it, change it or add a photo.</p>
          </div>
        )}
      </Screen>

      <Sheet
        open={sheetMeal != null}
        title={sheetMeal ? cleanName(sheetMeal.name) : ""}
        subtitle={
          sheetMeal
            ? [
                sheetMeal.localTime ? `Planned for ${formatHhMmTime(sheetMeal.localTime)}` : "Planned",
                mealKcal(sheetMeal),
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        onClose={() => setSheetId(null)}
      >
        {sheetMeal ? (
          <MealFacts
            meal={sheetMeal}
            coachFirst={coachFirst}
            onEaten={eatenIds.has(sheetMeal.id) ? undefined : () => eat(sheetMeal.id)}
            onDifferent={() => {
              setSheetId(null);
              setInsteadId(sheetMeal.id);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={instead != null}
        title="What did you have instead?"
        stacked
        subtitle={
          instead
            ? [
                cleanName(instead.name),
                mealKcal(instead) && `plan ${mealKcal(instead)}`,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        onClose={() => setInsteadId(null)}
      >
        <div className="phn-options">
          <ListRow icon="sliders" title="Changed the portion" subtitle="Same foods, more or less of each" />
          <ListRow icon="search" title="Log it myself" subtitle="Search foods and set amounts" />
          <ListRow icon="store" title="Ate out" subtitle="Enter the kcal from the menu or label" />
        </div>
        <p className="phn-link is-centred">Ask {coachFirst} about this meal</p>
      </Sheet>

      <PhotoSheet
        open={photoId != null}
        title="Add a photo"
        subtitle={photoId ? cleanName(mealFor(photoId)?.name ?? "") : undefined}
        added={false}
        onAdd={() => {
          setPhotos((current) => [...current, photoKey(photoId!)]);
          setPhotoId(null);
        }}
        onRemove={() => setPhotoId(null)}
        onClose={() => setPhotoId(null)}
      />
    </Base>
  );
}

const share = (eaten: number, goal: number) => (goal > 0 ? Math.min(1, eaten / goal) : 0);

function NutritionPanel({ nutrition }: { nutrition: DayNutrition }) {
  const { eaten, goal } = nutrition.kcal;
  const prefix = nutrition.atLeast ? "≥ " : "";
  const value = `${prefix}${formatNumber(eaten)}`;
  return (
    <div className="phn-card phn-nutrition">
      <p className="phn-h3">Nutrition</p>
      <div>
        <div className="phn-ring" role="img" aria-label={`${value}${goal > 0 ? ` of ${formatNumber(goal)}` : ""} kcal eaten`}>
          <svg viewBox="0 0 112 112" aria-hidden="true">
            <circle cx="56" cy="56" r="51.75" />
            <circle
              className={cx("is-fill", eaten > 0 && "is-on")}
              cx="56"
              cy="56"
              r="51.75"
              pathLength={1}
              style={{ "--share": share(eaten, goal) } as CSSProperties}
            />
          </svg>
          <span>
            <b className={cx(value.length > 5 ? "is-sm" : value.length > 3 && "is-md")}>{value}</b>
            <span className="phn-cap">kcal eaten</span>
          </span>
        </div>
        <div className="phn-macros">
          {(["protein", "carbs", "fat"] as const).map((key) => (
            <div key={key}>
              <span>
                <b>{key[0]!.toUpperCase() + key.slice(1)}</b>
                <span>
                  {prefix}
                  {formatNumber(nutrition[key].eaten)}
                  {nutrition[key].goal > 0 ? ` / ${formatNumber(nutrition[key].goal)}` : ""} g
                </span>
              </span>
              <i className={`is-${key}`}>
                <i style={{ width: `${share(nutrition[key].eaten, nutrition[key].goal) * 100}%` }} />
              </i>
            </div>
          ))}
        </div>
      </div>
      {goal > 0 && !nutrition.atLeast ? (
        <p className="phn-cap">
          {kcal(Math.abs(goal - eaten))} {eaten > goal ? "over" : "left"} · Goal {kcal(goal)}
        </p>
      ) : null}
    </div>
  );
}

function MealFacts({
  meal,
  coachFirst,
  onEaten,
  onDifferent,
}: {
  meal: MealPrescription;
  coachFirst: string;
  onEaten?: () => void;
  onDifferent: () => void;
}) {
  const totals = mealTotals(meal);
  const note = meal.instructions?.trim();
  return (
    <>
      {meal.items.length > 0 ? (
        <div className="phn-facts">
          {meal.items.map((item, index) => {
            const value = itemKcal(item);
            return (
              <div key={index}>
                <span className="phn-row-t">
                  <span className="phn-strong">{cleanName(item.name)}</span>
                  <span className="phn-cap">{portionText(item)}</span>
                </span>
                {value == null ? null : <b>{kcal(value)}</b>}
              </div>
            );
          })}
        </div>
      ) : null}
      {note ? <CoachNote coachFirst={coachFirst} note={note} /> : null}
      <p className="phn-cap">
        {meal.items.length > 0
          ? `P ${totals.proteinG} g · C ${totals.carbsG} g · F ${totals.fatG} g · from ${coachFirst}’s plan`
          : `From ${coachFirst}’s plan`}
      </p>
      {onEaten ? (
        <div className="phn-stackbtns">
          <AppButton label="Eaten as planned" onPress={onEaten} />
          <AppButton label="Something different" variant="tint" onPress={onDifferent} />
        </div>
      ) : null}
    </>
  );
}

function AssignedPlan({
  meals,
  planName,
  coachFirst,
}: {
  meals: MealPrescription[];
  planName: string;
  coachFirst: string;
}) {
  const day = dayNutrition(meals, new Set(meals.map((meal) => meal.id)));
  const prefix = day.atLeast ? "≥ " : "";
  return (
    <>
      <div className="phn-card">
        <p className="phn-h2">{planName}</p>
        <StatRow
          small
          items={[
            { label: "kcal a day", value: `${prefix}${formatNumber(day.kcal.goal)}` },
            { label: "protein", value: `${day.protein.goal} g` },
            { label: meals.length === 1 ? "meal" : "meals", value: String(meals.length) },
          ]}
        />
      </div>
      {meals.map((meal) => {
        const totals = mealTotals(meal);
        const note = meal.instructions?.trim();
        return (
          <div key={meal.id} className="phn-card phn-planmeal">
            <div>
              <span className="phn-row-t">
                <span className="phn-strong">{mealHeading(meal)}</span>
                <span className="phn-cap">
                  P {totals.proteinG} · C {totals.carbsG} · F {totals.fatG} g
                </span>
              </span>
              <b>{mealKcal(meal)}</b>
            </div>
            {meal.items.map((item, index) => {
              const value = itemKcal(item);
              return (
                <div key={index}>
                  <span>
                    <span>{cleanName(item.name)}</span>
                    <span className="phn-cap">{portionText(item)}</span>
                  </span>
                  {value == null ? null : <span className="phn-cap">{kcal(value)}</span>}
                </div>
              );
            })}
            {note ? (
              <p className="phn-from">
                <b>From {coachFirst}</b>
                {note}
              </p>
            ) : null}
          </div>
        );
      })}
      <p className="phn-daytotal phn-cap">
        Day total <b>{`${prefix}${kcal(day.kcal.goal)}`}</b>
      </p>
    </>
  );
}
