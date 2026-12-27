import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { ApiClientError, isNetworkFailure, userFacingMessage } from "@fitbud/api-client";
import type { LegalAgreementDue } from "@fitbud/contracts";
import {
  LEGAL_AGREEMENT_COPY as copy,
  LEGAL_SUPPORT_EMAIL,
  legalAgreementBoxes,
} from "@fitbud/core";
import { Button } from "../components/Button";
import { Checkbox } from "../components/ui/Field";
import { apiClient } from "../lib/api";
import { AuthLayout } from "./AuthLayout";
import { useAuth } from "./AuthProvider";
import "./AgreementPage.css";

/** Agreeing is never retried for the person, so the shared offline line would be wrong. */
function errorCopy(err: unknown): string {
  return isNetworkFailure(err)
    ? "You're offline. Connect to the internet, then try again."
    : userFacingMessage(err);
}

/**
 * Read the terms and agree, before the workspace opens (docs/tasks/AGREE).
 * Shown to a trainer who has not agreed yet, and again when a document has a
 * new version. Opens the documents in a new tab, so the ticks are kept.
 */
export function AgreementPage({ due }: { due: LegalAgreementDue[] }) {
  const { refreshMe, signOut } = useAuth();
  const [ticked, setTicked] = useState<{ terms?: boolean; privacy?: boolean }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxes = legalAgreementBoxes("trainer", due);
  const ready = boxes.every((box) => ticked[box.key]);
  const { title, lead } = due.some((item) => item.changed) ? copy.changed : copy.first;

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      await apiClient.agreeToLegal({
        role: "trainer",
        agreements: due.map(({ document, version }) => ({ document, version })),
      });
      await refreshMe();
    } catch (err) {
      setError(errorCopy(err));
      if (err instanceof ApiClientError && err.code === "AGREEMENT_OUT_OF_DATE") {
        // Newer versions exist: load them and ask for a fresh tick.
        setTicked({});
        await refreshMe().catch((refreshErr: unknown) => {
          setError(errorCopy(refreshErr));
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={title}
      lead={lead}
      screenTestId="agreement"
      help={
        <span className="agreement-decline">
          {copy.decline}{" "}
          <a className="link" href={`mailto:${LEGAL_SUPPORT_EMAIL}`}>
            {LEGAL_SUPPORT_EMAIL}
          </a>
          .
        </span>
      }
    >
      <ul className="agreement-docs">
        {due.map((item) => (
          <li key={item.document}>
            <a href={item.path} target="_blank" rel="noopener">
              <span>{item.title}</span>
              <span className="sr-only"> (opens in a new tab)</span>
              <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
      <div className="agreement-boxes">
        {boxes.map((box) => (
          <Checkbox
            key={box.key}
            checked={ticked[box.key] ?? false}
            onChange={(checked) => setTicked((now) => ({ ...now, [box.key]: checked }))}
          >
            <span>{box.label}</span>
          </Checkbox>
        ))}
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="agreement-actions">
        <Button disabled={!ready || busy} onClick={() => void agree()}>
          {busy ? "Saving…" : copy.button}
        </Button>
        <Button variant="tertiary" disabled={busy} onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </AuthLayout>
  );
}
