import {
  NUTRIENT_SCALE,
  type ExerciseLibraryItem,
  type FoodLibraryItem,
  type MealFoodItem,
  type MealPrescription,
  type PlanContent,
  type PlanTemplateType,
  type WorkoutExercise,
  type WorkoutSetTarget,
} from "@fitbud/contracts";
import {
  LibraryPrescriptionError,
  foodSnapshotFromLibrary,
} from "./nutrition.js";

function copyFoodItem(item: MealFoodItem): MealFoodItem {
  if (item.snapshotKind === "calculated") {
    return {
      ...item,
      canonical: { ...item.canonical },
      serving: { ...item.serving },
      calculated: { ...item.calculated },
    };
  }
  return {
    ...item,
    serving: { ...item.serving },
    calculated: { ...item.calculated },
  };
}

/** Deep-copy plan JSON with fresh IDs so templates never alias live plan state. */
export function copyPlanContent(
  content: PlanContent,
  newId: () => string,
): PlanContent {
  return {
    workoutDays: content.workoutDays.map((day) => ({
      id: newId(),
      order: day.order,
      name: day.name,
      weekday: day.weekday ?? null,
      required: day.required ?? true,
      ...(day.instructions === undefined ? {} : { instructions: day.instructions }),
      exercises: day.exercises.map((exercise) => ({
        id: newId(),
        order: exercise.order,
        name: exercise.name,
        instructions: exercise.instructions,
        primaryMuscles: [...exercise.primaryMuscles],
        secondaryMuscles: [...exercise.secondaryMuscles],
        equipment: [...exercise.equipment],
        difficulty: exercise.difficulty,
        ...(exercise.sourceExerciseLibraryItemId
          ? { sourceExerciseLibraryItemId: exercise.sourceExerciseLibraryItemId }
          : {}),
        setTargets: exercise.setTargets.map((set) => ({
          id: newId(),
          order: set.order,
          reps: set.reps,
          loadLabel: set.loadLabel,
          rpe: set.rpe,
          ...(set.restSeconds === undefined ? {} : { restSeconds: set.restSeconds }),
          ...(set.notes === undefined ? {} : { notes: set.notes }),
        })),
      })),
    })),
    mealPrescriptions: content.mealPrescriptions.map((meal) => ({
      id: newId(),
      order: meal.order,
      name: meal.name,
      mealType: meal.mealType ?? null,
      applicableWeekdays: [...(meal.applicableWeekdays ?? [])],
      localTime: meal.localTime ?? null,
      scheduleHint: meal.scheduleHint,
      instructions: meal.instructions,
      photoRequired: meal.photoRequired,
      required: meal.required ?? true,
      items: meal.items.map((item) => copyFoodItem(item)),
    })),
  };
}

export type PlanHalves = { workouts: boolean; meals: boolean };

/**
 * D-WEB-9: which half of a client's plan a template replaces. A workout template
 * covers workouts only, a nutrition template meals only. A full plan covers the
 * halves it actually has, so an empty half never deletes anything.
 */
export function templateCoverage(
  templateType: PlanTemplateType,
  counts: { workoutDays: number; meals: number },
): PlanHalves {
  return {
    workouts: templateType !== "nutrition" && counts.workoutDays > 0,
    meals: templateType !== "workout" && counts.meals > 0,
  };
}

/**
 * D-WEB-9: the draft that using a template produces. The covered half is a fresh
 * copy of the template; the other half is the client's current content, untouched
 * (same ids, references and per-day settings). `current` is null with no plan.
 */
export function applyTemplateToPlan(
  current: PlanContent | null,
  template: PlanContent,
  templateType: PlanTemplateType,
  newId: () => string,
): PlanContent {
  const covers = templateCoverage(templateType, {
    workoutDays: template.workoutDays.length,
    meals: template.mealPrescriptions.length,
  });
  const copy = copyPlanContent(
    {
      workoutDays: covers.workouts ? template.workoutDays : [],
      mealPrescriptions: covers.meals ? template.mealPrescriptions : [],
    },
    newId,
  );
  return {
    workoutDays: covers.workouts ? copy.workoutDays : (current?.workoutDays ?? []),
    mealPrescriptions: covers.meals
      ? copy.mealPrescriptions
      : (current?.mealPrescriptions ?? []),
  };
}

/**
 * D-WEB-10: the half of a plan that would reach the client as nothing at all.
 * Workouts need at least one weekday, meals at least one day.
 */
export function planScheduleGaps(content: PlanContent): PlanHalves {
  return {
    workouts:
      content.workoutDays.length > 0 &&
      content.workoutDays.every((day) => day.weekday == null),
    meals:
      content.mealPrescriptions.length > 0 &&
      content.mealPrescriptions.every(
        (meal) => (meal.applicableWeekdays?.length ?? 0) === 0,
      ),
  };
}

/** @deprecated Prefer copyPlanContent — same behavior. */
export const copyPlanContentWithNewIds = copyPlanContent;

export function inferPlanTemplateType(content: PlanContent): PlanTemplateType {
  const hasWorkout = content.workoutDays.length > 0;
  const hasNutrition = content.mealPrescriptions.length > 0;
  if (hasWorkout && hasNutrition) return "combined";
  if (hasNutrition) return "nutrition";
  return "workout";
}

export const inferTemplateType = inferPlanTemplateType;

export function planContentMatchesTemplateType(
  content: PlanContent,
  templateType: PlanTemplateType,
): boolean {
  const hasWorkout = content.workoutDays.length > 0;
  const hasNutrition = content.mealPrescriptions.length > 0;
  switch (templateType) {
    case "workout":
      return hasWorkout && !hasNutrition;
    case "nutrition":
      return hasNutrition && !hasWorkout;
    case "combined":
      return hasWorkout && hasNutrition;
    default:
      return false;
  }
}

type PrescriptionSet = Pick<WorkoutSetTarget, "order" | "reps" | "loadLabel" | "rpe">;

/**
 * Copy exercise identity into a draft. Set targets come from the template.
 * The library does not supply reps or load.
 */
export function exercisePrescriptionFromLibrary(
  item: Pick<
    ExerciseLibraryItem,
    | "id"
    | "name"
    | "instructions"
    | "primaryMuscles"
    | "secondaryMuscles"
    | "equipment"
    | "difficulty"
    | "status"
  >,
  order: number,
  newId: () => string,
  setTargets: readonly PrescriptionSet[] = [],
): WorkoutExercise {
  if (item.status === "archived") {
    throw new LibraryPrescriptionError(
      "LIBRARY_ITEM_ARCHIVED",
      "Archived exercises cannot be added to new content.",
    );
  }
  return {
    id: newId(),
    order,
    name: item.name,
    instructions: item.instructions,
    primaryMuscles: [...item.primaryMuscles],
    secondaryMuscles: [...item.secondaryMuscles],
    equipment: [...item.equipment],
    difficulty: item.difficulty,
    sourceExerciseLibraryItemId: item.id,
    setTargets: setTargets.map((set, index) => ({
      id: newId(),
      order: set.order || index + 1,
      reps: set.reps,
      loadLabel: set.loadLabel,
      rpe: set.rpe,
    })),
  };
}

/** Copy one food serving and quantity into a draft meal. Nutrients are calculated. */
export function mealPrescriptionFromLibrary(
  item: FoodLibraryItem,
  order: number,
  newId: () => string,
  servingId: string,
  quantityScaled: number = NUTRIENT_SCALE,
): MealPrescription {
  const snapshot = foodSnapshotFromLibrary(item, servingId, quantityScaled);
  const instructions = [snapshot.serving.label, item.notes]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" · ");
  return {
    id: newId(),
    order,
    name: item.name,
    mealType: null,
    applicableWeekdays: [],
    localTime: null,
    scheduleHint: null,
    instructions: instructions.length > 0 ? instructions : null,
    photoRequired: false,
    required: true,
    items: [snapshot],
  };
}
