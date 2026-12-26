/** The first coaching setup: what it starts from, and what is sent when it is done. */
import { ApiClientError, type FitBudApiClient } from "@fitbud/api-client";
import type {
  CheckinCadence,
  CoachingConfiguration,
  MealPhotoRequirement,
  OnboardingFormResponse,
  OnboardingFormVersion,
  SaveConfigurationDraftRequest,
} from "@fitbud/contracts";
import { COACHING_CONFIGURATION_DEFAULTS, formatOnboardingAnswer } from "@fitbud/core";

export const GOAL_MAX = 120;
export const GOAL_DETAIL_MAX = 500;

export type SetupForm = {
  goalShort: string;
  goalDescription: string;
  sessionsPerWeek: number;
  completionWindowHours: number;
  mealsPerDay: number;
  confirmationWindowHours: number;
  photoRequirement: MealPhotoRequirement;
  cadence: CheckinCadence;
  dueWindowHours: number;
  /** Null is the FitBud check-in. */
  formVersionId: string | null;
  requireBodyWeight: boolean;
  requireProgressPhotos: boolean;
  requireSessionRpe: boolean;
};

export type Intake = {
  form: Pick<OnboardingFormVersion, "fields">;
  response: Pick<OnboardingFormResponse, "answers">;
};

function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trimEnd()}…`;
}

/** What still reads as a goal next to a name. The field takes more, for a coach who types it. */
const GOAL_READS = 60;

/** The first sentence, or only its first part when it runs on. Empty when that is long too. */
function headline(text: string): string {
  const sentence = (/^.*?[.!?](?=\s|$)/s.exec(text)?.[0] ?? text)
    .replace(/\.$/, "")
    .replace(/\s+/g, " ");
  if (sentence.length <= GOAL_READS) return sentence;
  const part = sentence.split(/[,;]| and | but | so | because /i)[0]!.trim();
  return part.length <= GOAL_READS ? part : "";
}

/**
 * The goal in the client's own words: the option they picked, or how their
 * answer starts. The detail keeps all of it, and the coach can change both.
 */
export function goalFromIntake(
  intake: Intake | null,
): Pick<SetupForm, "goalShort" | "goalDescription"> {
  const asked = (intake?.form.fields ?? [])
    .filter((field) => /goal/i.test(`${field.id} ${field.label}`))
    .map((field) => ({
      picked: field.type.endsWith("choice") || field.type === "select",
      written: field.type.endsWith("text") || field.type === "textarea",
      answer: formatOnboardingAnswer(field, intake!.response.answers[field.id]).trim(),
    }))
    .filter((item) => item.answer);
  const picked = asked.find((item) => item.picked)?.answer ?? "";
  const written = asked.find((item) => item.written)?.answer ?? "";
  return {
    goalShort: (picked.length <= GOAL_MAX && picked) || headline(written),
    goalDescription: shorten(written, GOAL_DETAIL_MAX),
  };
}

/** What was saved before, else the usual targets with the goal from the intake. */
export function setupForm(
  saved: CoachingConfiguration | null,
  intake: Intake | null,
): SetupForm {
  const { workout, nutrition, checkin, tracking } = saved ?? COACHING_CONFIGURATION_DEFAULTS;
  const goal = goalFromIntake(intake);
  return {
    goalShort: saved?.goalShort ?? goal.goalShort,
    goalDescription: saved?.goalDescription ?? goal.goalDescription,
    ...workout,
    ...nutrition,
    cadence: checkin.cadence,
    dueWindowHours: checkin.dueWindowHours,
    formVersionId: checkin.formVersionId,
    ...tracking,
  };
}

/** `notes` is left out: a draft started on web keeps its own. */
export function setupRequest(
  form: SetupForm,
  expectedVersion: number,
): SaveConfigurationDraftRequest {
  return {
    expectedVersion,
    goalShort: form.goalShort.trim() || null,
    goalDescription: form.goalDescription.trim() || null,
    workout: {
      sessionsPerWeek: form.sessionsPerWeek,
      completionWindowHours: form.completionWindowHours,
    },
    nutrition: {
      mealsPerDay: form.mealsPerDay,
      confirmationWindowHours: form.confirmationWindowHours,
      photoRequirement: form.photoRequirement,
    },
    checkin: {
      cadence: form.cadence,
      dueWindowHours: form.dueWindowHours,
      formVersionId: form.formVersionId,
    },
    tracking: {
      requireBodyWeight: form.requireBodyWeight,
      requireProgressPhotos: form.requireProgressPhotos,
      requireSessionRpe: form.requireSessionRpe,
    },
  };
}

function holds(saved: CoachingConfiguration, form: SetupForm): boolean {
  const stored = setupForm(saved, null);
  return (Object.keys(form) as (keyof SetupForm)[]).every((key) => {
    const value = form[key];
    return (typeof value === "string" ? value.trim() : value) === stored[key];
  });
}

/** Another device saved or finished this setup with other values. */
export function changedElsewhere(err: unknown): boolean {
  return (
    err instanceof ApiClientError &&
    (err.code === "CONFIGURATION_VERSION_CONFLICT" || err.code === "CONFIGURATION_NOT_EDITABLE")
  );
}

/**
 * Saves the setup as a draft. When the server already moved on, what it holds
 * is read back: the same values, or the ones this phone sent last, mean an
 * earlier answer got lost on the way, so the retry carries on from there.
 */
export async function saveSetup(
  api: FitBudApiClient,
  relationshipId: string,
  form: SetupForm,
  expectedVersion: number,
  lastSent: SetupForm | null = null,
): Promise<CoachingConfiguration> {
  try {
    return await api.saveConfigurationDraft(relationshipId, setupRequest(form, expectedVersion));
  } catch (err) {
    if (!changedElsewhere(err)) throw err;
    const stored = await api.getCoachingConfiguration(relationshipId, { notFoundAsNull: true });
    if (stored && holds(stored, form)) return stored;
    if (stored?.status === "draft" && lastSent && holds(stored, lastSent)) {
      return api.saveConfigurationDraft(relationshipId, setupRequest(form, stored.recordVersion));
    }
    throw err;
  }
}
