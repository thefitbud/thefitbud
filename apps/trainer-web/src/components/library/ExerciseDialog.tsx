import { useEffect, useRef, useState } from "react";
import { ChevronRight, MessageSquareText, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { ExerciseDifficulty, ExerciseLibraryItem } from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { apiClient } from "../../lib/api";
import { errorText } from "../../pages/templates/shared";
import { useDebounced } from "../../pages/templates/useCursorPage";
import {
  Button,
  Chip,
  Field,
  LibraryThumb,
  Modal,
  ModalCancel,
  Pill,
  Seg,
  TextArea,
  TextInput,
  useModalLeave,
} from "../ui";
import { exerciseDetailPath } from "./ExerciseDetailBody";
import {
  COMMON_EQUIPMENT,
  EQUIPMENT,
  MAX_CHOICES,
  MORE_EQUIPMENT,
  MUSCLE_GROUPS,
  MUSCLES,
  equipmentLabel,
  muscleLabel,
} from "./exerciseOptions";
import "./library-dialogs.css";

const NAME_MAX = 120;
const HOW_MAX = 2000;

const LEVELS: Array<{ value: ExerciseDifficulty | "any"; label: string }> = [
  { value: "any", label: "Any" },
  { value: "beginner", label: labelFor("exercise_difficulty", "beginner") },
  { value: "intermediate", label: labelFor("exercise_difficulty", "intermediate") },
  { value: "advanced", label: labelFor("exercise_difficulty", "advanced") },
];

type Draft = {
  name: string;
  main: string[];
  also: string[];
  equipment: string[];
  level: ExerciseDifficulty | "any";
  how: string;
};

function draftOf(item: ExerciseLibraryItem | null, name: string): Draft {
  return {
    name: item?.name ?? name,
    main: item?.primaryMuscles ?? [],
    also: item?.secondaryMuscles ?? [],
    equipment: item?.equipment ?? [],
    level: item?.difficulty ?? "any",
    how: item?.instructions ?? "",
  };
}

const toggled = (list: string[], value: string) =>
  list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];

/** New exercise and Edit exercise: the form, and beside it what it will look like. */
export function ExerciseDialog({
  item = null,
  initialName = "",
  onClose,
  onSaved,
}: {
  /** The trainer's own exercise to edit; none for a new one. */
  item?: ExerciseLibraryItem | null;
  initialName?: string;
  onClose: () => void;
  onSaved: (saved: ExerciseLibraryItem) => void;
}) {
  const [start] = useState(() => draftOf(item, initialName));
  const [draft, setDraft] = useState(start);
  const [alsoOpen, setAlsoOpen] = useState(start.also.length > 0);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const toggle = (list: "main" | "also" | "equipment", value: string) =>
    setDraft((current) => ({
      ...current,
      [list]: toggled(current[list], value),
      // A main muscle isn't also a helping one.
      ...(list === "main" ? { also: current.also.filter((entry) => entry !== value) } : {}),
    }));

  async function save() {
    const name = draft.name.trim();
    if (!name) {
      setNameError("Give the exercise a name.");
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    setSaveError(null);
    const body = {
      name,
      instructions: draft.how.trim() || null,
      primaryMuscles: draft.main,
      secondaryMuscles: draft.also,
      equipment: draft.equipment,
      difficulty: draft.level === "any" ? null : draft.level,
    };
    try {
      onSaved(
        item
          ? await apiClient.updateExerciseLibraryItem(item.id, body)
          : await apiClient.createExerciseLibraryItem(body),
      );
    } catch (err) {
      setSaveError(errorText(err, "Could not save the exercise. Try again."));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      size="wide"
      onClose={onClose}
      title={item ? "Edit exercise" : "New exercise"}
      subtitle={item ? undefined : "Yours to use in any plan"}
      dirty={JSON.stringify(draft) !== JSON.stringify(start)}
      busy={saving}
      error={saveError}
      onSubmit={() => void save()}
      footer={
        <>
          <ModalCancel />
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : item ? "Save changes" : "Add exercise"}
          </Button>
        </>
      }
    >
      <div className="lib-dlg">
        <div className="ui-form">
          <div>
            <Field label="Name" error={nameError}>
              <TextInput
                large
                autoFocus
                autoComplete="off"
                inputRef={nameRef}
                maxLength={NAME_MAX}
                placeholder="Bulgarian split squat"
                value={draft.name}
                onChange={(name) => {
                  change({ name });
                  setNameError(null);
                }}
              />
            </Field>
            <Matches name={draft.name} own={item} />
          </div>
          <Field label="Main muscles" group>
            <MuscleChips
              selected={draft.main}
              onToggle={(value) => toggle("main", value)}
            />
          </Field>
          {alsoOpen ? (
            <Field label="Also works" optional group>
              <MuscleChips
                selected={draft.also}
                taken={draft.main}
                onToggle={(value) => toggle("also", value)}
              />
            </Field>
          ) : (
            <Button
              variant="ghost"
              className="lib-dlg-add"
              onClick={() => setAlsoOpen(true)}
            >
              <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
              Add muscles it also works
            </Button>
          )}
          <Field label="Equipment" group>
            <EquipmentChips
              selected={draft.equipment}
              onToggle={(value) => toggle("equipment", value)}
            />
          </Field>
          <Field label="Level" group>
            <Seg
              full
              aria-label="Level"
              value={draft.level}
              onChange={(level) => change({ level })}
              options={LEVELS}
            />
          </Field>
          <Field
            label="How to do it"
            optional
            help="Your clients see this under the exercise."
            aside={
              draft.how.length > HOW_MAX - 200
                ? `${draft.how.length.toLocaleString("en-IN")} of 2,000`
                : undefined
            }
          >
            <TextArea
              rows={4}
              maxLength={HOW_MAX}
              placeholder="Back foot on a bench, front foot far enough that the knee stays over the toes."
              value={draft.how}
              onChange={(how) => change({ how })}
            />
          </Field>
        </div>
        <Preview draft={draft} thumbnailUrl={item?.thumbnailUrl ?? null} />
      </div>
    </Modal>
  );
}

/** Up to three exercises that already carry this name, so nobody adds a second one. */
function Matches({ name, own }: { name: string; own: ExerciseLibraryItem | null }) {
  const leave = useModalLeave();
  const navigate = useNavigate();
  const query = useDebounced(name.trim());
  const [matches, setMatches] = useState<ExerciseLibraryItem[]>([]);
  const wanted = query.length >= 3 && query !== own?.name;

  useEffect(() => {
    if (!wanted) {
      setMatches([]);
      return;
    }
    let live = true;
    apiClient
      .listExerciseLibrary({ q: query, limit: 10 })
      .then((page) => {
        if (live) setMatches(page.items.filter((entry) => entry.id !== own?.id).slice(0, 3));
      })
      .catch(() => {
        // A hint only: without it the form works the same.
        if (live) setMatches([]);
      });
    return () => {
      live = false;
    };
  }, [query, wanted, own?.id]);

  if (matches.length === 0) return null;
  return (
    <section className="lib-match" aria-label="Already in the library" aria-live="polite">
      <h3>Already in the library</h3>
      <ul>
        {matches.map((entry) => (
          <li key={entry.id}>
            <button type="button" onClick={() => leave(() => navigate(exerciseDetailPath(entry.id)))}>
              <LibraryThumb name={entry.name} thumbnailUrl={entry.thumbnailUrl ?? null} />
              <span className="lib-match-t">
                <b>{entry.name}</b>
                <span>{factsLine(entry.primaryMuscles, entry.equipment) || "Exercise"}</span>
              </span>
              <ChevronRight className="ui-i" strokeWidth={1.75} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Quads, glutes · Dumbbell" */
function factsLine(muscles: readonly string[], equipment: readonly string[]): string {
  const list = (labels: string[]) =>
    labels.map((label, at) => (at === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1)));
  return [list(muscles.map(muscleLabel)), list(equipment.map(equipmentLabel))]
    .filter((part) => part.length > 0)
    .map((part) => part.join(", "))
    .join(" · ");
}

type ChipsProps = {
  selected: string[];
  /** Chosen as a main muscle, so not on offer here. */
  taken?: string[];
  onToggle: (value: string) => void;
};

function MuscleChips({ selected, taken = [], onToggle }: ChipsProps) {
  const [all, setAll] = useState(false);
  // Values an older form or a copy brought along; shown so they can be taken off.
  const other = selected.filter((value) => !MUSCLES.includes(value));
  const groups = [
    ...MUSCLE_GROUPS.map((group) => ({
      label: group.label as string,
      values: [
        ...group.common,
        ...group.more.filter((value) => all || selected.includes(value)),
      ] as string[],
    })),
    ...(other.length > 0 ? [{ label: "Other", values: other }] : []),
  ];
  return (
    <div className="lib-muscles">
      {groups.map((group) => (
        <div key={group.label} className="lib-muscle-row" role="group" aria-label={group.label}>
          <span className="lib-muscle-name" aria-hidden>
            {group.label}
          </span>
          <div className="ui-chips">
            {group.values.map((value) => (
              <ChoiceChip
                key={value}
                on={selected.includes(value)}
                full={selected.length >= MAX_CHOICES}
                taken={taken.includes(value)}
                onToggle={() => onToggle(value)}
              >
                {muscleLabel(value)}
              </ChoiceChip>
            ))}
            {group.label === "Legs" && !all ? <MoreChip what="muscles" onClick={() => setAll(true)} /> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function EquipmentChips({ selected, onToggle }: ChipsProps) {
  const [all, setAll] = useState(false);
  const values = [
    ...COMMON_EQUIPMENT,
    ...MORE_EQUIPMENT.filter((value) => all || selected.includes(value)),
    ...selected.filter((value) => !EQUIPMENT.includes(value)),
  ];
  return (
    <div className="ui-chips">
      {values.map((value) => (
        <ChoiceChip
          key={value}
          on={selected.includes(value)}
          full={selected.length >= MAX_CHOICES}
          onToggle={() => onToggle(value)}
        >
          {equipmentLabel(value)}
        </ChoiceChip>
      ))}
      {all ? null : <MoreChip what="equipment" onClick={() => setAll(true)} />}
    </div>
  );
}

function ChoiceChip({
  on,
  full,
  taken = false,
  onToggle,
  children,
}: {
  on: boolean;
  full: boolean;
  taken?: boolean;
  onToggle: () => void;
  children: string;
}) {
  return (
    <Chip
      selected={on}
      disabled={taken || (full && !on)}
      title={taken ? "Already a main muscle" : undefined}
      onClick={onToggle}
    >
      {children}
    </Chip>
  );
}

function MoreChip({ what, onClick }: { what: string; onClick: () => void }) {
  return (
    <button type="button" className="ui-chip lib-more" aria-label={`More ${what}`} onClick={onClick}>
      More
    </button>
  );
}

/** The exercise as a library row and as a client sees it, filling in as the coach types. */
function Preview({ draft, thumbnailUrl }: { draft: Draft; thumbnailUrl: string | null }) {
  const name = draft.name.trim();
  const how = draft.how.trim();
  const tags = [
    ...draft.main.map((value) => ({ label: muscleLabel(value), main: true })),
    ...draft.also.map((value) => ({ label: muscleLabel(value), main: false })),
    ...draft.equipment.map((value) => ({ label: equipmentLabel(value), main: false })),
  ];
  const facts = factsLine(draft.main, draft.equipment);
  return (
    <aside className="lib-look" aria-label="How it will look" data-testid="exercise-preview">
      <h3 className="lib-look-h">How it will look</h3>
      <div className="lib-look-part">
        <span className="ui-t-cap">In your library</span>
        <div className="lib-look-card lib-look-row">
          <LibraryThumb name={name || "Exercise"} thumbnailUrl={thumbnailUrl} />
          <span className="lib-look-t">
            <b className={name ? undefined : "is-blank"}>{name || "Exercise name"}</b>
            <span>
              {facts || (draft.level === "any" ? "Muscles and equipment" : "")}
              {draft.level === "any" ? null : `${facts ? " · " : ""}${labelFor("exercise_difficulty", draft.level)}`}
            </span>
          </span>
          <Pill tone="coach">You</Pill>
        </div>
      </div>
      <div className="lib-look-part">
        <span className="ui-t-cap">On your client&apos;s phone</span>
        <div className="lib-look-card lib-look-phone">
          <b className={name ? "lib-look-name" : "lib-look-name is-blank"}>{name || "Exercise name"}</b>
          <div className="lib-look-note">
            <span className="ui-tile is-sm" aria-hidden>
              <MessageSquareText strokeWidth={1.75} />
            </span>
            <div>
              <b>From your coach</b>
              {how ? <p>{how}</p> : <Blank widths={[100, 72]} />}
            </div>
          </div>
          {tags.length > 0 ? (
            <div className="lib-look-tags">
              {tags.map((tag) => (
                <span key={`${tag.main}-${tag.label}`} className={tag.main ? "is-main" : undefined}>
                  {tag.label}
                </span>
              ))}
            </div>
          ) : (
            <div className="lib-look-tags" aria-hidden>
              <span className="is-empty" style={{ width: 64 }} />
              <span className="is-empty" style={{ width: 84 }} />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/** Quiet bars where words will go. */
export function Blank({ widths }: { widths: number[] }) {
  return (
    <span className="lib-blank" aria-hidden>
      {widths.map((width) => (
        <i key={width} style={{ width: `${width}%` }} />
      ))}
    </span>
  );
}
