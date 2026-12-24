import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { userFacingMessage } from "@fitbud/api-client";
import type { PlanTemplateListItem, PlanTemplateType } from "@fitbud/contracts";
import { apiClient } from "../../lib/api";
import { TypeTile } from "../../pages/templates/TypeTile";
import { ErrorState, LoadingBlock } from "../StatePanels";
import { Button, Modal, Tabs } from "../ui";
import { loadCurrentPlan, type CurrentPlan } from "./currentPlan";
import { isEmptyTemplate, templateReplacementText } from "./replacement";

type TypeTab = "all" | PlanTemplateType;

const TABS: Array<{ id: TypeTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "workout", label: "Workouts" },
  { id: "nutrition", label: "Nutrition" },
  { id: "combined", label: "Full plans" },
];

const TYPE_WORD: Record<PlanTemplateType, string> = {
  workout: "Workout",
  nutrition: "Nutrition",
  combined: "Full plan",
};

/** Pages are 50 long; this is far past any real library. */
const MAX_PAGES = 20;

async function loadAllTemplates(): Promise<PlanTemplateListItem[]> {
  const items: PlanTemplateListItem[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await apiClient.listPlanTemplates({ limit: 50, cursor });
    items.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return items;
}

function templateMeta(template: PlanTemplateListItem): string {
  const summary = template.structureSummary;
  const parts = [TYPE_WORD[template.templateType]];
  if (summary && template.templateType !== "nutrition" && summary.workoutDays > 0) {
    parts.push(`${summary.workoutDays} ${summary.workoutDays === 1 ? "day" : "days"} a week`);
  }
  if (summary && template.templateType !== "workout" && summary.meals > 0) {
    parts.push(`${summary.meals} ${summary.meals === 1 ? "meal" : "meals"}`);
  }
  return parts.join(" · ");
}

export function TemplatePicker({
  relationshipId,
  clientName,
  title,
  confirmLabel,
  busy,
  onPick,
  onClose,
}: {
  relationshipId: string;
  clientName: string;
  title: string;
  confirmLabel: string;
  busy: boolean;
  /** Resolves to the message to show here when it failed, null when it worked. */
  onPick: (
    templateId: string,
    expectedRecordVersion: number | undefined,
  ) => Promise<string | null>;
  onClose: () => void;
}) {
  const [templates, setTemplates] = useState<PlanTemplateListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<CurrentPlan | null>(null);
  const [currentFailed, setCurrentFailed] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<TypeTab>("all");
  const [selected, setSelected] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    setError(null);
    setTemplates(null);
    loadAllTemplates()
      .then((items) => setTemplates(items.filter((item) => !isEmptyTemplate(item.structureSummary))))
      .catch((err: unknown) =>
        setError(userFacingMessage(err, { fallback: "Couldn't load templates." })),
      );
  }, []);

  const loadCurrent = useCallback(() => {
    setCurrentFailed(false);
    loadCurrentPlan(relationshipId)
      .then(setCurrent)
      .catch(() => setCurrentFailed(true));
  }, [relationshipId]);

  useEffect(() => load(), [load]);
  useEffect(() => loadCurrent(), [loadCurrent]);
  // After the dialog has taken focus and remembered the opener.
  useEffect(() => searchRef.current?.focus(), []);

  async function pick(templateId: string) {
    setPickError(null);
    const message = await onPick(templateId, current?.draft?.recordVersion);
    if (!message) return;
    setPickError(message);
    // The plan may have changed elsewhere: describe it again before a retry.
    setCurrent(null);
    loadCurrent();
  }

  const needle = query.trim().toLowerCase();
  const matching = (templates ?? []).filter((item) => item.title.toLowerCase().includes(needle));
  const shown = tab === "all" ? matching : matching.filter((item) => item.templateType === tab);
  // A choice that the search or tab has hidden is not a choice.
  const chosen = shown.find((item) => item.id === selected) ?? null;

  let help: string;
  if (!current) help = `Checking ${clientName}'s current plan…`;
  else if (!chosen) help = "Choose a template to see what changes.";
  else if (!current.content) help = `${clientName} has no plan yet, so nothing is replaced.`;
  else help = templateReplacementText(current.content, chosen);

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={title}
      subtitle={`This makes a draft. ${clientName} sees nothing new until you publish.`}
      footer={
        <>
          {currentFailed ? (
            <p className="tpl-pick-help field-error" role="alert">
              Couldn&apos;t check {clientName}&apos;s current plan.{" "}
              <button type="button" className="button-link" onClick={loadCurrent}>
                Try again
              </button>
            </p>
          ) : (
            <p className="tpl-pick-help" role="status" id="template-picker-help">
              {help}
            </p>
          )}
          {pickError ? (
            <p className="tpl-pick-help field-error" role="alert">
              {pickError}
            </p>
          ) : null}
          <div className="tpl-pick-actions">
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy || !chosen || !current}
              aria-describedby={currentFailed ? undefined : "template-picker-help"}
              onClick={() => {
                if (chosen) void pick(chosen.id);
              }}
            >
              {busy ? "Working…" : confirmLabel}
            </Button>
          </div>
        </>
      }
    >
      <div className="tpl-pick" data-testid="template-picker">
        <label className="ui-input tpl-pick-search">
          <Search className="ui-i" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Search templates</span>
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search templates"
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <Tabs
          aria-label="Template type"
          value={tab}
          onChange={(id) => setTab(id as TypeTab)}
          items={TABS.map((item) => ({
            ...item,
            count: templates
              ? matching.filter((t) => item.id === "all" || t.templateType === item.id).length
              : undefined,
          }))}
        />
        <div className="tpl-pick-scroll">
          {error ? (
            <ErrorState message={error} onRetry={load} screenId="TW-12" />
          ) : !templates ? (
            <LoadingBlock label="Loading templates…" />
          ) : templates.length === 0 ? (
            <p className="muted tpl-pick-empty">
              No templates yet. <Link to="/templates">Create one in Templates</Link>.
            </p>
          ) : shown.length === 0 ? (
            <p className="muted tpl-pick-empty" role="status">
              {needle ? `No templates match “${query.trim()}”.` : "No templates of this type yet."}
            </p>
          ) : (
            <div className="tpl-pick-list" role="radiogroup" aria-label="Template">
              {shown.map((template) => (
                <label
                  key={template.id}
                  className={selected === template.id ? "tpl-pick-row is-selected" : "tpl-pick-row"}
                >
                  <input
                    type="radio"
                    name="template"
                    checked={selected === template.id}
                    onChange={() => {
                      setSelected(template.id);
                      setPickError(null);
                    }}
                  />
                  <TypeTile kind={template.templateType} small />
                  <span className="tpl-pick-copy">
                    <span className="tpl-pick-title">{template.title}</span>
                    <span className="tpl-pick-meta">{templateMeta(template)}</span>
                  </span>
                  <span className="tpl-pick-owner">
                    {template.ownership === "global" ? "FitBud base" : "You"}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
