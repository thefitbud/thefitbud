import { useState } from "react";
import { Copy, Info } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type {
  CheckinFieldDefinition,
  OnboardingFieldDefinition,
  PlanContent,
  PlanTemplateType,
} from "@fitbud/contracts";
import { Button, Checkbox, Field, Modal, ModalCancel, TextInput } from "../../components/ui";
import { useAuth } from "../../auth/AuthProvider";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { errorText, forkDefaultName } from "./shared";
import "./TemplatesModals.css";

/**
 * The trainer's own template or form, to copy. The API forks FitBud's only, so a
 * copy of their own is made as a new one with the same content.
 */
export type OwnCopySource =
  | { kind: "plan"; templateType: PlanTemplateType; content: PlanContent }
  | { kind: "checkin"; fields: CheckinFieldDefinition[] }
  | { kind: "onboarding"; fields: OnboardingFieldDefinition[] };

async function copyOwn(source: OwnCopySource, name: string): Promise<string> {
  const key = createIdempotencyKey();
  if (source.kind === "plan") {
    const { templateType, content } = source;
    return (await apiClient.createPlanTemplate({ title: name, templateType, content }, key)).id;
  }
  if (source.kind === "checkin") {
    return (await apiClient.createCheckinFormTemplate({ name, fields: source.fields }, key)).id;
  }
  return (await apiClient.createOnboardingFormTemplate({ name, fields: source.fields }, key)).id;
}

export function ForkTemplateModal({
  templateId,
  templateTitle,
  hubSlug,
  kind = "plan",
  own,
  onClose,
}: {
  templateId: string;
  templateTitle: string;
  hubSlug: string;
  kind?: "plan" | "onboarding" | "checkin";
  /** Set when the source is the trainer's own. */
  own?: OwnCopySource;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { me } = useAuth();
  const trainerName = me?.trainerProfile?.displayName ?? "";
  const [name, setName] = useState(
    own
      ? `${templateTitle.slice(0, 110)} (copy)`
      : forkDefaultName(templateTitle, trainerName),
  );
  const [openEditor, setOpenEditor] = useState(true);
  const [acting, setActing] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    const title = name.trim();
    if (!title) {
      setNameError("Give your copy a name.");
      return;
    }
    setActing(true);
    setError(null);
    try {
      let newId: string;
      if (own) {
        newId = await copyOwn(own, title);
      } else if (kind === "onboarding") {
        const detail = await apiClient.forkOnboardingFormTemplate(
          templateId,
          { name: title },
          createIdempotencyKey(),
        );
        newId = detail.id;
      } else if (kind === "checkin") {
        const detail = await apiClient.forkCheckinFormTemplate(
          templateId,
          { name: title },
          createIdempotencyKey(),
        );
        newId = detail.id;
      } else {
        const forked = await apiClient.forkPlanTemplate(
          templateId,
          { title },
          createIdempotencyKey(),
        );
        newId = forked.id;
      }
      onClose();
      if (openEditor) navigate(`/templates/${hubSlug}/${newId}/edit`);
    } catch (err) {
      setError(errorText(err, "Couldn't make the copy. Try again."));
    } finally {
      setActing(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Make a copy"
      subtitle={`From ${own ? "your template" : "FitBud"} · ${templateTitle}`}
      busy={acting}
      error={error}
      onSubmit={() => void onSubmit()}
      footer={
        <>
          <ModalCancel />
          <Button type="submit" disabled={acting}>
            <Copy className="ui-i" strokeWidth={1.75} aria-hidden="true" />
            {acting ? "Making copy…" : "Make a copy"}
          </Button>
        </>
      }
    >
      <div className="ui-form" data-testid="fork-template-modal">
        <Field
          id="fork-template-name"
          label="Name"
          error={nameError}
          help={
            kind === "plan"
              ? "Only you see this name. Clients see the plan name you publish."
              : "Only you see this name."
          }
        >
          <TextInput
            autoFocus
            large
            value={name}
            maxLength={160}
            onChange={(value) => {
              setName(value);
              setNameError(null);
            }}
          />
        </Field>
        <Checkbox checked={openEditor} onChange={setOpenEditor}>
          Open the copy in the editor
        </Checkbox>
        <p className="tpl-modal-banner">
          <Info size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>
            The copy is yours to change. The {own ? "original" : "FitBud one"} stays as it
            is, and clients already using it aren&apos;t affected.
          </span>
        </p>
      </div>
    </Modal>
  );
}
