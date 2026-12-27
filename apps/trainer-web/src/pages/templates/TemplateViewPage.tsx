import { useCallback, useEffect, useState } from "react";
import { Copy, Pencil, Smartphone } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { PlanTemplate } from "@fitbud/contracts";
import { PhonePreview, PhonePreviewDialog } from "../../components/phone/PhonePreview";
import { PlanReadView, type PlanShown } from "../../components/plan-view/PlanReadView";
import { nutritionFacts, trainingFacts } from "../../components/plan-view/planView";
import { LoadingBlock } from "../../components/StatePanels";
import { OverflowMenu } from "../../components/OverflowMenu";
import { Button } from "../../components/ui";
import { useAuth } from "../../auth/AuthProvider";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import { LoadFailed } from "./LoadFailed";
import { BackToTemplates } from "./BackToTemplates";
import { DeleteTemplateModal } from "./DeleteTemplateModal";
import { ForkTemplateModal } from "./ForkTemplateModal";
import { formatEditedDate, hubTypeLabel } from "./shared";
import { useApplyClients } from "./useApplyClients";
import { UseTemplateModal } from "./UseTemplateModal";
import "./TemplateViewPage.css";

/** `/templates/{workouts,diets,full-plans}/:id`: the template, read only (D-WEB-24). */
export function TemplateViewPage() {
  const { templateId = "" } = useParams();
  const { pathname } = useLocation();
  const hubSlug = pathname.split("/").filter(Boolean)[1] ?? "workouts";
  const navigate = useNavigate();
  const online = useOnline();
  const { me } = useAuth();
  const [template, setTemplate] = useState<PlanTemplate | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [copying, setCopying] = useState(false);
  const [using, setUsing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const roomForPhone = useMediaQuery("(min-width: 1280px)");
  const [phoneOpen, setPhoneOpen] = useState(false);
  /** The half and day on the page, for the phone to follow. */
  const [shown, setShown] = useState<PlanShown | null>(null);
  const { clients, preparing, loadClientsThen } = useApplyClients();

  const load = useCallback(() => {
    setError(null);
    setTemplate(null);
    apiClient
      .getPlanTemplate(templateId)
      .then(setTemplate)
      .catch(setError);
  }, [templateId]);

  useEffect(() => load(), [load]);

  if (error) {
    return (
      <section className="page tpv" data-testid="screen-template-view">
        <BackToTemplates />
        <LoadFailed error={error} noun="template" onRetry={load} screenId="TW-23" />
      </section>
    );
  }
  if (!template || template.id !== templateId) {
    return (
      <section className="page tpv" data-testid="screen-template-view">
        <BackToTemplates />
        <LoadingBlock label="Loading the template…" />
      </section>
    );
  }

  const own = template.ownership === "trainer";
  const { templateType } = template;
  // Using a template replaces only its own half of a plan (D-WEB-9), so that half
  // is all the preview shows.
  const content = {
    ...template.content,
    ...(templateType === "workout" ? { mealPrescriptions: [] } : {}),
    ...(templateType === "nutrition" ? { workoutDays: [] } : {}),
  };
  const exercises = content.workoutDays.reduce((sum, day) => sum + day.exercises.length, 0);
  const empty = exercises === 0 && content.mealPrescriptions.every((meal) => meal.items.length === 0);
  const edited = formatEditedDate(template.updatedAt, me?.timezone ?? "UTC");
  const facts = [
    ...trainingFacts(content),
    ...nutritionFacts(content),
    ...(edited ? [`Edited ${edited}`] : []),
  ];
  const editPath = `/templates/${hubSlug}/${template.id}/edit`;
  const shape = {
    templateType,
    structureSummary: {
      workoutDays: content.workoutDays.length,
      exercises,
      meals: content.mealPrescriptions.length,
    },
  };

  const planned = content.workoutDays.length > 0 || content.mealPrescriptions.length > 0;
  const beside = planned && roomForPhone;
  const phone = {
    kind: "plan",
    content,
    planName: template.title,
    tab: shown?.half === "nutrition" ? "diet" : "workout",
    weekday: shown?.weekday,
  } as const;

  return (
    <section className={beside ? "page tpv has-phone" : "page tpv"} data-testid="screen-template-view">
      <BackToTemplates />
      <header className="tpv-head">
        <div className="tpv-titles">
          <h1>{template.title}</h1>
          <p className="tpv-kind">
            {hubTypeLabel(templateType)} · {own ? "Your template" : "FitBud template · read only"}
          </p>
          <p>{facts.join(" · ")}</p>
        </div>
        <div className="tpv-actions">
          {planned && !beside ? (
            <Button variant="secondary" onClick={() => setPhoneOpen(true)}>
              <Smartphone className="ui-i" strokeWidth={1.75} aria-hidden />
              Preview on a phone
            </Button>
          ) : null}
          <Button variant="secondary" disabled={!online} onClick={() => setCopying(true)}>
            <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
            Make a copy
          </Button>
          {own ? (
            <Button
              variant={empty ? "primary" : "secondary"}
              onClick={() => navigate(editPath)}
            >
              <Pencil className="ui-i" strokeWidth={1.75} aria-hidden />
              Edit
            </Button>
          ) : null}
          {/* Nothing in it to give a client yet. */}
          {empty ? null : (
            <Button
              variant="primary"
              disabled={!online || preparing}
              onClick={() => void loadClientsThen(() => setUsing(true))}
            >
              Use for client
            </Button>
          )}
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

      {empty ? (
        <p className="tpv-note">This template is empty, so it can&apos;t be used yet.</p>
      ) : null}
      {planned ? <PlanReadView content={content} onShow={setShown} /> : null}
      {beside ? (
        <div className="phone-col">
          <PhonePreview {...phone} />
        </div>
      ) : phoneOpen ? (
        <PhonePreviewDialog {...phone} title={template.title} onClose={() => setPhoneOpen(false)} />
      ) : null}

      {using ? (
        <UseTemplateModal
          templateId={template.id}
          templateTitle={template.title}
          template={shape}
          templateMeta={hubTypeLabel(templateType)}
          clients={clients}
          onClose={() => setUsing(false)}
        />
      ) : null}
      {deleting ? (
        <DeleteTemplateModal
          kind="plan"
          id={template.id}
          name={template.title}
          onClose={() => setDeleting(false)}
          onDeleted={() => navigate("/templates", { replace: true })}
        />
      ) : null}
      {copying ? (
        <ForkTemplateModal
          templateId={template.id}
          templateTitle={template.title}
          hubSlug={hubSlug}
          own={own ? { kind: "plan", templateType, content: template.content } : undefined}
          onClose={() => setCopying(false)}
        />
      ) : null}
    </section>
  );
}
