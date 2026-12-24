import type { PlanContent, PlanTemplateListItem, PlanTemplateType } from "@fitbud/contracts";
import { templateCoverage, type PlanHalves } from "@fitbud/core";

type TemplateStructureSummary = NonNullable<PlanTemplateListItem["structureSummary"]>;

function workoutCount(content: PlanContent | null): number {
  return content?.workoutDays.length ?? 0;
}

/** "4 a day", "3–5 a day", or "4 meals" when none is on a day yet. */
function mealsPhrase(content: PlanContent): { short: string; long: string } {
  const meals = content.mealPrescriptions;
  const perDay = [0, 1, 2, 3, 4, 5, 6]
    .map(
      (weekday) =>
        meals.filter((meal) => (meal.applicableWeekdays ?? []).includes(weekday)).length,
    )
    .filter((count) => count > 0);
  if (perDay.length === 0) {
    const text = `${meals.length} ${meals.length === 1 ? "meal" : "meals"}`;
    return { short: text, long: text };
  }
  const min = Math.min(...perDay);
  const max = Math.max(...perDay);
  const count = min === max ? `${max}` : `${min}–${max}`;
  return {
    short: `${count} a day`,
    long: `${count} ${max === 1 ? "meal" : "meals"} a day`,
  };
}

function sentence(parts: string[]): string {
  const text = parts.join(" and ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * What changes in a client's plan, in plain words with real counts (D-WEB-9).
 * `changes` says which halves are swapped; `incoming` which halves the new
 * content has. Returns "" when there is nothing to say.
 */
export function replacementText(
  current: PlanContent | null,
  changes: PlanHalves,
  incoming: PlanHalves,
): string {
  const workouts = workoutCount(current);
  const meals = current?.mealPrescriptions.length ? mealsPhrase(current) : null;
  const replaces: string[] = [];
  const removes: string[] = [];
  const adds: string[] = [];
  const kept: string[] = [];
  const workoutText = `${workouts} ${workouts === 1 ? "workout" : "workouts"}`;

  if (changes.workouts) {
    if (workouts && incoming.workouts) replaces.push(workoutText);
    else if (workouts) removes.push(workoutText);
    else if (incoming.workouts) adds.push("workouts");
  } else if (workouts) {
    kept.push(`Workouts stay as they are (${workouts}).`);
  }
  if (changes.meals) {
    if (meals && incoming.meals) replaces.push(meals.long);
    else if (meals) removes.push(meals.long);
    else if (incoming.meals) adds.push("meals");
  } else if (meals) {
    kept.push(`Meals stay as they are (${meals.short}).`);
  }

  const clauses = [
    replaces.length ? `replaces ${replaces.join(" and ")}` : null,
    removes.length ? `removes ${removes.join(" and ")}` : null,
    adds.length ? `adds ${adds.join(" and ")}` : null,
  ].filter((clause): clause is string => clause != null);
  return [clauses.length ? sentence(clauses) : null, ...kept].filter(Boolean).join(" ");
}

export type TemplateShape = {
  templateType: PlanTemplateType;
  /** Absent on an older API; then the type alone says what is covered. */
  structureSummary?: TemplateStructureSummary;
};

/** The sentence for using `template` on a client whose plan holds `current`. */
export function templateReplacementText(
  current: PlanContent | null,
  template: TemplateShape,
): string {
  const covers = templateCoverage(
    template.templateType,
    template.structureSummary ?? { workoutDays: 1, meals: 1 },
  );
  return replacementText(current, covers, covers);
}

/** A template with no exercises and no meals gives the client nothing. */
export function isEmptyTemplate(summary: TemplateStructureSummary | undefined): boolean {
  return Boolean(summary) && summary!.exercises === 0 && summary!.meals === 0;
}
