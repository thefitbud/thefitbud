import { eq } from "drizzle-orm";
import {
  LEGAL_AGREEMENT_DOCUMENTS,
  LEGAL_AGREEMENTS_BY_ROLE,
  legalAgreementsDue,
} from "@fitbud/core";
import type { LegalAgreementDue, LegalAgreementRef, Role } from "@fitbud/contracts";
import type { Db } from "../db/client";
import { legalAgreements } from "../db/schema";
import { createId, nowIso } from "../lib/crypto";
import type { RestSurface } from "../types";

type AgreedRow = { role: Role } & LegalAgreementRef;

/** What a person has agreed to so far; `GET /me` runs it in its one D1 trip. */
export function agreedDocumentsQuery(db: Db, userId: string) {
  return db
    .select({
      role: legalAgreements.role,
      document: legalAgreements.document,
      version: legalAgreements.version,
    })
    .from(legalAgreements)
    .where(eq(legalAgreements.userId, userId));
}

/** What is still open, for each role the account has. */
export function agreementsDueFor(
  roles: readonly Role[],
  agreed: readonly AgreedRow[],
): LegalAgreementDue[] {
  return roles.flatMap((role) =>
    legalAgreementsDue(
      role,
      agreed.filter((row) => row.role === role),
    ).map((due) => ({ role, ...due })),
  );
}

/** True when this is a document the role agrees to, in the version in force now. */
export function isCurrentAgreement(role: Role, ref: LegalAgreementRef): boolean {
  return LEGAL_AGREEMENTS_BY_ROLE[role].some(
    (document) =>
      document === ref.document &&
      LEGAL_AGREEMENT_DOCUMENTS[document].version === ref.version,
  );
}

/**
 * Records what a person agreed to. Only current documents of the role are
 * stored. Repeating a call changes nothing: the first time stays.
 */
export async function recordAgreements(
  db: Db,
  input: {
    userId: string;
    role: Role;
    surface: RestSurface;
    agreements: readonly LegalAgreementRef[];
  },
): Promise<void> {
  const agreedAt = nowIso();
  const rows = input.agreements
    .filter((ref) => isCurrentAgreement(input.role, ref))
    .map((ref) => ({
      id: createId(),
      userId: input.userId,
      role: input.role,
      document: ref.document,
      version: ref.version,
      surface: input.surface,
      agreedAt,
    }));
  if (rows.length === 0) return;
  await db.insert(legalAgreements).values(rows).onConflictDoNothing();
}
