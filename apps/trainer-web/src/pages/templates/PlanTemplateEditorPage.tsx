import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type { PlanContent, PlanTemplate, PlanTemplateType } from "@fitbud/contracts";
import { PlanBuilder, type BuilderTab } from "../../components/builder/PlanBuilder";
import {
  addWorkoutDayOnWeekday,
  blankContentForTemplateType,
} from "../../components/plan-composition";
import { ErrorState, LoadingBlock } from "../../components/StatePanels";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import "../../styles/plan.css";
import { DeleteTemplateModal } from "./DeleteTemplateModal";

const TYPE_BY_SLUG: Record<string, PlanTemplateType> = {
  workouts: "workout",
  diets: "nutrition",
  "full-plans": "combined",
};

const NAME_PLACEHOLDER: Record<PlanTemplateType, string> = {
  workout: "Name this workout",
  nutrition: "Name this nutrition plan",
  combined: "Name this full plan",
};

function screenFor(type: PlanTemplateType): string {
  if (type === "combined") return "screen-TW-27";
  return type === "nutrition" ? "screen-TW-14" : "screen-TW-13";
}

/** The half this kind of template holds; the API refuses to save the other one with it. */
function ownHalf(content: PlanContent, type: PlanTemplateType): PlanContent {
  if (type === "combined") return content;
  return type === "nutrition"
    ? { ...content, workoutDays: [] }
    : { ...content, mealPrescriptions: [] };
}

/** Where a new template starts: an empty Monday to fill, or an empty first meal. */
function startingContent(type: PlanTemplateType): PlanContent {
  const blank = blankContentForTemplateType(type);
  return type === "nutrition"
    ? blank
    : addWorkoutDayOnWeekday({ ...blank, workoutDays: [] }, 1);
}

/** What a new template still needs before it is worth keeping. */
function missingFrom(content: PlanContent, type: PlanTemplateType): string | null {
  const noExercise =
    type !== "nutrition" && !content.workoutDays.some((day) => day.exercises.length > 0);
  const noFood =
    type !== "workout" && !content.mealPrescriptions.some((meal) => meal.items.length > 0);
  if (noExercise && noFood) return "Add an exercise and a food first.";
  if (noExercise) return "Add an exercise first.";
  return noFood ? "Add a food first." : null;
}

/** A full plan holds both halves; the other kinds only ever show their own. */
function useBuilderTab(type: PlanTemplateType) {
  const [picked, setPicked] = useState<BuilderTab>("workout");
  if (type !== "combined") {
    return { tab: type === "nutrition" ? ("nutrition" as const) : ("workout" as const) };
  }
  return { tab: picked, onTabChange: setPicked };
}

/** Nothing is stored until the trainer saves it. */
function NewTemplateBuilder({
  hubSlug,
  templateType,
}: {
  hubSlug: string;
  templateType: PlanTemplateType;
}) {
  const online = useOnline();
  const [start] = useState(() => startingContent(templateType));
  const tabs = useBuilderTab(templateType);
  return (
    <PlanBuilder
      backTo="/templates"
      backLabel="Templates"
      initialTitle=""
      initialContent={start}
      statusLabel="Template"
      {...tabs}
      save={async () => undefined}
      online={online}
      checkSchedule={false}
      screenId={screenFor(templateType)}
      newTemplate={{
        namePlaceholder: NAME_PLACEHOLDER[templateType],
        missing: (content) => missingFrom(content, templateType),
        create: async (title, content, idempotencyKey) => {
          const created = await apiClient.createPlanTemplate(
            { title, templateType, content },
            idempotencyKey,
          );
          return `/templates/${hubSlug}/${created.id}`;
        },
      }}
    />
  );
}

function TemplateBuilder({
  templateId,
  hubSlug,
  templateType,
}: {
  templateId: string;
  hubSlug: string;
  templateType: PlanTemplateType;
}) {
  const navigate = useNavigate();
  const online = useOnline();
  const tabs = useBuilderTab(templateType);
  const [template, setTemplate] = useState<PlanTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const recordVersion = useRef(0);
  const viewPath = `/templates/${hubSlug}/${templateId}`;
  const screenId = screenFor(templateType);

  const load = useCallback(() => {
    setError(null);
    setTemplate(null);
    apiClient
      .getPlanTemplate(templateId)
      .then((loaded) => {
        recordVersion.current = loaded.recordVersion;
        setTemplate(loaded);
      })
      .catch((err: unknown) =>
        setError(userFacingMessage(err, { fallback: "Couldn't load this template." })),
      );
  }, [templateId]);

  useEffect(() => load(), [load]);

  const name = useRef("");
  const save = useCallback(
    async (title: string, content: PlanContent) => {
      const updated = await apiClient.updatePlanTemplate(templateId, {
        expectedRecordVersion: recordVersion.current,
        title,
        content,
      });
      recordVersion.current = updated.recordVersion;
      name.current = updated.title;
    },
    [templateId],
  );

  if (error) {
    return (
      <section className="page plan-builder-page" data-testid={screenId}>
        <ErrorState message={error} onRetry={load} screenId={screenId.replace("screen-", "")} />
      </section>
    );
  }
  if (!template) {
    return (
      <section className="page plan-builder-page" data-testid={screenId}>
        <LoadingBlock label="Loading the template…" />
      </section>
    );
  }
  // FitBud's templates are read and copied, never edited (D-WEB-24).
  if (template.ownership === "global") return <Navigate to={viewPath} replace />;
  return (
    <>
      <PlanBuilder
        key={template.id}
        backTo={viewPath}
        backLabel="Back to the template"
        initialTitle={template.title}
        initialContent={ownHalf(template.content, templateType)}
        statusLabel="Template"
        {...tabs}
        save={save}
        online={online}
        onPublish={() => navigate(viewPath)}
        publishLabel="Save"
        // A template may be saved half-done; only a client plan must be schedulable.
        checkSchedule={false}
        screenId={screenId}
        menu={[
          {
            id: "delete",
            label: "Delete",
            destructive: true,
            disabled: !online,
            onSelect: () => setDeleting(name.current || template.title),
          },
        ]}
      />
      {deleting !== null ? (
        <DeleteTemplateModal
          kind="plan"
          id={template.id}
          name={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => navigate("/templates", { replace: true })}
        />
      ) : null}
    </>
  );
}

/** `…/new` starts a template; `…/:templateId/edit` edits a stored one. */
export function PlanTemplateEditorPage() {
  const { templateId } = useParams();
  const { pathname } = useLocation();
  const hubSlug = pathname.split("/").filter(Boolean)[1] ?? "workouts";
  const templateType = TYPE_BY_SLUG[hubSlug] ?? "workout";
  return templateId ? (
    <TemplateBuilder
      key={templateId}
      templateId={templateId}
      hubSlug={hubSlug}
      templateType={templateType}
    />
  ) : (
    <NewTemplateBuilder hubSlug={hubSlug} templateType={templateType} />
  );
}
