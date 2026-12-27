/** Inviting a client: what the coach typed, what is sent, and where an invite stands. */
import type { FitBudApiClient } from "@fitbud/api-client";
import {
  createInvitationRequestSchema,
  type CreateInvitationRequest,
  type Invitation,
  type OnboardingFormTemplateSummary,
} from "@fitbud/contracts";
import {
  deviceTimeZone,
  formatCivilDate,
  formatLocalDate,
  formatPersonName,
} from "@fitbud/core";

export const NAME_MAX = 120;

/** FitBud's own intake form is stored as "Default onboarding"; coaches see this name, as on the web. */
export const FITBUD_INTAKE = "FitBud standard intake";

export type InviteForm = {
  name: string;
  email: string;
  phone: string;
  /** Null until the forms are read: the server then picks the usual one. */
  templateId: string | null;
};

export type InviteFieldErrors = Partial<Record<"name" | "email" | "phone", string>>;

export function firstNameOf(name: string): string {
  return formatPersonName(name).split(" ")[0] ?? "";
}

const PHONE_SHAPE = "Enter a 10-digit number, or start with + and the country code.";
/** The server reads any 10 digits as an Indian number, so these would become someone else's. */
const PHONE_UNSUPPORTED =
  "FitBud can’t save this number yet. Leave it empty and share the link another way.";

/**
 * "+" and digits, null for an empty field, or what is wrong with it. Without a
 * country code it has to be an Indian mobile number: 10 digits, with or without
 * the 0 or 91 people put in front.
 */
export function readPhone(raw: string): { phone: string | null } | { problem: string } {
  const text = raw.trim();
  if (!text) return { phone: null };
  const digits = text.replace(/\D/g, "").replace(/^00/, "");
  const abroad = /^(\+|00)/.test(text);
  if (!abroad || digits.startsWith("91")) {
    const local = digits.replace(/^91(?=0?\d{10}$)/, "").replace(/^0/, "");
    return local.length === 10 && !(abroad && local === digits)
      ? { phone: `+91${local}` }
      : { problem: PHONE_SHAPE };
  }
  if (digits.length === 10) return { problem: PHONE_UNSUPPORTED };
  return digits.length > 10 && digits.length <= 15
    ? { phone: `+${digits}` }
    : { problem: PHONE_SHAPE };
}

export function inviteErrors(form: InviteForm): InviteFieldErrors {
  const errors: InviteFieldErrors = {};
  if (!form.name.trim()) errors.name = "Add your client’s name.";
  const email = form.email.trim();
  if (!email) errors.email = "Add an email. Your client signs in with it.";
  else if (!createInvitationRequestSchema.shape.recipientEmail.safeParse(email).success) {
    errors.email = "Check this email. It should look like name@example.com.";
  }
  const phone = readPhone(form.phone);
  if ("problem" in phone) errors.phone = phone.problem;
  return errors;
}

export function inviteRequest(form: InviteForm): CreateInvitationRequest {
  const read = readPhone(form.phone);
  const phone = "phone" in read ? read.phone : null;
  return {
    recipientDisplayName: form.name.trim(),
    recipientEmail: form.email.trim(),
    ...(phone ? { recipientWhatsapp: phone } : {}),
    ...(form.templateId ? { onboardingFormTemplateId: form.templateId } : {}),
    sendEmail: true,
  };
}

export function inviteMessage(first: string, inviteUrl: string): string {
  return `Hi ${first}, I've set up your coaching on FitBud. Join here: ${inviteUrl}`;
}

export function reminderMessage(first: string): string {
  return `Hi ${first}, please accept your FitBud invitation so we can start onboarding.`;
}

export function intakeFormName(
  form: Pick<OnboardingFormTemplateSummary, "ownership" | "name">,
): string {
  const name = form.name.trim();
  return form.ownership === "global" && /^default onboarding$/i.test(name) ? FITBUD_INTAKE : name;
}

/** Every intake form this coach can send, FitBud's own first. */
export async function loadIntakeForms(
  api: Pick<FitBudApiClient, "listOnboardingFormTemplates">,
): Promise<OnboardingFormTemplateSummary[]> {
  const items: OnboardingFormTemplateSummary[] = [];
  let cursor: string | null = null;
  do {
    const page = await api.listOnboardingFormTemplates({
      limit: 50,
      ...(cursor ? { cursor } : {}),
    });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items.sort((a, b) => Number(b.ownership === "global") - Number(a.ownership === "global"));
}

/** The name of the form an invite carries, also when the form was changed since. */
export async function invitedFormName(
  api: Pick<FitBudApiClient, "listOnboardingFormTemplates" | "getOnboardingFormTemplate">,
  versionId: string,
): Promise<string | null> {
  const forms = await loadIntakeForms(api);
  const latest = forms.find((form) => form.latestVersionId === versionId);
  if (latest) return intakeFormName(latest);
  for (const form of forms) {
    const detail = await api.getOnboardingFormTemplate(form.id);
    if (detail.versions.some((version) => version.id === versionId)) return intakeFormName(form);
  }
  return null;
}

export type InviteState = "waiting" | "expired" | "joined" | "closed";

/** The stored status stays "pending" after the last day, so the date decides. */
export function inviteState(
  invite: Pick<Invitation, "status" | "expiresAt">,
  now: Date = new Date(),
): InviteState {
  if (invite.status === "accepted") return "joined";
  if (invite.status === "revoked") return "closed";
  if (invite.status === "expired" || Date.parse(invite.expiresAt) <= now.getTime()) return "expired";
  return "waiting";
}

/** "Wed 21 Oct", in the coach's own time zone. */
export function inviteDay(iso: string): string {
  return formatCivilDate(formatLocalDate(new Date(iso), deviceTimeZone()));
}

/** "+91 98765 43210" for an Indian number; others keep their digits. */
export function phoneText(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  const indian = /^91(\d{5})(\d{5})$/.exec(digits);
  return indian ? `+91 ${indian[1]} ${indian[2]}` : `+${digits}`;
}
