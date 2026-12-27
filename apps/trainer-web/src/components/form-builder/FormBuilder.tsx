import { useId, useRef, useState, type ReactNode } from "react";
import { Eye, Pencil, Plus, Trash2, X, type LucideIcon } from "lucide-react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { inertWhen } from "../../lib/inertWhen";
import { BackToTemplates } from "../../pages/templates/BackToTemplates";
import { BackLink } from "../BackLink";
import { OverflowMenu, type OverflowMenuItem } from "../OverflowMenu";
import { Button, Pill, SidePanel, Toggle } from "../ui";
import { SaveNewModal } from "./SaveNewModal";
import { LeaveDialog } from "../LeaveDialog";
import { useLeaveGuard } from "./useLeaveGuard";
import { useNewTemplate } from "./useNewTemplate";
import "../phone/phone-preview.css";
import "./form-builder.css";

/** The question being edited: its place, its fields and what can be done with it. */
export type EditedQuestion = {
  id: string;
  /** "Question 3 of 19" */
  title: string;
  /** "Your question · charted" */
  kind: string;
  removeLabel: "Remove" | "Delete";
  onRemove: () => void;
  body: ReactNode;
};

/**
 * One page to edit a check-in or intake form (D-WEB-26): the questions, the one being
 * edited beside them, and the client's phone. The page scrolls as a whole. Below 1280
 * the phone opens in a panel; below 1024 the question does too.
 */
export function FormBuilder({
  testId,
  back,
  name,
  nextVersion,
  count,
  dirty,
  saving,
  onSave,
  message,
  error,
  questions,
  edited,
  editing,
  onStopEditing,
  preview,
  newForm,
  menu,
  children,
}: {
  testId: string;
  /** The stored form's page. */
  back: string;
  name: string;
  nextVersion: number;
  count: number;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  message: string | null;
  error: string | null;
  questions: ReactNode;
  edited: EditedQuestion | null;
  /** A question was picked: on a small screen its fields are open. */
  editing: boolean;
  onStopEditing: () => void;
  preview: ReactNode;
  /** A form not stored yet: it gets a name here, and its way back is the Templates list. */
  newForm?: {
    onName: (name: string) => void;
    /** Stores it and answers with its address, or null when it is not ready. */
    create: (keyFor: (body: unknown) => string) => Promise<string | null>;
  };
  /** Behind the ⋯ button in the header. */
  menu?: OverflowMenuItem[];
  children?: ReactNode;
}) {
  const narrow = useMediaQuery("(max-width: 1279px)");
  const small = useMediaQuery("(max-width: 1023px)");
  const [previewOpen, setPreviewOpen] = useState(false);
  // A new form asks its own question on the way out.
  const guard = useLeaveGuard(dirty && !newForm);
  const nameInput = useRef<HTMLInputElement>(null);
  const [nameAsked, setNameAsked] = useState(false);
  const creation = useNewTemplate({
    dirty: dirty && Boolean(newForm),
    store: async (keyFor) => {
      if (!newForm) return null;
      if (!name.trim()) {
        setNameAsked(true);
        nameInput.current?.focus();
        return null;
      }
      return newForm.create(keyFor);
    },
  });
  const nameMissing = nameAsked && !name.trim();

  const remove = edited ? (
    <Button variant="quiet" size="sm" onClick={edited.onRemove}>
      <Trash2 className="ui-i" strokeWidth={1.75} aria-hidden />
      {edited.removeLabel}
    </Button>
  ) : null;

  return (
    <section className={narrow ? "page fb" : "page fb has-phone"} data-testid={testId}>
      {newForm ? (
        <BackToTemplates />
      ) : (
        <BackLink to={back}>Back to the form</BackLink>
      )}
      <header className="fb-head">
        <div className="fb-head-main">
          <div className="fb-title">
            {newForm ? (
              <>
                <h1 className="sr-only">New form</h1>
                <input
                  ref={nameInput}
                  className="fb-name"
                  value={name}
                  readOnly={creation.saving}
                  maxLength={120}
                  autoFocus
                  autoComplete="off"
                  aria-label="Form name"
                  aria-invalid={nameMissing || undefined}
                  aria-describedby={nameMissing ? "fb-name-problem" : undefined}
                  placeholder="Name this form"
                  onChange={(event) => newForm.onName(event.target.value)}
                />
              </>
            ) : (
              <>
                <h1>{name}</h1>
                <span data-testid="builder-version-pill">
                  <Pill
                    tone="neutral"
                    icon={<Pencil className="ui-i" strokeWidth={1.75} aria-hidden />}
                  >
                    {`Draft · v${nextVersion}`}
                  </Pill>
                </span>
              </>
            )}
          </div>
          {nameMissing ? (
            <p className="fb-error" id="fb-name-problem" role="alert">
              Give it a name first.
            </p>
          ) : null}
          <p>
            {count} {count === 1 ? "question" : "questions"} ·{" "}
            <span role="status">
              {newForm
                ? creation.saving
                  ? "Saving…"
                  : "Not saved yet"
                : dirty
                  ? "Unsaved changes"
                  : "No unsaved changes"}
            </span>
          </p>
        </div>
        <div className="fb-actions">
          {newForm ? (
            <Button variant="secondary" onClick={creation.discard}>
              Discard
            </Button>
          ) : null}
          {narrow ? (
            <Button variant="secondary" onClick={() => setPreviewOpen(true)}>
              <Eye className="ui-i" strokeWidth={1.75} aria-hidden />
              Preview
            </Button>
          ) : null}
          {newForm ? (
            <Button
              variant="primary"
              disabled={creation.saving}
              onClick={() => void creation.save()}
            >
              Save form
            </Button>
          ) : (
            <Button variant="primary" disabled={!dirty || saving} onClick={onSave}>
              {saving ? "Saving…" : "Save version"}
            </Button>
          )}
          {menu ? <OverflowMenu label="More actions" items={menu} /> : null}
        </div>
      </header>

      {message ? (
        <p className="form-success" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      {/* What is on its way to the server stays as sent: a change made now would be lost. */}
      <div className="fb-cols" {...inertWhen(saving || creation.saving)}>
        <div className="fb-list" data-testid="form-questions">
          {questions}
        </div>
        {small ? null : (
          <section
            className="fb-card"
            aria-label="Question details"
            data-testid="form-question-card"
          >
            {edited ? (
              <>
                <header className="fb-card-h">
                  <div>
                    <h2>{edited.title}</h2>
                    <p>{edited.kind}</p>
                  </div>
                  {remove}
                </header>
                <div className="fb-fields" key={edited.id}>
                  {edited.body}
                </div>
              </>
            ) : (
              <p className="fb-empty">Add a question to start.</p>
            )}
          </section>
        )}
        {narrow ? null : (
          <aside className="phone-col" aria-label="Preview">
            {preview}
          </aside>
        )}
      </div>

      <SidePanel
        open={small && editing && edited !== null}
        onClose={onStopEditing}
        title={edited?.title ?? ""}
        sub={edited?.kind}
        footer={
          <>
            {remove}
            <Button variant="primary" onClick={onStopEditing}>
              Done
            </Button>
          </>
        }
      >
        <div className="fb-fields" key={edited?.id}>
          {edited?.body}
        </div>
      </SidePanel>
      <SidePanel
        open={narrow && previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Preview"
        sub="As a client sees it"
      >
        {preview}
      </SidePanel>
      <LeaveDialog guard={guard}>Your changes to {name} are not saved yet.</LeaveDialog>
      {newForm ? <SaveNewModal flow={creation} noun="form" /> : null}
      {children}
    </section>
  );
}

/** One question in the list. A problem replaces its answer line. */
export function QuestionRow({
  icon: Icon,
  title,
  sub,
  problem,
  end,
  selected,
  onSelect,
  testId,
}: {
  icon: LucideIcon;
  title: string;
  sub: string;
  problem?: string | null;
  end?: ReactNode;
  selected: boolean;
  onSelect: () => void;
  testId?: string;
}) {
  return (
    <li className={selected ? "fb-row is-selected" : "fb-row"} data-testid={testId}>
      <button type="button" aria-current={selected ? "true" : undefined} onClick={onSelect}>
        <span className="fb-tile" aria-hidden>
          <Icon className="ui-i" strokeWidth={1.75} />
        </span>
        <span className="fb-row-tx">
          <b>{title}</b>
          <span className={problem ? "is-problem" : undefined}>{problem ?? sub}</span>
        </span>
        {end}
      </button>
    </li>
  );
}

export function FormField({
  label,
  hint,
  help,
  error,
  children,
}: {
  label: string;
  /** Beside the label: "(optional)". */
  hint?: string;
  help?: ReactNode;
  error?: string | null;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const described = error || help ? `${id}-d` : undefined;
  return (
    <div className="fb-field">
      <label htmlFor={id}>
        {label}
        {hint ? <span> {hint}</span> : null}
      </label>
      {children(id, described)}
      {error ? (
        <span id={described} className="fb-error">
          {error}
        </span>
      ) : help ? (
        <span id={described} className="fb-help">
          {help}
        </span>
      ) : null}
    </div>
  );
}

export function FormSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="fb-switch">
      <Toggle checked={checked} labelledBy={id} onChange={onChange} />
      <span id={id}>{label}</span>
    </div>
  );
}

const MAX_CHOICES = 50;

/** The answers a client picks from: two or more. */
export function ChoicesEditor({
  options,
  note,
  onChange,
}: {
  options: Array<{ id: string; label: string }>;
  /** Something wrong with these choices, in words the trainer can act on. */
  note?: string | null;
  onChange: (options: Array<{ id: string; label: string }>) => void;
}) {
  const filled = options.filter((option) => option.label.trim()).length;
  return (
    <fieldset className="fb-choices">
      <legend>Choices</legend>
      {options.map((option, index) => (
        <div key={option.id}>
          <input
            className="fb-input"
            value={option.label}
            maxLength={200}
            aria-label={`Choice ${index + 1}`}
            placeholder={`Option ${index + 1}`}
            onChange={(event) =>
              onChange(
                options.map((row) =>
                  row.id === option.id ? { ...row, label: event.target.value } : row,
                ),
              )
            }
          />
          <Button
            variant="secondary"
            icon
            disabled={options.length <= 2}
            aria-label={`Remove choice ${index + 1}`}
            onClick={() => onChange(options.filter((row) => row.id !== option.id))}
          >
            <X className="ui-i" strokeWidth={1.75} aria-hidden />
          </Button>
        </div>
      ))}
      {filled < 2 ? (
        <p className="fb-error">A choice question needs at least 2 options.</p>
      ) : note ? (
        <p className="fb-error" role="status">
          {note}
        </p>
      ) : null}
      <Button
        variant="quiet"
        size="sm"
        disabled={options.length >= MAX_CHOICES}
        onClick={() => onChange([...options, { id: crypto.randomUUID(), label: "" }])}
      >
        <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
        Add choice
      </Button>
    </fieldset>
  );
}
