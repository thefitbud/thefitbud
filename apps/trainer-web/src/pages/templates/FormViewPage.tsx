import { useCallback, useEffect, useState } from "react";
import { Copy, Pencil, Smartphone } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type {
  CheckinFieldDefinition,
  CheckinFormTemplateDetail,
  OnboardingFieldDefinition,
  OnboardingFormTemplateDetail,
} from "@fitbud/contracts";
import { PhonePreview, PhonePreviewDialog } from "../../components/phone/PhonePreview";
import { ErrorState, LoadingBlock } from "../../components/StatePanels";
import { OverflowMenu } from "../../components/OverflowMenu";
import { Button } from "../../components/ui";
import { useAuth } from "../../auth/AuthProvider";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import { BackToTemplates } from "./BackToTemplates";
import { DeleteTemplateModal } from "./DeleteTemplateModal";
import { ForkTemplateModal } from "./ForkTemplateModal";
import { answerWords } from "./formWords";
import { formatEditedDate } from "./shared";
import { useApplyClients } from "./useApplyClients";
import { UseCheckinFormModal } from "./UseCheckinFormModal";
import "./TemplateViewPage.css";

type FormKind = "checkin" | "onboarding";
type Detail = CheckinFormTemplateDetail | OnboardingFormTemplateDetail;
type Field = CheckinFieldDefinition | OnboardingFieldDefinition;

/** What a client can answer with, when the question offers a fixed set. */
function choices(field: Field): string[] {
  if (field.type === "scale_1_5" && "lowLabel" in field) {
    return [`1: ${field.lowLabel ?? "Very low"}`, `5: ${field.highLabel ?? "Very high"}`];
  }
  if (!("options" in field) || !field.options) return [];
  return field.options.map((option) => (typeof option === "string" ? option : option.label));
}

function answerLine(field: Field): string {
  const unit = "unit" in field && field.unit ? ` in ${field.unit}` : "";
  return `${answerWords(field.type)}${unit} · ${field.required ? "Required" : "Optional"}`;
}

/** `/templates/{checkins,onboarding}/:id`: the form, read only (D-WEB-24). */
export function FormViewPage({ kind }: { kind: FormKind }) {
  const { templateId = "" } = useParams();
  const navigate = useNavigate();
  const online = useOnline();
  const { me } = useAuth();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [using, setUsing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const roomForPhone = useMediaQuery("(min-width: 1280px)");
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const { clients, preparing, loadClientsThen } = useApplyClients();
  const screenId = kind === "checkin" ? "TW-25" : "TW-24";
  const hubSlug = kind === "checkin" ? "checkins" : "onboarding";

  const load = useCallback(() => {
    setError(null);
    setDetail(null);
    const request: Promise<Detail> =
      kind === "checkin"
        ? apiClient.getCheckinFormTemplate(templateId)
        : apiClient.getOnboardingFormTemplate(templateId);
    request
      .then(setDetail)
      .catch((err: unknown) =>
        setError(userFacingMessage(err, { fallback: "Couldn't load this form." })),
      );
  }, [kind, templateId]);

  useEffect(() => load(), [load]);

  if (error) {
    return (
      <section className="page tpv" data-testid="screen-form-view">
        <BackToTemplates />
        <ErrorState message={error} onRetry={load} screenId={screenId} />
      </section>
    );
  }
  if (!detail || detail.id !== templateId) {
    return (
      <section className="page tpv" data-testid="screen-form-view">
        <BackToTemplates />
        <LoadingBlock label="Loading form…" />
      </section>
    );
  }

  const live =
    detail.versions.find((version) => version.id === detail.latestVersionId) ??
    [...detail.versions].sort((a, b) => a.version - b.version).at(-1)!;
  const fields: Field[] = live.fields;
  const own = detail.ownership === "trainer";
  const typeName = kind === "checkin" ? "Check-in form" : "Intake form";
  const edited = formatEditedDate(detail.updatedAt, me?.timezone ?? "UTC");

  const phone =
    kind === "checkin"
      ? { kind, fields: live.fields as CheckinFieldDefinition[] }
      : { kind, fields: live.fields as OnboardingFieldDefinition[] };

  return (
    <section className={roomForPhone ? "page tpv has-phone" : "page tpv"} data-testid="screen-form-view">
      <BackToTemplates />
      <header className="tpv-head">
        <div className="tpv-titles">
          <h1>{detail.name}</h1>
          <p className="tpv-kind">
            {typeName} · {own ? "Your form" : "FitBud form · read only"}
          </p>
          <p>
            {[
              `${fields.length} ${fields.length === 1 ? "question" : "questions"}`,
              ...(edited ? [`Edited ${edited}`] : []),
            ].join(" · ")}
          </p>
        </div>
        <div className="tpv-actions">
          {roomForPhone ? null : (
            <Button variant="secondary" onClick={() => setPhoneOpen(true)}>
              <Smartphone className="ui-i" strokeWidth={1.75} aria-hidden />
              Preview on a phone
            </Button>
          )}
          <Button variant="secondary" disabled={!online} onClick={() => setCopying(true)}>
            <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
            Make a copy
          </Button>
          {own ? (
            <Button
              variant={kind === "checkin" ? "secondary" : "primary"}
              onClick={() => navigate(`/templates/${hubSlug}/${detail.id}/edit`)}
            >
              <Pencil className="ui-i" strokeWidth={1.75} aria-hidden />
              Edit
            </Button>
          ) : null}
          {kind === "checkin" ? (
            <Button
              variant="primary"
              disabled={!online || preparing}
              onClick={() => void loadClientsThen(() => setUsing(true))}
            >
              Use for client
            </Button>
          ) : null}
          {own ? (
            <OverflowMenu
              label="More actions"
              items={[
                {
                  id: "delete",
                  label: "Delete",
                  destructive: true,
                  disabled: !online,
                  onSelect: () => setDeleting(true),
                },
              ]}
            />
          ) : null}
        </div>
      </header>

      {assignedTo ? (
        <p className="form-success" role="status">
          {assignedTo} now gets this check-in form.
        </p>
      ) : null}
      {detail.latestVersionNumber > 1 ? (
        <p className="tpv-note">
          Version {detail.latestVersionNumber} is live.{" "}
          {kind === "checkin"
            ? "Clients already invited keep their version."
            : "Clients who already answered keep their version."}
        </p>
      ) : null}
      {kind === "onboarding" ? (
        <p className="tpv-note">
          You pick the intake form when you <Link to="/clients/add">add a client</Link>.
        </p>
      ) : null}

      <ol className="tpv-questions" aria-label="Questions">
        {fields.map((field, index) => {
          const options = choices(field);
          return (
            <li className="tpv-q" key={field.id}>
              <span className="tpv-q-n" aria-hidden>
                {index + 1}
              </span>
              <div>
                <h3>{field.label}</h3>
                <p>{answerLine(field)}</p>
                {field.helpText ? <p className="tpv-q-help">{field.helpText}</p> : null}
                {options.length > 0 ? (
                  <ul className="tpv-options" aria-label="Answers">
                    {options.map((option, i) => (
                      <li key={`${option}-${i}`}>{option}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {roomForPhone ? (
        <div className="phone-col">
          <PhonePreview {...phone} />
        </div>
      ) : phoneOpen ? (
        <PhonePreviewDialog {...phone} title={detail.name} onClose={() => setPhoneOpen(false)} />
      ) : null}

      {using ? (
        <UseCheckinFormModal
          formVersionId={detail.latestVersionId}
          formTitle={detail.name}
          clients={clients}
          onAssigned={setAssignedTo}
          onClose={() => setUsing(false)}
        />
      ) : null}
      {deleting ? (
        <DeleteTemplateModal
          kind={kind}
          id={detail.id}
          name={detail.name}
          onClose={() => setDeleting(false)}
          onDeleted={() => navigate("/templates", { replace: true })}
        />
      ) : null}
      {copying ? (
        <ForkTemplateModal
          templateId={detail.id}
          templateTitle={detail.name}
          hubSlug={hubSlug}
          kind={kind}
          own={own ? phone : undefined}
          onClose={() => setCopying(false)}
        />
      ) : null}
    </section>
  );
}
