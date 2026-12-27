import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import type { OnboardingFormTemplateDetail } from "@fitbud/contracts";
import { ArrowDown, ArrowUp, Copy, Plus } from "lucide-react";
import {
  ChoicesEditor,
  FormBuilder,
  FormField,
  FormSwitch,
  QuestionRow,
  type EditedQuestion,
} from "../../components/form-builder/FormBuilder";
import { PhonePreview } from "../../components/phone/PhonePreview";
import { daysTheAppMisses, isDaysQuestion } from "../../components/phone/formRules";
import { ErrorState, LoadingBlock } from "../../components/StatePanels";
import { Button, Pill } from "../../components/ui";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { LoadFailed } from "./LoadFailed";
import { typeRowIcon } from "./checkinIcons";
import { answerWords } from "./formWords";
import {
  BUILDER_FIELD_TYPES,
  blankField,
  buildFields,
  draftsFromFields,
  duplicateFieldDraft,
  fieldsMatchLatest,
  isChoiceType,
  isTextType,
  withFieldType,
  type FieldDraft,
} from "./onboardingBuilder";
import { DeleteTemplateModal } from "./DeleteTemplateModal";
import { errorText } from "./shared";

function sortedVersions(detail: OnboardingFormTemplateDetail) {
  return [...detail.versions].sort((a, b) => a.version - b.version);
}

function duplicateLabels(drafts: FieldDraft[]): string[] {
  const seen = new Map<string, number>();
  for (const draft of drafts) {
    const key = draft.label.trim().toLowerCase();
    if (!key) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return [...seen.entries()]
    .filter(([, count]) => count > 1)
    .map(([label]) => label);
}

function questionSubtitle(draft: FieldDraft): string {
  return `${answerWords(draft.type)} · ${draft.required ? "Required" : "Optional"}`;
}

/** What a new form starts with: the question every intake asks. */
function startingDrafts(): FieldDraft[] {
  return draftsFromFields([
    {
      id: crypto.randomUUID(),
      type: "short_text",
      label: "What is your main goal?",
      required: true,
    },
  ]);
}

/** `…/onboarding/new` starts a form; `…/:templateId/edit` edits a stored one. */
export function OnboardingTemplateBuilderPage() {
  const { templateId } = useParams();
  return <IntakeBuilder key={templateId ?? "new"} templateId={templateId ?? ""} />;
}

function IntakeBuilder({ templateId }: { templateId: string }) {
  const isNew = !templateId;
  const navigate = useNavigate();
  const online = useOnline();
  const [detail, setDetail] = useState<OnboardingFormTemplateDetail | null>(
    null,
  );
  const [start] = useState(() => (isNew ? startingDrafts() : []));
  const [drafts, setDrafts] = useState<FieldDraft[]>(start);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(start[0]?.id ?? null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(() => JSON.stringify(start));

  const load = useCallback(() => {
    if (!templateId) return;
    setLoadError(null);
    setDetail(null);
    void apiClient
      .getOnboardingFormTemplate(templateId)
      .then((loaded) => {
        setDetail(loaded);
        const latest =
          sortedVersions(loaded).find((v) => v.id === loaded.latestVersionId) ??
          sortedVersions(loaded).at(-1);
        const nextDrafts = draftsFromFields(latest?.fields ?? []);
        setDrafts(nextDrafts);
        setSaved(JSON.stringify(nextDrafts));
        setSelectedId(nextDrafts[0]?.id ?? null);
      })
      .catch((err: unknown) =>
        setLoadError(err),
      );
  }, [templateId]);

  useEffect(() => load(), [load]);
  // A new form's message goes as soon as something is changed.
  useEffect(() => {
    if (isNew) setSaveError(null);
  }, [isNew, drafts, name]);

  const nextVersion = (detail?.latestVersionNumber ?? 0) + 1;
  const dupLabels = useMemo(() => duplicateLabels(drafts), [drafts]);
  const selectedIndex = drafts.findIndex((draft) => draft.id === selectedId);
  const selected = drafts[selectedIndex] ?? null;
  const builtPreview = useMemo(() => {
    const built = buildFields(
      drafts.map((d) =>
        d.label.trim() ? d : { ...d, label: d.label || "Untitled" },
      ),
    );
    return built.ok ? built.fields : null;
  }, [drafts]);

  function updateDraft(id: string, patch: Partial<FieldDraft>) {
    setDrafts((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function move(index: number, delta: number) {
    setDrafts((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      const tmp = next[index]!;
      next[index] = next[target]!;
      next[target] = tmp;
      return next;
    });
  }

  function select(id: string) {
    setSelectedId(id);
    setEditing(true);
  }

  function addQuestion() {
    const field = blankField();
    setDrafts((current) => [...current, field]);
    select(field.id);
  }

  async function saveVersion() {
    if (!detail) return;
    const built = buildFields(drafts);
    if (!built.ok) {
      setSaveError(built.error);
      return;
    }
    const latest =
      sortedVersions(detail).find((v) => v.id === detail.latestVersionId) ??
      sortedVersions(detail).at(-1);
    if (fieldsMatchLatest(drafts, latest?.fields ?? null)) {
      setSaveError("No changes to save.");
      return;
    }
    setActing(true);
    setSaveError(null);
    setMessage(null);
    try {
      const saved = await apiClient.createOnboardingFormTemplateVersion(
        detail.id,
        { fields: built.fields },
        createIdempotencyKey(),
      );
      setDetail(saved);
      const next =
        sortedVersions(saved).find((v) => v.id === saved.latestVersionId) ??
        sortedVersions(saved).at(-1);
      const nextDrafts = draftsFromFields(next?.fields ?? []);
      setDrafts(nextDrafts);
      setSaved(JSON.stringify(nextDrafts));
      setSelectedId((current) =>
        nextDrafts.some((d) => d.id === current)
          ? current
          : (nextDrafts[0]?.id ?? null),
      );
      setMessage(
        `Saved as v${saved.latestVersionNumber}. Clients already invited keep their version.`,
      );
    } catch (err) {
      setSaveError(errorText(err, "Could not save this version."));
    } finally {
      setActing(false);
    }
  }

  if (loadError) {
    return (
      <section className="page" data-testid="screen-TW-24">
        <LoadFailed error={loadError} noun="form" onRetry={load} screenId="TW-24" />
        <Link to="/templates/onboarding">Back to intake forms</Link>
      </section>
    );
  }

  if (!isNew && !detail) {
    return (
      <section className="page" data-testid="screen-TW-24">
        <LoadingBlock label="Loading form…" />
      </section>
    );
  }

  // FitBud's forms are read and copied, never edited (D-WEB-24).
  if (detail?.ownership === "global") {
    return <Navigate to={`/templates/onboarding/${detail.id}`} replace />;
  }

  // A new form holds nothing from the server, so it stays on screen offline.
  if (!online && !isNew) {
    return (
      <section className="page" data-testid="screen-TW-24">
        <ErrorState
          kind="network"
          screenId="TW-24"
          title="You're offline"
          message="Reconnect to edit this form."
        />
      </section>
    );
  }

  function labelProblem(draft: FieldDraft): string | null {
    if (!draft.label.trim()) return "Enter a label.";
    return dupLabels.includes(draft.label.trim().toLowerCase())
      ? "Another question uses this label."
      : null;
  }

  function removeQuestion(index: number) {
    const next = drafts.filter((_, at) => at !== index);
    setDrafts(next);
    setSelectedId(next[Math.max(0, index - 1)]?.id ?? null);
    setEditing(false);
  }

  function duplicateQuestion(index: number) {
    const copy = duplicateFieldDraft(drafts[index]!);
    setDrafts([...drafts.slice(0, index + 1), copy, ...drafts.slice(index + 1)]);
    select(copy.id);
  }

  const questions = (
    <>
      <header className="fb-list-h">
        <h2>Questions</h2>
        <p>A new client answers these once, before you set up their coaching.</p>
      </header>
      {drafts.length > 0 ? (
        <ul className="fb-rows" aria-label="Questions">
          {drafts.map((draft) => (
            <QuestionRow
              key={draft.id}
              icon={typeRowIcon(draft.type)}
              title={draft.label.trim() || "Untitled question"}
              sub={questionSubtitle(draft)}
              problem={labelProblem(draft)}
              end={draft.highlight ? <Pill tone="info">Flagged</Pill> : null}
              selected={draft.id === selectedId}
              onSelect={() => select(draft.id)}
            />
          ))}
        </ul>
      ) : null}
      <div className="fb-add">
        <Button variant="quiet" onClick={addQuestion}>
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add question
        </Button>
      </div>
    </>
  );

  const problem = selected ? labelProblem(selected) : null;
  const edited: EditedQuestion | null = selected
    ? {
        id: selected.id,
        title: `Question ${selectedIndex + 1} of ${drafts.length}`,
        kind: "Your question",
        removeLabel: "Delete",
        onRemove: () => removeQuestion(selectedIndex),
        body: (
          <>
            <FormField label="Question" error={problem}>
              {(id, describedBy) => (
                <input
                  id={id}
                  className="fb-input"
                  value={selected.label}
                  aria-invalid={problem !== null}
                  aria-describedby={describedBy}
                  onChange={(event) => updateDraft(selected.id, { label: event.target.value })}
                />
              )}
            </FormField>
            <FormField label="Answer type">
              {(id) => (
                <select
                  id={id}
                  className="fb-input"
                  value={selected.type}
                  onChange={(event) =>
                    updateDraft(
                      selected.id,
                      withFieldType(selected, event.target.value as FieldDraft["type"]),
                    )
                  }
                >
                  {BUILDER_FIELD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {answerWords(type)}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            {isChoiceType(selected.type) ? (
              <ChoicesEditor
                options={selected.options}
                note={
                  isDaysQuestion(selected) &&
                  daysTheAppMisses(selected.options.map((option) => option.label)).length > 0
                    ? "Name the choices Mon, Tue, Wed, Thu, Fri, Sat and Sun. The app shows those seven days for a training days question, and clients can't pick any other choice."
                    : null
                }
                onChange={(options) => updateDraft(selected.id, { options })}
              />
            ) : null}
            {selected.type === "number" ? (
              <FormField label="Unit" hint="(optional)">
                {(id) => (
                  <input
                    id={id}
                    className="fb-input"
                    value={selected.unit}
                    placeholder="kg"
                    onChange={(event) => updateDraft(selected.id, { unit: event.target.value })}
                  />
                )}
              </FormField>
            ) : null}
            <FormField label="Help text" hint="(optional)">
              {(id) => (
                <input
                  id={id}
                  className="fb-input"
                  value={selected.helpText}
                  placeholder="Shown under the question"
                  onChange={(event) => updateDraft(selected.id, { helpText: event.target.value })}
                />
              )}
            </FormField>
            {isTextType(selected.type) ? (
              <FormField label="Longest answer" hint="(letters, optional)">
                {(id) => (
                  <input
                    id={id}
                    className="fb-input"
                    inputMode="numeric"
                    value={selected.maxLength}
                    onChange={(event) =>
                      updateDraft(selected.id, { maxLength: event.target.value })
                    }
                  />
                )}
              </FormField>
            ) : null}
            <div className="fb-switches">
              <FormSwitch
                label="Required"
                checked={selected.required}
                onChange={(required) => updateDraft(selected.id, { required })}
              />
              <FormSwitch
                label="Flag for review"
                checked={selected.highlight}
                onChange={(highlight) => updateDraft(selected.id, { highlight })}
              />
            </div>
            <div className="fb-moves">
              <Button
                variant="quiet"
                size="sm"
                disabled={selectedIndex === 0}
                onClick={() => move(selectedIndex, -1)}
              >
                <ArrowUp className="ui-i" strokeWidth={1.75} aria-hidden />
                Up
              </Button>
              <Button
                variant="quiet"
                size="sm"
                disabled={selectedIndex === drafts.length - 1}
                onClick={() => move(selectedIndex, 1)}
              >
                <ArrowDown className="ui-i" strokeWidth={1.75} aria-hidden />
                Down
              </Button>
              <Button variant="quiet" size="sm" onClick={() => duplicateQuestion(selectedIndex)}>
                <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
                Duplicate
              </Button>
            </div>
          </>
        ),
      }
    : null;

  return (
    <FormBuilder
      testId="screen-TW-24"
      back={detail ? `/templates/onboarding/${detail.id}` : "/templates"}
      name={detail?.name ?? name}
      nextVersion={nextVersion}
      newForm={
        isNew
          ? {
              onName: setName,
              create: async (keyFor) => {
                const built = buildFields(drafts);
                if (!built.ok) {
                  setSaveError(built.error);
                  return null;
                }
                const body = { name: name.trim(), fields: built.fields };
                try {
                  const created = await apiClient.createOnboardingFormTemplate(body, keyFor(body));
                  return `/templates/onboarding/${created.id}`;
                } catch (err) {
                  setSaveError(errorText(err, "Couldn't save the form."));
                  return null;
                }
              },
            }
          : undefined
      }
      menu={
        detail
          ? [
              {
                id: "delete",
                label: "Delete",
                destructive: true,
                onSelect: () => setDeleting(true),
              },
            ]
          : undefined
      }
      count={drafts.length}
      dirty={name !== "" || JSON.stringify(drafts) !== saved}
      saving={acting}
      onSave={() => void saveVersion()}
      message={message}
      error={saveError}
      questions={questions}
      edited={edited}
      editing={editing}
      onStopEditing={() => setEditing(false)}
      preview={
        <PhonePreview
          kind="onboarding"
          fields={builtPreview}
          pickedIds={selected ? [selected.id] : undefined}
        />
      }
    >
      {deleting && detail ? (
        <DeleteTemplateModal
          kind="onboarding"
          id={detail.id}
          name={detail.name}
          onClose={() => setDeleting(false)}
          onDeleted={() => navigate("/templates", { replace: true })}
        />
      ) : null}
    </FormBuilder>
  );
}
