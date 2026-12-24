import { View } from "react-native";
import type { PlanTemplateType } from "@fitbud/contracts";
import { ChoiceRow } from "../../components/ChoiceRow";
import { Field } from "../../components/Field";
import { FieldLabel } from "../plan/SheetParts";

export type NewPlan = { title: string; templateType: PlanTemplateType };

const KINDS: Array<{ id: PlanTemplateType; label: string; detail: string }> = [
  { id: "combined", label: "Training and nutrition", detail: "Workouts and meals in one plan" },
  { id: "workout", label: "Training", detail: "Workouts only" },
  { id: "nutrition", label: "Nutrition", detail: "Meals only" },
];

/** Name and kind of a plan that starts empty. */
export function NewPlanForm({
  value,
  onChange,
}: {
  value: NewPlan;
  onChange: (next: NewPlan) => void;
}) {
  return (
    <View>
      <Field
        label="Plan name"
        value={value.title}
        placeholder="Strength foundations"
        maxLength={160}
        onChangeText={(title) => onChange({ ...value, title })}
      />
      <FieldLabel>What’s in it</FieldLabel>
      <View accessibilityRole="radiogroup" accessibilityLabel="What’s in the plan">
        {KINDS.map((kind, index) => (
          <ChoiceRow
            key={kind.id}
            divider={index > 0}
            label={kind.label}
            detail={kind.detail}
            selected={value.templateType === kind.id}
            onPress={() => onChange({ ...value, templateType: kind.id })}
          />
        ))}
      </View>
    </View>
  );
}
