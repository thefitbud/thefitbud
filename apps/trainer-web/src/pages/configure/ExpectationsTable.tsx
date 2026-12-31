import type { CheckinCadence, MealPhotoRequirement } from "@fitbud/contracts";
import {
  checkinCadenceSchema,
  mealPhotoRequirementSchema,
} from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import type { ConfigureFormValues } from "./sectionStatus";
import {
  DEFAULT_STEPS_TARGET,
  stepsNumber,
  stepsTargetOptions,
  type StepsTargetState,
} from "./useStepsTarget";
import { InfoTip, SelectInput, TextInput } from "../../components/ui";

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Frame 149 (v3, targets only): Expectation · Target · Details. No "Raises a
 * flag when" column (that is 149-ref, not built; D-W8-3). Targets look and act
 * editable; windows stay editable inline in Details.
 */
export function ExpectationsTable({
  form,
  onChange,
  disabled,
  checkinFormName,
  firstName,
  steps,
  stepsBlockedReason,
}: {
  form: ConfigureFormValues;
  onChange: (patch: Partial<ConfigureFormValues>) => void;
  /** The version's own fields (locked on an active version). */
  disabled: boolean;
  checkinFormName: string;
  firstName: string;
  steps: StepsTargetState & { disabled: boolean };
  /** Why the steps target can't be set yet (no configuration saved), or null. */
  stepsBlockedReason: string | null;
}) {
  const stepsValue = steps.target ?? DEFAULT_STEPS_TARGET;
  return (
    <>
      <table className="cs-expectations">
        <thead>
          <tr>
            <th scope="col">Expectation</th>
            <th scope="col">Target</th>
            <th scope="col">
              Details
              <InfoTip label="About the time to log" more="set-up#expectations">
                How long the client has after the planned time. When it has passed and nothing is
                logged, it counts as missed and goes to Needs attention.
              </InfoTip>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Workouts</th>
            <td>
              <SelectInput
                name="sessionsPerWeek"
                aria-label="Sessions per week"
                disabled={disabled}
                value={String(form.sessionsPerWeek)}
                onChange={(value) => onChange({ sessionsPerWeek: Number(value) })}
                options={range(1, 7).map((n) => ({ value: String(n), label: `${n} a week` }))}
              />
            </td>
            <td className="cs-details">
              Log within{" "}
              <TextInput
                className="cs-inline-number"
                type="number"
                name="completionWindowHours"
                aria-label="Completion window (hours)"
                min={1}
                max={72}
                disabled={disabled}
                value={String(form.completionWindowHours)}
                onChange={(value) => onChange({ completionWindowHours: Number(value) })}
              />{" "}
              h of the planned time
            </td>
          </tr>
          <tr>
            <th scope="row">Meals logged</th>
            <td>
              <SelectInput
                name="mealsPerDay"
                aria-label="Meals per day"
                disabled={disabled}
                value={String(form.mealsPerDay)}
                onChange={(value) => onChange({ mealsPerDay: Number(value) })}
                options={range(1, 8).map((n) => ({ value: String(n), label: `${n} a day` }))}
              />
            </td>
            <td className="cs-details">
              Confirm within{" "}
              <TextInput
                className="cs-inline-number"
                type="number"
                name="confirmationWindowHours"
                aria-label="Confirmation window (hours)"
                min={1}
                max={48}
                disabled={disabled}
                value={String(form.confirmationWindowHours)}
                onChange={(value) => onChange({ confirmationWindowHours: Number(value) })}
              />{" "}
              h · photos:{" "}
              <SelectInput
                fit
                name="photoRequirement"
                aria-label="Meal photo requirement"
                disabled={disabled}
                value={form.photoRequirement}
                onChange={(value) =>
                  onChange({ photoRequirement: value as MealPhotoRequirement })
                }
                options={mealPhotoRequirementSchema.options.map((option) => ({
                  value: option,
                  label: labelFor("meal_photo_requirement", option),
                }))}
              />
            </td>
          </tr>
          <tr>
            <th scope="row">Check-in</th>
            <td>
              <SelectInput
                name="cadence"
                aria-label="Cadence"
                disabled={disabled}
                value={form.cadence}
                onChange={(value) => onChange({ cadence: value as CheckinCadence })}
                options={checkinCadenceSchema.options.map((option) => ({
                  value: option,
                  label: labelFor("checkin_cadence", option),
                }))}
              />
            </td>
            <td className="cs-details">
              {form.dueWindowHours} h window · {checkinFormName}
            </td>
          </tr>
          <tr data-testid="configure-steps-row">
            <th scope="row">Steps</th>
            <td>
              <SelectInput
                name="stepsTarget"
                aria-label="Daily steps target"
                aria-describedby="configure-steps-detail"
                disabled={steps.disabled}
                value={String(stepsValue)}
                onChange={(value) => {
                  void steps.save(Number(value));
                }}
                options={stepsTargetOptions(stepsValue).map((n) => ({
                  value: String(n),
                  label: `${stepsNumber(n)} a day`,
                }))}
              />
            </td>
            <td className="cs-details" id="configure-steps-detail">
              {stepsBlockedReason ??
                (steps.loadFailed
                  ? "Could not load the steps target. Reload to try again."
                  : `Counts only when ${firstName} connects Apple Health or Health Connect`)}
              {steps.error ? (
                <span className="form-error cs-row-error" role="alert">
                  {steps.error}
                </span>
              ) : null}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="cs-expectations-note">
        Targets are counts, never a score.
      </p>
    </>
  );
}
