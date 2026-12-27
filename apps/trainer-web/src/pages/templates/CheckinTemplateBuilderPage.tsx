import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import type { CheckinFormTemplateDetail } from "@fitbud/contracts";
import { ArrowDown, ArrowUp, Copy, Plus } from "lucide-react";
import {
  ChoicesEditor,
  FormBuilder,
  FormField,
  FormSwitch,
  QuestionRow,
  type EditedQuestion,
} from "../../components/form-builder/FormBuilder";
import { Button, Pill } from "../../components/ui";
import {
  ErrorState,
  LoadingBlock,
} from "../../components/StatePanels";
import { useOnline } from "../../hooks/useOnline";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import {
  addedStandardKeys,
  addStandardKeys,
  blankCheckinField,
  buildCheckinFields,
  CHECKIN_FIELD_TYPES,
  checkinDraftSections,
  draftsFromCheckinFields,
  duplicateCheckinFieldDraft,
  measurementTypeOptions,
  moveCustomDraft,
  moveStandardGroup,
  normalizeCheckinDraftOrder,
  ownQuestionFeedsChart,
  setStandardGroupKeys,
  standardKeyCopy,
  STANDARD_CHECKIN_GROUPS,
  STANDARD_KEY_PICKER_COPY,
  updateStandardGroup,
  type CheckinFieldDraft,
  type StandardCheckinGroup,
  type StandardCheckinGroupId,
} from "./checkinBuilder";
import { CheckinMeasurePicker } from "./CheckinMeasurePicker";
import { standardRowIcon, typeRowIcon } from "./checkinIcons";
import { FormPhonePreview } from "./FormPhonePreview";
import { answerWords } from "./formWords";
import { DeleteTemplateModal } from "./DeleteTemplateModal";
import { errorText } from "./shared";
import "./CheckinTemplateBuilderPage.css";

function sortedVersions(detail: CheckinFormTemplateDetail) {
  return [...detail.versions].sort((a, b) => a.version - b.version);
}

function duplicateCheckinLabels(drafts: CheckinFieldDraft[]): string[] {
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

function requiredText(required: boolean): string {
  return required ? "Required" : "Optional";
}

function standardSubtitle(
  group: StandardCheckinGroup,
  drafts: CheckinFieldDraft[],
): string {
  const required = requiredText(drafts.some((draft) => draft.required));
  if (group.keys.length > 1) {
    const picked = drafts
      .map((draft) =>
        (STANDARD_KEY_PICKER_COPY[draft.key!]?.label ?? draft.label).toLowerCase(),
      )
      .join(", ");
    const words = picked.charAt(0).toUpperCase() + picked.slice(1);
    return group.id === "body" ? `${words} · cm · ${required}` : `${words} · ${required}`;
  }
  return `${group.kind} · ${required}`;
}

function ownSubtitle(draft: CheckinFieldDraft): string {
  return `${answerWords(draft.type)} · ${requiredText(draft.required)}`;
}

type Row =
  | {
      kind: "standard";
      id: string;
      group: StandardCheckinGroup;
      drafts: CheckinFieldDraft[];
    }
  | { kind: "own"; id: string; draft: CheckinFieldDraft };

function rowTitle(row: Row): string {
  return row.kind === "standard" ? row.group.title : row.draft.label.trim() || "Untitled question";
}

function rowSubtitle(row: Row): string {
  return row.kind === "standard"
    ? standardSubtitle(row.group, row.drafts)
    : ownSubtitle(row.draft);
}

function rowDraftIds(row: Row): string[] {
  return row.kind === "standard" ? row.drafts.map((draft) => draft.id) : [row.draft.id];
}

type PickerState =
  | null
  | { mode: "add" }
  | { mode: "edit"; groupId: StandardCheckinGroupId };

/** What a new form starts with: the two questions every check-in tends to ask. */
function startingDrafts(): CheckinFieldDraft[] {
  return normalizeCheckinDraftOrder(
    draftsFromCheckinFields([
      {
        id: crypto.randomUUID(),
        type: "measurement",
        label: "Body weight",
        required: true,
        measurementType: "body_weight_kg",
      },
      {
        id: crypto.randomUUID(),
        type: "scale_1_5",
        label: "Energy",
        required: true,
        lowLabel: "Very low",
        highLabel: "Very high",
      },
    ]),
  );
}

/** `…/checkins/new` starts a form; `…/:templateId/edit` edits a stored one. */
export function CheckinTemplateBuilderPage() {
  const { templateId } = useParams();
  return <CheckinBuilder key={templateId ?? "new"} templateId={templateId ?? ""} />;
}

function CheckinBuilder({ templateId }: { templateId: string }) {
  const isNew = !templateId;
  const navigate = useNavigate();
  const online = useOnline();
  const idBase = useId();
  const [detail, setDetail] = useState<CheckinFormTemplateDetail | null>(null);
  const [start] = useState(() => (isNew ? startingDrafts() : []));
  const [drafts, setDrafts] = useState<CheckinFieldDraft[]>(start);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [picker, setPicker] = useState<PickerState>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(() => JSON.stringify(start));

  const load = useCallback(() => {
    if (!templateId) return;
    setLoadError(null);
    setDetail(null);
    void apiClient
      .getCheckinFormTemplate(templateId)
      .then((loaded) => {
        setDetail(loaded);
        const latest =
          sortedVersions(loaded).find((v) => v.id === loaded.latestVersionId) ??
          sortedVersions(loaded).at(-1);
        const next = normalizeCheckinDraftOrder(draftsFromCheckinFields(latest?.fields ?? []));
        setDrafts(next);
        setSaved(JSON.stringify(next));
      })
      .catch((err: unknown) =>
        setLoadError(errorText(err, "Could not load this check-in form.")),
      );
  }, [templateId]);

  useEffect(() => load(), [load]);
  // A new form's message goes as soon as something is changed.
  useEffect(() => {
    if (isNew) setSaveError(null);
  }, [isNew, drafts, name]);

  const nextVersion = (detail?.latestVersionNumber ?? 0) + 1;
  const sections = useMemo(() => checkinDraftSections(drafts), [drafts]);
  const rows = useMemo<Row[]>(
    () => [
      ...sections.standard.map(
        (entry): Row => ({
          kind: "standard",
          id: `std:${entry.group.id}`,
          group: entry.group,
          drafts: entry.drafts,
        }),
      ),
      ...sections.custom.map((draft): Row => ({ kind: "own", id: `own:${draft.id}`, draft })),
    ],
    [sections],
  );
  const activeIndex = Math.max(
    0,
    rows.findIndex((row) => row.id === selectedId),
  );
  const active = rows[activeIndex] ?? null;
  const allAdded = addedStandardKeys(drafts).length >= STANDARD_CHECKIN_GROUPS.flatMap((g) => g.keys).length;
  const dupLabels = useMemo(() => duplicateCheckinLabels(drafts), [drafts]);
  const previewFields = useMemo(() => {
    const built = buildCheckinFields(
      drafts.map((d) =>
        d.label.trim() ? d : { ...d, label: d.label || "Untitled" },
      ),
    );
    return built.ok ? built.fields : [];
  }, [drafts]);

  function updateDraft(id: string, patch: Partial<CheckinFieldDraft>) {
    setDrafts((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function select(id: string) {
    setSelectedId(id);
    setEditing(true);
  }

  function addOwnQuestion() {
    const draft = blankCheckinField();
    setDrafts((current) => normalizeCheckinDraftOrder([...current, draft]));
    select(`own:${draft.id}`);
  }

  async function saveVersion() {
    if (!detail) return;
    const built = buildCheckinFields(drafts);
    if (!built.ok) {
      setSaveError(built.error);
      return;
    }
    setActing(true);
    setSaveError(null);
    setMessage(null);
    try {
      const saved = await apiClient.createCheckinFormTemplateVersion(
        detail.id,
        { fields: built.fields },
        createIdempotencyKey(),
      );
      setDetail(saved);
      const next =
        sortedVersions(saved).find((v) => v.id === saved.latestVersionId) ??
        sortedVersions(saved).at(-1);
      const nextDrafts = normalizeCheckinDraftOrder(draftsFromCheckinFields(next?.fields ?? []));
      setDrafts(nextDrafts);
      setSaved(JSON.stringify(nextDrafts));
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
      <section className="page" data-testid="screen-TW-25">
        <ErrorState message={loadError} onRetry={load} screenId="TW-25" />
        <Link to="/templates/checkins">Back to check-in forms</Link>
      </section>
    );
  }

  if (!isNew && !detail) {
    return (
      <section className="page" data-testid="screen-TW-25">
        <LoadingBlock label="Loading form…" />
      </section>
    );
  }

  // FitBud's forms are read and copied, never edited (D-WEB-24).
  if (detail?.ownership === "global") {
    return <Navigate to={`/templates/checkins/${detail.id}`} replace />;
  }

  // A new form holds nothing from the server, so it stays on screen offline.
  if (!online && !isNew) {
    return (
      <section className="page" data-testid="screen-TW-25">
        <ErrorState
          kind="network"
          screenId="TW-25"
          title="You're offline"
          message="Reconnect to edit this form."
        />
      </section>
    );
  }

  const total = rows.length;
  const standardRows = rows.filter((row) => row.kind === "standard");
  const ownRows = rows.filter((row) => row.kind === "own");

  function labelProblem(draft: CheckinFieldDraft): string | null {
    if (!draft.label.trim()) return "Enter a label.";
    return dupLabels.includes(draft.label.trim().toLowerCase())
      ? "Another question uses this label."
      : null;
  }

  function renderRow(row: Row) {
    return (
      <QuestionRow
        key={row.id}
        testId={
          row.kind === "standard"
            ? `standard-question-${row.group.id}`
            : `own-question-${row.draft.id}`
        }
        icon={
          row.kind === "standard"
            ? standardRowIcon(row.group.keys[0]!)
            : typeRowIcon(row.draft.type)
        }
        title={rowTitle(row)}
        sub={rowSubtitle(row)}
        problem={row.kind === "own" ? labelProblem(row.draft) : null}
        end={
          row.kind === "own" && ownQuestionFeedsChart(row.draft) ? (
            <Pill tone="done">Charted</Pill>
          ) : null
        }
        selected={active?.id === row.id}
        onSelect={() => select(row.id)}
      />
    );
  }

  const questionList = (
    <>
      <header className="fb-list-h">
        <h2>Standard questions</h2>
        <p>Wording is fixed. Ratings and measurements chart in Progress.</p>
      </header>
      {standardRows.length > 0 ? (
        <ul className="fb-rows" aria-label="Standard questions">
          {standardRows.map(renderRow)}
        </ul>
      ) : null}
      {!allAdded ? (
        <div className="fb-add">
          <Button variant="quiet" onClick={() => setPicker({ mode: "add" })}>
            <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
            Add standard measure
          </Button>
        </div>
      ) : null}
      <header className="fb-list-h">
        <h2>Your questions</h2>
        <p>Shown in check-in review.</p>
      </header>
      {ownRows.length > 0 ? (
        <ul className="fb-rows" aria-label="Your own questions">
          {ownRows.map(renderRow)}
        </ul>
      ) : null}
      <div className="fb-add">
        <Button variant="quiet" onClick={addOwnQuestion}>
          <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
          Add your own question
        </Button>
      </div>
    </>
  );

  function renderMoves(index: number, count: number, move: (delta: -1 | 1) => void, more?: ReactNode) {
    return (
      <div className="fb-moves">
        <Button variant="quiet" size="sm" disabled={index === 0} onClick={() => move(-1)}>
          <ArrowUp className="ui-i" strokeWidth={1.75} aria-hidden />
          Up
        </Button>
        <Button variant="quiet" size="sm" disabled={index === count - 1} onClick={() => move(1)}>
          <ArrowDown className="ui-i" strokeWidth={1.75} aria-hidden />
          Down
        </Button>
        {more}
      </div>
    );
  }

  function renderStandardCard(row: Extract<Row, { kind: "standard" }>) {
    const { group, drafts: groupDrafts } = row;
    const first = groupDrafts[0]!;
    const groupId: StandardCheckinGroupId = group.id;
    const pickId = `${idBase}-std-${group.id}-pick`;
    const pickerTitle = group.id === "photos" ? "Photos to collect" : "Measurements to collect";
    const standardIndex = sections.standard.findIndex((entry) => entry.group.id === group.id);
    return (
      <>
        <FormField label="Question" help="Wording is fixed for standard questions.">
          {(id, describedBy) => (
            <input
              id={id}
              className="fb-input"
              value={group.title}
              readOnly
              disabled
              aria-describedby={describedBy}
            />
          )}
        </FormField>
        {group.keys.length > 1 ? (
          <div className="fb-field">
            <span className="fb-lbl" id={pickId}>
              {pickerTitle}
            </span>
            <button
              type="button"
              className="ck-picker-trigger"
              aria-labelledby={pickId}
              aria-haspopup="dialog"
              onClick={() => setPicker({ mode: "edit", groupId })}
            >
              <span className="ck-chips">
                {groupDrafts.map((draft) => (
                  <span key={draft.id} className="ck-chip">
                    {standardKeyCopy(draft.key!).label}
                  </span>
                ))}
              </span>
              <span className="ck-picker-change">Change</span>
            </button>
            <span className="fb-help">
              Clients see only the ones you pick.
              {group.id === "body" ? " Saved and charted in cm." : ""}
            </span>
          </div>
        ) : null}
        <FormField label="Tip for the client">
          {(id) => (
            <input
              id={id}
              className="fb-input"
              value={first.helpText}
              onChange={(event) =>
                setDrafts((current) =>
                  updateStandardGroup(current, groupId, { helpText: event.target.value }),
                )
              }
            />
          )}
        </FormField>
        <div className="fb-switches">
          <FormSwitch
            label="Required"
            checked={first.required}
            onChange={(required) =>
              setDrafts((current) => updateStandardGroup(current, groupId, { required }))
            }
          />
        </div>
        {group.id === "body" ? (
          <p className="fb-help">
            Each value saves as a measurement and charts in Progress › Body. Need something we
            don&apos;t list? Add it as your own question; it shows in review but isn&apos;t
            charted.
          </p>
        ) : null}
        {renderMoves(standardIndex, sections.standard.length, (delta) =>
          setDrafts((current) => moveStandardGroup(current, groupId, delta)),
        )}
      </>
    );
  }

  function renderOwnCard(row: Extract<Row, { kind: "own" }>) {
    const draft = row.draft;
    const ownIndex = sections.custom.findIndex((entry) => entry.id === draft.id);
    const problem = labelProblem(draft);
    return (
      <>
        <FormField label="Question" error={problem}>
          {(id, describedBy) => (
            <input
              id={id}
              className="fb-input"
              value={draft.label}
              aria-invalid={problem !== null}
              aria-describedby={describedBy}
              onChange={(event) => updateDraft(draft.id, { label: event.target.value })}
            />
          )}
        </FormField>
        <FormField label="Answer type">
          {(id) => (
            <select
              id={id}
              className="fb-input"
              value={draft.type}
              onChange={(event) =>
                updateDraft(draft.id, {
                  type: event.target.value as CheckinFieldDraft["type"],
                })
              }
            >
              {CHECKIN_FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {answerWords(type)}
                </option>
              ))}
            </select>
          )}
        </FormField>
        {draft.type === "scale_1_5" ? (
          <div className="fb-pair">
            <FormField label="Label for 1">
              {(id) => (
                <input
                  id={id}
                  className="fb-input"
                  value={draft.lowLabel}
                  onChange={(event) => updateDraft(draft.id, { lowLabel: event.target.value })}
                />
              )}
            </FormField>
            <FormField label="Label for 5">
              {(id) => (
                <input
                  id={id}
                  className="fb-input"
                  value={draft.highLabel}
                  onChange={(event) => updateDraft(draft.id, { highLabel: event.target.value })}
                />
              )}
            </FormField>
          </div>
        ) : null}
        {draft.type === "measurement" ? (
          <>
            <FormField label="Metric">
              {(id) => (
                <select
                  id={id}
                  className="fb-input"
                  value={draft.measurementType}
                  onChange={(event) =>
                    updateDraft(draft.id, {
                      measurementType: event.target.value as CheckinFieldDraft["measurementType"],
                    })
                  }
                >
                  {measurementTypeOptions(draft.measurementType).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            {draft.measurementType === "other" ? (
              <FormField label="Unit">
                {(id) => (
                  <input
                    id={id}
                    className="fb-input"
                    value={draft.unit}
                    onChange={(event) => updateDraft(draft.id, { unit: event.target.value })}
                  />
                )}
              </FormField>
            ) : null}
          </>
        ) : null}
        {draft.type === "photo_intent" ? (
          <FormField label="Photo slot">
            {(id) => (
              <select
                id={id}
                className="fb-input"
                value={draft.photoSlot}
                onChange={(event) =>
                  updateDraft(draft.id, {
                    photoSlot: event.target.value as CheckinFieldDraft["photoSlot"],
                  })
                }
              >
                <option value="front">Front</option>
                <option value="side">Side</option>
                <option value="back">Back</option>
                <option value="any">Any</option>
              </select>
            )}
          </FormField>
        ) : null}
        {draft.type === "single_choice" || draft.type === "multiple_choice" ? (
          <ChoicesEditor
            options={draft.options}
            onChange={(options) => updateDraft(draft.id, { options })}
          />
        ) : null}
        <FormField label="Help text" hint="(optional)">
          {(id) => (
            <input
              id={id}
              className="fb-input"
              value={draft.helpText}
              placeholder="Shown under the question"
              onChange={(event) => updateDraft(draft.id, { helpText: event.target.value })}
            />
          )}
        </FormField>
        <div className="fb-switches">
          <FormSwitch
            label="Required"
            checked={draft.required}
            onChange={(required) => updateDraft(draft.id, { required })}
          />
        </div>
        {renderMoves(
          ownIndex,
          sections.custom.length,
          (delta) => setDrafts((current) => moveCustomDraft(current, draft.id, delta)),
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              const copy = duplicateCheckinFieldDraft(draft);
              setDrafts((current) => {
                const at = current.findIndex((entry) => entry.id === draft.id);
                const next = [...current];
                next.splice(at + 1, 0, copy);
                return next;
              });
              select(`own:${copy.id}`);
            }}
          >
            <Copy className="ui-i" strokeWidth={1.75} aria-hidden />
            Duplicate
          </Button>,
        )}
      </>
    );
  }

  function removeActive() {
    if (!active) return;
    if (active.kind === "standard") {
      const groupId = active.group.id;
      setDrafts((current) => setStandardGroupKeys(current, groupId, []));
    } else {
      const id = active.draft.id;
      setDrafts((current) => current.filter((row) => row.id !== id));
    }
    setSelectedId(null);
    setEditing(false);
  }

  const edited: EditedQuestion | null = active
    ? {
        id: active.id,
        title: `Question ${activeIndex + 1} of ${total}`,
        kind:
          active.kind === "standard"
            ? active.group.charted
              ? "Standard · charted"
              : "Standard"
            : ownQuestionFeedsChart(active.draft)
              ? "Your question · charted"
              : "Your question",
        removeLabel: active.kind === "standard" ? "Remove" : "Delete",
        onRemove: removeActive,
        body: active.kind === "standard" ? renderStandardCard(active) : renderOwnCard(active),
      }
    : null;

  return (
    <FormBuilder
      testId="screen-TW-25"
      back={detail ? `/templates/checkins/${detail.id}` : "/templates"}
      name={detail?.name ?? name}
      nextVersion={nextVersion}
      newForm={
        isNew
          ? {
              onName: setName,
              create: async (keyFor) => {
                const built = buildCheckinFields(drafts);
                if (!built.ok) {
                  setSaveError(built.error);
                  return null;
                }
                const body = { name: name.trim(), fields: built.fields };
                try {
                  const created = await apiClient.createCheckinFormTemplate(body, keyFor(body));
                  return `/templates/checkins/${created.id}`;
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
      count={total}
      dirty={name !== "" || JSON.stringify(drafts) !== saved}
      saving={acting}
      onSave={() => void saveVersion()}
      message={message}
      error={saveError}
      questions={questionList}
      edited={edited}
      editing={editing}
      onStopEditing={() => setEditing(false)}
      preview={
        <FormPhonePreview
          fields={previewFields}
          title={detail?.name ?? (name.trim() || "New form")}
          activeIds={active ? rowDraftIds(active) : undefined}
        />
      }
    >
      {deleting && detail ? (
        <DeleteTemplateModal
          kind="checkin"
          id={detail.id}
          name={detail.name}
          onClose={() => setDeleting(false)}
          onDeleted={() => navigate("/templates", { replace: true })}
        />
      ) : null}
      {picker?.mode === "add" ? (
        <CheckinMeasurePicker
          mode="add"
          added={addedStandardKeys(drafts)}
          onCancel={() => setPicker(null)}
          onConfirm={(keys) => {
            setDrafts((current) => addStandardKeys(current, keys));
            const first = STANDARD_CHECKIN_GROUPS.find((group) =>
              group.keys.some((key) => keys.includes(key)),
            );
            if (first) select(`std:${first.id}`);
            setPicker(null);
          }}
        />
      ) : null}
      {picker?.mode === "edit" ? (
        <CheckinMeasurePicker
          mode="edit"
          groupId={picker.groupId}
          selected={drafts.flatMap((draft) =>
            draft.key &&
            STANDARD_CHECKIN_GROUPS.find((group) => group.id === picker.groupId)!.keys.includes(
              draft.key,
            )
              ? [draft.key]
              : [],
          )}
          onCancel={() => setPicker(null)}
          onConfirm={(keys) => {
            const groupId = picker.groupId;
            setDrafts((current) => setStandardGroupKeys(current, groupId, keys));
            setPicker(null);
          }}
        />
      ) : null}
    </FormBuilder>
  );
}
