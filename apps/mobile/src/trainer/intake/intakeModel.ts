/** A client's intake as the coach reads it: what to keep in mind first, then the form's own sections. */
import { ApiClientError, type FitBudApiClient } from "@fitbud/api-client";
import type {
  OnboardingAnswers,
  OnboardingFieldDefinition,
  OnboardingFormResponse,
  OnboardingFormVersion,
} from "@fitbud/contracts";
import { formatOnboardingAnswer } from "@fitbud/core";
import { limitationBlock } from "../clientStatus/infoModel";

export type ClientIntake = {
  form: OnboardingFormVersion;
  /** Null until the client has sent it. */
  response: OnboardingFormResponse | null;
};

/** The client's answers with the form version they answered, not the newest one. */
export async function readClientIntake(
  api: FitBudApiClient,
  relationshipId: string,
): Promise<ClientIntake> {
  const [form, response] = await Promise.all([
    api.getCurrentOnboardingForm(relationshipId),
    api.getOnboardingResponse(relationshipId).catch((err: unknown) => {
      if (err instanceof ApiClientError && err.status === 404) return null;
      throw err;
    }),
  ]);
  return { form, response: response?.status === "submitted" ? response : null };
}

export type IntakeAnswer = {
  id: string;
  /** Null where the group's title already says it. */
  question: string | null;
  /** Null when the client left it empty. */
  text: string | null;
  /** The picked options of a question that takes several. */
  choices: string[] | null;
};

export type IntakeGroup = { title: string; answers: IntakeAnswer[] };

function readAnswer(
  field: OnboardingFieldDefinition,
  answers: OnboardingAnswers,
): IntakeAnswer {
  const raw = answers[field.id];
  const text = formatOnboardingAnswer(field, raw).trim() || null;
  return {
    id: field.id,
    question: field.label,
    text,
    choices:
      text && field.type === "multiple_choice" && Array.isArray(raw)
        ? raw.map((id) => formatOnboardingAnswer(field, [id]))
        : null,
  };
}

/**
 * `first` is what to read before anything else: the answers the form flags, and
 * the client's limitation when it is not one of them (the same one the client
 * page shows). They are left out of their section, not repeated.
 */
export function readIntake(
  form: Pick<OnboardingFormVersion, "fields">,
  response: Pick<OnboardingFormResponse, "answers">,
): { first: IntakeGroup[]; groups: IntakeGroup[] } {
  const limitation = limitationBlock(response.answers)?.id ?? null;
  const flagged: IntakeAnswer[] = [];
  const limitations: IntakeAnswer[] = [];
  const groups: IntakeGroup[] = [];
  for (const field of form.fields) {
    const answer = readAnswer(field, response.answers);
    if (answer.text && (field.highlight === true || field.id === limitation)) {
      if (field.highlight === true) flagged.push(answer);
      else limitations.push({ ...answer, question: null });
      continue;
    }
    const title = field.section?.trim() || "Answers";
    const group = groups.find((item) => item.title === title);
    if (group) group.answers.push(answer);
    else groups.push({ title, answers: [answer] });
  }
  return {
    first: [
      { title: "Keep in mind", answers: flagged },
      { title: "Limitations and injuries", answers: limitations },
    ].filter((group) => group.answers.length > 0),
    groups,
  };
}
