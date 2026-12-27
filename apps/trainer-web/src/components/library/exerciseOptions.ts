import { labelFor } from "@fitbud/core";

/** The muscles the library itself uses, top of the body to the feet. `more` is one press away. */
export const MUSCLE_GROUPS = [
  {
    label: "Upper body",
    common: ["chest", "shoulders", "upper_back", "lats", "traps"],
    more: ["front_delts", "side_delts", "rear_delts", "neck"],
  },
  { label: "Arms", common: ["biceps", "triceps", "forearms"], more: [] },
  { label: "Core", common: ["abs", "obliques", "lower_back"], more: [] },
  {
    label: "Legs",
    common: ["glutes", "quads", "hamstrings", "calves"],
    more: ["hip_flexors", "adductors", "abductors"],
  },
] as const satisfies ReadonlyArray<{
  label: string;
  common: readonly string[];
  more: readonly string[];
}>;

export const MUSCLES: readonly string[] = MUSCLE_GROUPS.flatMap((group) => [
  ...group.common,
  ...group.more,
]);

export const COMMON_EQUIPMENT: readonly string[] = [
  "bodyweight",
  "dumbbell",
  "barbell",
  "kettlebell",
  "resistance_band",
  "cable",
  "machine",
  "bench",
];

export const MORE_EQUIPMENT: readonly string[] = [
  "smith_machine",
  "ez_bar",
  "trap_bar",
  "medicine_ball",
  "pull_up_bar",
  "dip_station",
  "exercise_ball",
  "plyo_box",
  "jump_rope",
  "foam_roller",
  "treadmill",
  "stationary_bike",
  "rowing_machine",
  "other",
];

export const EQUIPMENT: readonly string[] = [...COMMON_EQUIPMENT, ...MORE_EQUIPMENT];

/** Muscles and equipment an exercise can carry (the API's own limit). */
export const MAX_CHOICES = 12;

export function muscleLabel(value: string): string {
  return labelFor("body_part", value);
}

export function equipmentLabel(value: string): string {
  return value === "ez_bar" ? "EZ bar" : labelFor("equipment", value);
}
