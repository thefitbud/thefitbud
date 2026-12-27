/**
 * The single source of every value that is substituted into the public legal
 * documents (Z14-27, D-W14-31). The published text lives in
 * `docs/legal/published/*.md` and holds `{{key}}` tokens; the trainer web pages
 * and the mobile Legal screen fill them from here.
 *
 * Rules:
 * - A value Firoz has supplied is a string here. A value he has not supplied is
 *   `null` and renders as "To be confirmed". Never guess one: an unfilled value
 *   is correct until Firoz supplies it.
 * - `assertLegalPublishable()` fails if any value is still `null`. The
 *   production deploy scripts call it, so an unfilled value cannot ship to
 *   production. Staging, local runs and tests render the marker and carry on.
 * - Firoz approved publishing without a lawyer's review (D-W15-6). Never say or
 *   imply anywhere that a lawyer approved this text.
 */

export type LegalValues = {
  /** Contracting party (Terms §1, Privacy §2). Supplied by Firoz, 24 Nov 2026. */
  partyName: string | null;
  /** Business address in Hyderabad, never a home address (D-W15-7). Keep it in this file only. */
  ownerAddress: string | null;
  /** Grievance Officer (Privacy §14). Supplied by Firoz, 24 Nov 2026. */
  grievanceOfficer: string | null;
  /** Floor of the liability cap (Terms §12.3). */
  liabilityCapFloor: string | null;
  /** Notice before any trainer fee (Terms §15.2). */
  noticePeriod: string | null;
  /** Notice of a material change to the Terms (Terms §16). */
  changeNoticePeriod: string | null;
  /** Time we ask for to settle a dispute before proceedings (Terms §17.4). */
  disputeResolutionPeriod: string | null;
  /** Age from which medical clearance is specifically urged (Health notice §4). */
  medicalClearanceAge: string | null;
  /** Where the production database and media bucket are held (Privacy §8). A fact from the dashboard. */
  dataLocation: string | null;
  /** Time to finish a deletion asked for by email (Privacy §9, §12). */
  deletionPeriod: string | null;
  /** How long an ended coaching relationship is kept (Privacy §9). */
  endedRelationshipRetention: string | null;
  /** How long backups are kept (Privacy §9, §12): D1 Time Travel, docs/runbooks/d1-restore.md. */
  backupRetention: string | null;
  /** Time to answer a rights request (Privacy §12). */
  rightsResponsePeriod: string | null;
  /** Time to acknowledge a grievance (Privacy §14, Acceptable Use §6). IT Rules 2021, rule 3(2): 24 hours at most. */
  grievanceAckPeriod: string | null;
  /** Licences of fonts, icons and other third-party components (Credits). From the packages' own licence files. */
  fontIconLicences: string | null;
};

export type LegalKey = keyof LegalValues;

export const LEGAL_VALUES: LegalValues = {
  partyName: "Shaik Firoz Basha",
  ownerAddress: "402, ARK Villa, HITEC City, Hyderabad, Telangana, 500082",
  grievanceOfficer: "Shaik Firoz Basha",
  liabilityCapFloor: "₹10,000",
  noticePeriod: "30 days",
  changeNoticePeriod: "30 days",
  disputeResolutionPeriod: "30 days",
  medicalClearanceAge: "45",
  dataLocation: "Our primary database and media storage bucket are hosted in Cloudflare's Asia-Pacific (APAC) region.",
  deletionPeriod: "30 days",
  endedRelationshipRetention: "Until the client's account is deleted",
  backupRetention: "30 days",
  rightsResponsePeriod: "30 days",
  grievanceAckPeriod: "24 hours",
  fontIconLicences:
    "FitBud's text is set in **DM Sans** and **Noto Sans Devanagari** on the web, and in **Inter** and **Noto Sans Devanagari** in the app. All three are licensed under the SIL Open Font License 1.1. Icons come from **Lucide** (ISC License); some of them are derived from **Feather**, copyright Cole Bemis (MIT License). FitBud also uses other open-source software, mostly under the MIT, Apache 2.0, BSD and ISC licences. Each package remains the property of its authors under its own licence.",
};

/** Support and legal contact, already used across the product. */
export const LEGAL_SUPPORT_EMAIL = "tech@thefitbud.com";

/** Date the documents take effect. Set for the January 2027 launch (D-W15-6). */
export const LEGAL_EFFECTIVE_DATE = "1 January 2027";
/** Date of the last change to the published text. */
export const LEGAL_LAST_UPDATED = "27 December 2026";

/** What a missing value shows. */
export const TO_BE_CONFIRMED = "To be confirmed";

/**
 * Inline marker around a missing value in the substituted text. The renderers
 * turn `==text==` into a highlighted run, so a gap can never read as part of
 * the sentence.
 */
const MARK = "==";
const MISSING_TEXT = `${MARK}${TO_BE_CONFIRMED}${MARK}`;

function isFilled(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Keys whose value is still missing, in declaration order. */
export function missingLegalValues(values: LegalValues = LEGAL_VALUES): LegalKey[] {
  return (Object.keys(values) as LegalKey[]).filter((key) => !isFilled(values[key]));
}

/**
 * Throws if any value is still missing. Called by the production deploy
 * scripts. The message names the keys only, never their values.
 */
export function assertLegalPublishable(values: LegalValues = LEGAL_VALUES): void {
  const missing = missingLegalValues(values);
  if (missing.length > 0) {
    throw new Error(
      `Legal documents are not ready to publish. Fill these values in packages/core/src/legal-config.ts: ${missing.join(", ")}.`,
    );
  }
}

function resolveToken(token: string, values: LegalValues): string {
  if (token === "noticePeriodPossessive") {
    return isFilled(values.noticePeriod) ? `${values.noticePeriod}'` : MISSING_TEXT;
  }
  if (!Object.hasOwn(values, token)) return MISSING_TEXT;
  const value = values[token as LegalKey];
  return isFilled(value) ? value : MISSING_TEXT;
}

/** Replace every `{{key}}` in the published text. Unknown or unfilled keys show "To be confirmed". */
export function fillLegalTokens(markdown: string, values: LegalValues = LEGAL_VALUES): string {
  return markdown.replace(/\{\{(\w+)\}\}/g, (_m, token: string) => resolveToken(token, values));
}
