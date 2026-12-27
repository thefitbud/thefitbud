/**
 * What a person agrees to before they use FitBud, and in which version
 * (docs/tasks/AGREE). The API records it, both apps ask for it.
 *
 * A version is the date a document last changed in a way that matters to the
 * reader. Changing one here makes every user read that document and agree
 * again (Terms §16, Privacy §15). `legal-agreements.test.ts` ties each version
 * to what people read (the text, the values filled into it, whether it is in
 * force), so none of that can change without that choice.
 */
export type LegalAgreementRole = "trainer" | "trainee";

export type LegalAgreementDocument =
  | "terms"
  | "trainer-terms"
  | "trainee-terms"
  | "health"
  | "beta"
  | "privacy";

/** Titles and paths match `docs/legal/published/registry.ts`. */
export const LEGAL_AGREEMENT_DOCUMENTS: Readonly<
  Record<LegalAgreementDocument, { title: string; path: string; version: string }>
> = {
  terms: { title: "Terms of Service", path: "/terms", version: "2026-12-27" },
  "trainer-terms": { title: "Trainer Terms", path: "/terms/trainer", version: "2026-12-27" },
  "trainee-terms": { title: "Trainee Terms", path: "/terms/trainee", version: "2026-12-27" },
  health: { title: "Health and Fitness notice", path: "/health", version: "2026-12-27" },
  beta: { title: "Beta Terms", path: "/beta", version: "2026-12-27" },
  privacy: { title: "Privacy Policy", path: "/privacy", version: "2026-12-27" },
};

/** In the order they are listed. Privacy is last because it has its own box. */
export const LEGAL_AGREEMENTS_BY_ROLE: Readonly<
  Record<LegalAgreementRole, readonly LegalAgreementDocument[]>
> = {
  trainer: ["terms", "trainer-terms", "beta", "privacy"],
  trainee: ["terms", "trainee-terms", "health", "beta", "privacy"],
};

/**
 * Two boxes, never one: consent to use personal data is separate from agreeing
 * to the terms (Privacy §6.1, Terms §9). Neither starts ticked.
 */
export const LEGAL_AGREEMENT_COPY = {
  first: {
    title: "Before you start",
    lead: "Please read these. You need to agree to them to use FitBud.",
  },
  changed: {
    title: "Our terms have changed",
    lead: "Please read the new version. You need to agree to it to keep using FitBud.",
  },
  boxes: {
    trainer: {
      terms:
        "I am 18 or over, and I agree to the Terms of Service, the Trainer Terms and the Beta Terms.",
      privacy: "I consent to FitBud using my information as the Privacy Policy describes.",
    },
    trainee: {
      terms:
        "I am 18 or over. I have read the Health and Fitness notice, and I agree to the Terms of Service, the Trainee Terms and the Beta Terms.",
      privacy:
        "I consent to FitBud using my information, including my health information and photos, as the Privacy Policy describes. My trainer can see everything I enter, and may use an AI app of their own to help coach me.",
    },
  },
  button: "Agree and continue",
  missing: "To join, read these and tick to agree.",
  decline: "If you don't agree, you can sign out. To close your account, write to",
} as const;

export type LegalAgreementRef = { document: string; version: string };

export type LegalAgreementDue = {
  document: LegalAgreementDocument;
  title: string;
  path: string;
  version: string;
  /** They agreed to an earlier version, so this one is new to them. */
  changed: boolean;
};

/**
 * The boxes to show for these documents: one for the terms, one for privacy,
 * and only the ones that are needed.
 */
export function legalAgreementBoxes(
  role: LegalAgreementRole,
  due: readonly { document: string }[],
): Array<{ key: "terms" | "privacy"; label: string }> {
  const copy = LEGAL_AGREEMENT_COPY.boxes[role];
  return [
    ...(due.some((item) => item.document !== "privacy")
      ? [{ key: "terms" as const, label: copy.terms }]
      : []),
    ...(due.some((item) => item.document === "privacy")
      ? [{ key: "privacy" as const, label: copy.privacy }]
      : []),
  ];
}

/** The documents this role still has to agree to, given what they agreed to before. */
export function legalAgreementsDue(
  role: LegalAgreementRole,
  agreed: readonly LegalAgreementRef[],
): LegalAgreementDue[] {
  return LEGAL_AGREEMENTS_BY_ROLE[role].flatMap((document) => {
    const current = LEGAL_AGREEMENT_DOCUMENTS[document];
    const earlier = agreed.filter((row) => row.document === document);
    if (earlier.some((row) => row.version === current.version)) return [];
    return [{ document, ...current, changed: earlier.length > 0 }];
  });
}
