import { userFacingMessage } from "@fitbud/api-client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type {
  ExerciseLibraryItem,
  FoodLibraryItem,
  PlanContent,
} from "@fitbud/contracts";
import { formatClockTime, formatHhMmTime } from "@fitbud/core";
import {
  ArrowLeft,
  Check,
  Dumbbell,
  Eye,
  Library as LibraryIcon,
  Pencil,
  TriangleAlert,
  Undo2,
  Utensils,
} from "lucide-react";
import { Button, Pill } from "../ui";
import {
  PLAN_COMPOSITION_LIMITS,
  addExerciseFromLibrary,
  addFoodItemFromLibrary,
  addSetTarget,
  duplicateWorkoutDay,
  sortedByOrder,
  sortedMealsByTime,
} from "../plan-composition";
import { BuilderLayout, useBuilderMode } from "./BuilderLayout";
import { CompareVersionsModal, ConflictBanner } from "./ConflictBanner";
import { DayTabs } from "./DayTabs";
import { ExerciseProperties } from "./ExerciseProperties";
import { LibraryDrawer } from "./LibraryDrawer";
import { MealProperties } from "./MealProperties";
import { type MealDay, MealsPane } from "./MealsPane";
import { PhonePreview } from "./PhonePreview";
import { SessionEditor } from "./SessionEditor";
import { publishIssues, type PublishIssues } from "./validation";
import { scheduleProblems, type ScheduleProblem } from "./schedule";
import { useBuilderDraft, type SaveState } from "./useBuilderDraft";
import { WEEK_ORDER, weekdayShort } from "./weekdays";
import "./builder.css";

export type BuilderTab = "workout" | "nutrition";

export type BuilderExpectations = {
  sessionsPerWeek: number;
  mealsPerDay: number;
  photoRequirement: "none" | "selected_meals" | "all_meals" | null;
};

export type ConflictHandlers = {
  /** Refresh optimistic concurrency before overwriting with local edits. */
  prepareKeepMine: () => Promise<void>;
  /** Load the other device's content for Compare / Take theirs. */
  loadRemote: () => Promise<{ title: string; content: PlanContent }>;
};

/**
 * Version state shown next to the title. An editable client draft is
 * "Draft · v3" (neutral), a published client version "Published · v3"
 * (positive, with a check so state is never colour alone). Templates are not
 * versioned: a trainer's own template reads "Draft", a FitBud template shows
 * no pill (null).
 */
export type BuilderVersionPill = {
  state: "draft" | "published";
  versionNumber?: number | null;
};

function VersionPill({ pill }: { pill: BuilderVersionPill }) {
  const published = pill.state === "published";
  return (
    <span className="builder-draft-pill" data-testid="builder-version-pill">
      <Pill
        tone={published ? "done" : "neutral"}
        icon={
          published ? (
            <Check className="ui-i" strokeWidth={2} aria-hidden />
          ) : (
            <Pencil className="ui-i" strokeWidth={1.75} aria-hidden />
          )
        }
      >
        {published ? "Published" : "Draft"}
        {pill.versionNumber != null ? <span>{` · v${pill.versionNumber}`}</span> : null}
      </Pill>
    </span>
  );
}

function statusText(state: SaveState): string {
  switch (state.kind) {
    case "saving":
      return "Saving…";
    case "dirty":
      return "Unsaved changes";
    case "invalid":
      return `Not saved · ${state.message}`;
    case "error":
      return "Couldn't save";
    case "conflict":
      return "Not saved";
    case "saved":
      return state.at ? `saved ${formatClockTime(state.at)}` : "Saved";
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function summarizeContent(content: PlanContent): string[] {
  const lines: string[] = [];
  for (const day of [...content.workoutDays].sort(
    (a, b) =>
      WEEK_ORDER.indexOf((a.weekday ?? 9) as (typeof WEEK_ORDER)[number]) -
      WEEK_ORDER.indexOf((b.weekday ?? 9) as (typeof WEEK_ORDER)[number]),
  )) {
    const dayName = day.weekday != null ? weekdayShort(day.weekday) : "Day";
    lines.push(
      `${dayName} · ${day.name}: ${day.exercises.length} ${
        day.exercises.length === 1 ? "exercise" : "exercises"
      }`,
    );
  }
  for (const meal of sortedMealsByTime(content.mealPrescriptions)) {
    const time = meal.localTime ? formatHhMmTime(meal.localTime) : "no time";
    lines.push(`${meal.name} (${time}): ${(meal.items ?? []).length} foods`);
  }
  return lines.length > 0 ? lines : ["Empty plan"];
}

function daySummaryLine(day: {
  name: string;
  exercises: { setTargets: unknown[] }[];
}): string {
  const exerciseCount = day.exercises.length;
  const setCount = day.exercises.reduce((sum, exercise) => sum + exercise.setTargets.length, 0);
  const bits = [
    day.name,
    `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`,
  ];
  if (setCount > 0) {
    bits.push(`${setCount} ${setCount === 1 ? "set" : "sets"}`);
  }
  return bits.join(" · ");
}

/** Portrait / <1024 read-only week card (frame 195). */
function ReadOnlySummary({
  content,
  title,
  clientName,
  versionPill,
}: {
  content: PlanContent;
  title: string;
  clientName?: string;
  versionPill: BuilderVersionPill | null;
}) {
  const byWeekday = new Map(
    content.workoutDays
      .filter((day) => day.weekday != null)
      .map((day) => [day.weekday as number, day]),
  );
  const heading = [title.trim(), clientName?.trim()].filter(Boolean).join(" · ");

  return (
    <article className="builder-readonly" data-testid="builder-readonly-summary">
      <header className="builder-readonly-head">
        <h2 className="builder-readonly-title">{heading || "Plan"}</h2>
        {versionPill ? <VersionPill pill={versionPill} /> : null}
      </header>
      <ul className="builder-readonly-week">
        {WEEK_ORDER.map((weekday) => {
          const day = byWeekday.get(weekday);
          return (
            <li key={weekday} className={day ? undefined : "is-rest"}>
              <strong>{weekdayShort(weekday)}</strong>
              <span>{day ? daySummaryLine(day) : "Rest"}</span>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export function PlanBuilder({
  backTo,
  backLabel,
  initialTitle,
  initialContent,
  statusLabel,
  tab,
  onTabChange,
  save,
  readOnly = false,
  readOnlyNote,
  online,
  clientName,
  expectations = null,
  loadPreview,
  onPublish,
  publishLabel = "Publish & schedule",
  banner,
  screenId,
  conflictHandlers,
  versionPill = { state: "draft" },
  initialDayId = null,
  checkSchedule = true,
}: {
  backTo: string;
  backLabel: string;
  initialTitle: string;
  initialContent: PlanContent;
  statusLabel: string;
  tab: BuilderTab;
  onTabChange?: (tab: BuilderTab) => void;
  save: (title: string, content: PlanContent) => Promise<void>;
  readOnly?: boolean;
  readOnlyNote?: ReactNode;
  online: boolean;
  clientName?: string;
  expectations?: BuilderExpectations | null;
  loadPreview?: () => Promise<PlanContent>;
  onPublish?: (args: { title: string; content: PlanContent; issues: PublishIssues }) => void;
  publishLabel?: string;
  banner?: ReactNode;
  screenId: string;
  conflictHandlers?: ConflictHandlers;
  /** Version state next to the title; null hides it (FitBud templates). */
  versionPill?: BuilderVersionPill | null;
  /** Open on this session (a workout day id); ignored when the plan has no such day. */
  initialDayId?: string | null;
  /** Say what would not be scheduled, and block publishing on it (client plans). */
  checkSchedule?: boolean;
}) {
  const mode = useBuilderMode();
  // Portrait / <1024: same as readOnly for edits (frame 195) — no title or draft writes.
  const editable = !readOnly && mode !== "small";
  const [title, setTitle] = useState(initialTitle);
  const { content, setContent, undo, canUndo, saveState, flush, keepMine, takeTheirs } =
    useBuilderDraft({
      initialContent,
      title,
      save,
      enabled: editable && online,
    });
  const contentRef = useRef(content);
  contentRef.current = content;
  const titleRef = useRef(title);
  titleRef.current = title;

  const [selectedDayId, setSelectedDayId] = useState<string | null>(
    () =>
      initialDayId && initialContent.workoutDays.some((day) => day.id === initialDayId)
        ? initialDayId
        : null,
  );
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [selectedMealId, setSelectedMealId] = useState<string | null>(null);
  const [mealDay, setMealDay] = useState<MealDay>("all");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [preview, setPreview] = useState<PlanContent | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [remoteSummary, setRemoteSummary] = useState<string[]>([]);
  const [remotePayload, setRemotePayload] = useState<{
    title: string;
    content: PlanContent;
  } | null>(null);
  const [keepMineBusy, setKeepMineBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  // Fixed when the builder opens, so the list does not reorder while adding.
  const [usedExerciseIds] = useState(() => [
    ...new Set(
      initialContent.workoutDays.flatMap((day) =>
        day.exercises.flatMap((exercise) => exercise.sourceExerciseLibraryItemId ?? []),
      ),
    ),
  ]);

  const days = useMemo(
    () =>
      [...content.workoutDays].sort((a, b) => {
        const aw = a.weekday == null ? 99 : WEEK_ORDER.indexOf(a.weekday as 0);
        const bw = b.weekday == null ? 99 : WEEK_ORDER.indexOf(b.weekday as 0);
        return aw - bw || a.order - b.order;
      }),
    [content.workoutDays],
  );
  const activeDay = days.find((day) => day.id === selectedDayId) ?? days[0] ?? null;
  const activeExercise =
    activeDay == null
      ? null
      : sortedByOrder(activeDay.exercises).find((ex) => ex.id === selectedExerciseId) ??
        sortedByOrder(activeDay.exercises)[0] ??
        null;
  const meals = sortedMealsByTime(content.mealPrescriptions);
  const activeMeal = meals.find((meal) => meal.id === selectedMealId) ?? meals[0] ?? null;
  const narrow = mode === "narrow";
  // A copy lands on the next free weekday, so the week tabs can always show it.
  const canDuplicateDay =
    editable &&
    content.workoutDays.length < PLAN_COMPOSITION_LIMITS.workoutDays &&
    WEEK_ORDER.some((weekday) => !content.workoutDays.some((day) => day.weekday === weekday));
  const conflict = saveState.kind === "conflict";
  // The first thing that would not reach the client, shown beside Publish.
  const problem =
    checkSchedule && onPublish && editable ? (scheduleProblems(content)[0] ?? null) : null;
  const [problemFocus, setProblemFocus] = useState<ScheduleProblem["tab"] | null>(null);

  function showProblem(target: ScheduleProblem) {
    if (target.tab !== tab) onTabChange?.(target.tab);
    if (target.dayId) setSelectedDayId(target.dayId);
    if (target.mealId) {
      setSelectedMealId(target.mealId);
      setMealDay("all");
    }
    setProblemFocus(target.tab);
  }

  useEffect(() => {
    if (!problemFocus || problemFocus !== tab) return;
    document
      .querySelector<HTMLInputElement>(
        `[data-schedule-focus="${problemFocus}"] input:not(:disabled)`,
      )
      ?.focus();
    setProblemFocus(null);
  }, [problemFocus, tab]);

  useEffect(() => {
    if (!activeDay) return;
    const ids = new Set(activeDay.exercises.map((ex) => ex.id));
    if (selectedExerciseId && ids.has(selectedExerciseId)) return;
    const first = sortedByOrder(activeDay.exercises)[0];
    setSelectedExerciseId(first?.id ?? null);
  }, [activeDay, selectedExerciseId]);

  const openLibrary = useCallback(() => {
    setLibraryOpen(true);
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "/" && !isTypingTarget(event.target) && editable) {
        event.preventDefault();
        if (narrow) setLibraryOpen(true);
        window.setTimeout(() => searchRef.current?.focus(), 0);
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "z" &&
        !event.shiftKey &&
        !isTypingTarget(event.target) &&
        editable
      ) {
        event.preventDefault();
        undo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, narrow, undo]);

  function addExercise(item: ExerciseLibraryItem) {
    if (!activeDay) return;
    setLibraryError(null);
    try {
      let next = addExerciseFromLibrary(contentRef.current, activeDay.id, item);
      const day = next.workoutDays.find((candidate) => candidate.id === activeDay.id);
      const added = day ? sortedByOrder(day.exercises).at(-1) : undefined;
      if (day && added && added.setTargets.length === 0) {
        next = addSetTarget(next, day.id, added.id);
      }
      setContent(() => next);
      if (added) setSelectedExerciseId(added.id);
    } catch (err) {
      setLibraryError(userFacingMessage(err, { fallback: "Couldn't add that exercise." }));
    }
  }

  function duplicateDay(dayId: string) {
    const current = contentRef.current;
    const next = duplicateWorkoutDay(current, dayId);
    if (next === current) return;
    setContent(() => next);
    const added = next.workoutDays.find(
      (candidate) => !current.workoutDays.some((existing) => existing.id === candidate.id),
    );
    if (added) setSelectedDayId(added.id);
  }

  function addFood(item: FoodLibraryItem, servingId: string) {
    if (!activeMeal) return;
    setLibraryError(null);
    try {
      const next = addFoodItemFromLibrary(contentRef.current, activeMeal.id, item, servingId);
      setContent(() => next);
    } catch (err) {
      setLibraryError(userFacingMessage(err, { fallback: "Couldn't add that food." }));
    }
  }

  async function openPreview() {
    setPreviewError(null);
    if (!loadPreview) {
      setPreview(contentRef.current);
      return;
    }
    await flush();
    try {
      setPreview(await loadPreview());
    } catch {
      setPreview(contentRef.current);
    }
  }

  async function publish() {
    if (!onPublish) return;
    const saved = await flush();
    const issues = publishIssues(contentRef.current, expectations);
    if (!saved && issues.blocking.length === 0) return;
    onPublish({ title: titleRef.current, content: contentRef.current, issues });
  }

  async function onKeepMine() {
    if (!conflictHandlers) {
      window.location.reload();
      return;
    }
    setKeepMineBusy(true);
    try {
      await keepMine(conflictHandlers.prepareKeepMine);
      setComparing(false);
      setRemotePayload(null);
    } finally {
      setKeepMineBusy(false);
    }
  }

  async function onCompare() {
    if (!conflictHandlers) return;
    if (comparing) {
      setComparing(false);
      return;
    }
    try {
      const remote = await conflictHandlers.loadRemote();
      setRemotePayload(remote);
      setRemoteSummary(summarizeContent(remote.content));
      setComparing(true);
    } catch {
      setRemoteSummary(["Couldn't load the other version."]);
      setComparing(true);
    }
  }

  function onTakeTheirs() {
    if (!remotePayload) {
      window.location.reload();
      return;
    }
    takeTheirs(remotePayload.content, remotePayload.title);
    setTitle(remotePayload.title);
    setComparing(false);
    setRemotePayload(null);
  }

  const subtitleBits = [
    tab === "workout" ? "Workout plan" : "Nutrition plan",
    statusLabel,
    statusText(saveState),
  ];

  const topbar = (
    <>
      <div className="builder-topbar-main">
        <Link className="builder-back" to={backTo} aria-label={backLabel} title={backLabel}>
          <ArrowLeft className="ui-i" strokeWidth={1.75} aria-hidden />
        </Link>
        <div className="builder-titleline">
          <h1 className="sr-only">
            {tab === "workout" ? "Workout builder" : "Nutrition builder"}
            {title.trim() ? ` · ${title.trim()}` : ""}
          </h1>
          <div className="builder-title-row">
            <label className="field builder-title-field">
              <span className="sr-only">Plan title</span>
              <input
                value={title}
                maxLength={160}
                disabled={!editable}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            {clientName ? <span className="builder-title-client">· {clientName}</span> : null}
            {versionPill ? <VersionPill pill={versionPill} /> : null}
          </div>
          <p
            className={`builder-status is-${saveState.kind}`}
            role="status"
            aria-live="polite"
            data-testid="autosave-status"
          >
            {subtitleBits.join(" · ")}
            {saveState.kind === "error" ? (
              <>
                {" "}
                <button type="button" className="button-link" onClick={() => void flush()}>
                  Retry
                </button>
              </>
            ) : null}
          </p>
        </div>
      </div>
      {onTabChange && mode !== "small" ? (
        <div className="builder-tabs ui-seg" role="tablist" aria-label="Plan section">
          {(["workout", "nutrition"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={tab === value ? "builder-tab is-on is-active" : "builder-tab"}
              onClick={() => onTabChange(value)}
            >
              {value === "workout" ? (
                <Dumbbell className="ui-i" strokeWidth={1.75} aria-hidden />
              ) : (
                <Utensils className="ui-i" strokeWidth={1.75} aria-hidden />
              )}
              {value === "workout" ? "Workout" : "Nutrition"}
            </button>
          ))}
        </div>
      ) : null}
      <div className="builder-topbar-actions">
        {narrow && editable ? (
          <Button
            variant="secondary"
            className="builder-library-toggle"
            aria-expanded={libraryOpen}
            onClick={openLibrary}
          >
            <LibraryIcon className="ui-i" strokeWidth={1.75} aria-hidden />
            Library
          </Button>
        ) : null}
        {mode === "small" ? null : (
          <Button
            variant="ghost"
            disabled={!canUndo || !editable}
            onClick={undo}
            aria-label="Undo"
          >
            <Undo2 className="ui-i" strokeWidth={1.75} aria-hidden />
            Undo
          </Button>
        )}
        {mode === "small" ? null : (
          <Button variant="secondary" onClick={() => void openPreview()}>
            <Eye className="ui-i" strokeWidth={1.75} aria-hidden />
            Preview
          </Button>
        )}
        {problem ? (
          <button
            type="button"
            id="builder-publish-problem"
            className={
              problem.blocking ? "builder-publish-problem is-blocking" : "builder-publish-problem"
            }
            data-testid="publish-problem"
            onClick={() => showProblem(problem)}
          >
            <TriangleAlert size={16} strokeWidth={2} aria-hidden />
            {problem.message}
          </button>
        ) : null}
        {onPublish ? (
          <Button
            variant="primary"
            aria-describedby={problem ? "builder-publish-problem" : undefined}
            disabled={!editable || !online || conflict || Boolean(problem?.blocking)}
            onClick={() => void publish()}
          >
            {publishLabel}
          </Button>
        ) : null}
      </div>
    </>
  );

  const bannerNode = (
    <>
      {!online ? (
        <p className="builder-banner is-offline" role="status">
          You&apos;re offline. Changes can&apos;t be saved until you reconnect.
        </p>
      ) : null}
      {conflict ? (
        <ConflictBanner
          at={saveState.kind === "conflict" ? saveState.at : null}
          comparing={comparing}
          onCompare={() => void onCompare()}
          onKeepMine={() => void onKeepMine()}
          keepMineBusy={keepMineBusy}
        />
      ) : null}
      {saveState.kind === "error" ? (
        <p className="builder-banner is-attention" role="alert">
          Couldn&apos;t save your latest change.{" "}
          <button type="button" className="button-link" onClick={() => void flush()}>
            Retry
          </button>
        </p>
      ) : null}
      {readOnlyNote ? <div className="builder-banner is-info">{readOnlyNote}</div> : null}
      {previewError ? (
        <p className="builder-banner is-attention" role="alert">
          {previewError}
        </p>
      ) : null}
      {banner}
    </>
  );

  const libraryPane =
    editable && !narrow ? (
      <>
        <LibraryDrawer
          kind={tab}
          day={activeDay}
          meal={activeMeal}
          onAddExercise={addExercise}
          onAddFood={addFood}
          usedExerciseIds={usedExerciseIds}
          searchRef={searchRef}
          overlay={false}
          open
        />
        {libraryError ? (
          <p className="form-error library-error" role="alert">
            {libraryError}
          </p>
        ) : null}
      </>
    ) : (
      <aside className="builder-props">
        <h2 className="builder-pane-title">{tab === "workout" ? "Exercises" : "Foods"}</h2>
        <p className="muted">Library is available when you can edit.</p>
      </aside>
    );

  const libraryOverlay =
    editable && narrow ? (
      <>
        <LibraryDrawer
          kind={tab}
          day={activeDay}
          meal={activeMeal}
          onAddExercise={addExercise}
          onAddFood={addFood}
          usedExerciseIds={usedExerciseIds}
          searchRef={searchRef}
          overlay
          open={libraryOpen}
          onClose={() => setLibraryOpen(false)}
        />
        {libraryError && libraryOpen ? (
          <p className="form-error library-error" role="alert">
            {libraryError}
          </p>
        ) : null}
      </>
    ) : null;

  const center =
    tab === "workout" ? (
      <div className="builder-center-stack">
        <DayTabs
          content={content}
          selectedId={activeDay?.id ?? null}
          onSelect={setSelectedDayId}
          onChange={setContent}
          readOnly={!editable}
        />
        <SessionEditor
          day={activeDay}
          days={content.workoutDays}
          selectedExerciseId={activeExercise?.id ?? null}
          onSelectExercise={setSelectedExerciseId}
          onChange={setContent}
          readOnly={!editable}
          onOpenLibrary={openLibrary}
          showLibraryToggle={narrow}
          onDuplicateDay={canDuplicateDay ? duplicateDay : null}
        />
      </div>
    ) : (
      <MealsPane
        content={content}
        selectedDay={mealDay}
        onSelectDay={setMealDay}
        selectedMealId={activeMeal?.id ?? null}
        onSelectMeal={setSelectedMealId}
        onChange={setContent}
        readOnly={!editable}
        photoRequirement={expectations?.photoRequirement ?? null}
        onOpenLibrary={openLibrary}
        showLibraryToggle={narrow}
      />
    );

  const properties =
    tab === "workout" ? (
      activeDay ? (
        <ExerciseProperties
          day={activeDay}
          exercise={activeExercise}
          onChange={setContent}
          readOnly={!editable}
        />
      ) : (
        <aside className="builder-props">
          <h2 className="builder-pane-title">Properties</h2>
          <p className="muted">Select a day to edit exercises.</p>
        </aside>
      )
    ) : (
      <MealProperties meal={activeMeal} onChange={setContent} readOnly={!editable} />
    );

  // Wide: library left / workspace / properties. Narrow (iPad 1024): workspace + properties right; library drawer.
  return (
    <section className="page plan-builder-page builder-v3" data-testid={screenId}>
      <BuilderLayout
        mode={mode}
        topbar={topbar}
        banner={bannerNode}
        left={libraryPane}
        center={center}
        right={properties}
        overlay={libraryOverlay}
        smallScreen={
          <ReadOnlySummary
            content={content}
            title={title}
            clientName={clientName}
            versionPill={versionPill}
          />
        }
      />
      {comparing ? (
        <CompareVersionsModal
          localSummary={summarizeContent(content)}
          remoteSummary={remoteSummary}
          onKeepMine={() => void onKeepMine()}
          onTakeTheirs={onTakeTheirs}
          onClose={() => setComparing(false)}
        />
      ) : null}
      {preview ? (
        <PhonePreview content={preview} clientName={clientName} onClose={() => setPreview(null)} />
      ) : null}
    </section>
  );
}
