import { useEffect, useMemo, useState } from "react";
import { Info, TriangleAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Modal } from "../../components/ui";
import { ClientCombobox } from "./ClientCombobox";
import { loadCurrentPlan, type CurrentPlan } from "../../components/plan/currentPlan";
import { templateReplacementText, type TemplateShape } from "../../components/plan/replacement";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import {
  errorText,
  usableApplyClients,
  type ApplyClient,
} from "./shared";

export function UseTemplateModal({
  templateId,
  templateTitle,
  templateMeta,
  template,
  clients,
  onClose,
}: {
  templateId: string;
  templateTitle: string;
  template: TemplateShape;
  templateMeta?: string;
  clients: ApplyClient[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const usable = useMemo(() => usableApplyClients(clients), [clients]);
  // No preselection: the trainer says who this is for.
  const [selectedId, setSelectedId] = useState("");
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The chosen client's current plan: what using the template builds on. */
  const [plan, setPlan] = useState<
    | { status: "checking" }
    | { status: "ready"; current: CurrentPlan }
    | { status: "failed" }
  >({ status: "checking" });
  const [lookupAttempt, setLookupAttempt] = useState(0);

  const selected = usable.find((client) => client.relationshipId === selectedId) ?? null;
  const selectedRelationshipId = selected?.relationshipId ?? null;
  useEffect(() => {
    if (!selectedRelationshipId) return;
    let cancelled = false;
    setPlan({ status: "checking" });
    loadCurrentPlan(selectedRelationshipId)
      .then((current) => {
        if (!cancelled) setPlan({ status: "ready", current });
      })
      .catch(() => {
        if (!cancelled) setPlan({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRelationshipId, lookupAttempt]);

  const clientName = selected?.traineeDisplayName ?? "this client";
  const firstName = clientName.split(/\s+/).filter(Boolean)[0] ?? clientName;
  const current = plan.status === "ready" ? plan.current : null;
  const draft = current?.draft ?? null;
  const replaced = current?.content
    ? templateReplacementText(current.content, template)
    : current
      ? `${firstName} has no plan yet, so nothing is replaced.`
      : "";

  async function onConfirm() {
    if (!selected) return;
    setActing(true);
    setError(null);
    try {
      const result = await apiClient.applyPlanTemplate(
        selected.relationshipId,
        {
          templateId,
          // Replacing an existing draft only goes through if it is still the one the
          // trainer was shown.
          ...(draft ? { expectedRecordVersion: draft.recordVersion } : {}),
        },
        createIdempotencyKey(),
      );
      onClose();
      navigate(
        `/clients/${selected.relationshipId}/plan/${result.plan.id}/versions/${result.version.id}/edit`,
      );
    } catch (err) {
      setError(errorText(err, "Could not create a draft from this template."));
    } finally {
      setActing(false);
    }
  }

  const subtitle = templateMeta
    ? `${templateTitle} · ${templateMeta}`
    : templateTitle;

  return (
    <Modal
      open
      onClose={onClose}
      title="Use template for a client"
      subtitle={subtitle}
      footer={
        <>
          <span className="ui-sp" />
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!selected || acting || plan.status !== "ready"}
            onClick={() => void onConfirm()}
          >
            {acting ? "Opening draft…" : draft ? "Update draft" : "Open draft"}
          </Button>
        </>
      }
    >
      <div className="tpl-modal-body" data-testid="use-template-modal">
        <div className="ui-field">
          <span className="ui-lbl">Client</span>
          {usable.length === 0 ? (
            <p className="tpl-modal-empty">No ready clients to use this with.</p>
          ) : (
            <ClientCombobox
              clients={usable}
              value={selectedId}
              onChange={setSelectedId}
            />
          )}
        </div>
        {selected && plan.status === "checking" ? (
          <p className="tpl-modal-empty" role="status">
            Checking {firstName}&apos;s current plan…
          </p>
        ) : null}
        {selected && plan.status === "failed" ? (
          <p className="tpl-modal-error" role="alert">
            Couldn&apos;t check {firstName}&apos;s current plan.{" "}
            <button type="button" className="link" onClick={() => setLookupAttempt((n) => n + 1)}>
              Try again
            </button>
          </p>
        ) : null}
        {selected && draft ? (
          <p className="tpl-modal-banner" role="alert">
            <TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>
              {firstName} already has a draft plan, <b>{draft.title}</b>.{" "}
              <span data-testid="use-template-replaces">{replaced}</span> Their live plan and
              your template stay as they are.
            </span>
          </p>
        ) : null}
        {selected && current && !draft ? (
          <p className="tpl-modal-banner">
            <Info size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>
              <span data-testid="use-template-replaces">{replaced}</span> This opens a{" "}
              <b>draft plan</b> for {firstName}. Nothing changes for {firstName} until you
              publish, and your template stays as it is.
            </span>
          </p>
        ) : null}
        {error ? (
          <p className="tpl-modal-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
