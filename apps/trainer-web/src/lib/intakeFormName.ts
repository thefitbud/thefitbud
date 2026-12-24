import type { OnboardingFormTemplateSummary } from "@fitbud/contracts";

/** FitBud's own intake form is stored as "Default onboarding"; trainers see this name. */
export const FITBUD_INTAKE_NAME = "FitBud standard intake";

/** One name for an intake form everywhere (D-WEB-11): no version or scope codes. */
export function intakeFormName(
  form: Pick<OnboardingFormTemplateSummary, "ownership" | "name">,
): string {
  const name = form.name.trim();
  if (form.ownership === "global" && /^default onboarding$/i.test(name)) {
    return FITBUD_INTAKE_NAME;
  }
  return name;
}
