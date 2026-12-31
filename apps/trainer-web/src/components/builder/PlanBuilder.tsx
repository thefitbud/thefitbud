import { userFacingMessage } from "@fitbud/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import type {
  ExerciseLibraryItem,
  FoodLibraryItem,
  PlanContent,
} from "@fitbud/contracts";
import { formatClockTime, formatHhMmTime } from "@fitbud/core";
import { Check, Eye, Pencil, Plus, TriangleAlert, Undo2 } from "lucide-react";
import { BackToTemplates } from "../../pages/templates/BackToTemplates";
import { BackLink } from "../BackLink";
import { SaveNewModal } from "../form-builder/SaveNewModal";
import { useNewTemplate } from "../form-builder/useNewTemplate";
import { OverflowMenu, type OverflowMenuItem } from "../OverflowMenu";
import { useBackTo } from "../../layout/pageScroll";
import { onBeforeBack } from "../../lib/beforeBack";
import { inertWhen } from "../../lib/inertWhen";
import {
  PLAN_COMPOSITION_LIMITS,
  addExerciseFromLibrary,
  addFoodItemFromLibrary,
  addMeal,
  addSetTarget,
  addWorkoutDayOnWeekday,
  planContentError,
  sortedByOrder,
  sortedMealsByTime,
} from "../plan-composition";
import { PlanReadView, UNPLACED, type PlanShown } from "../plan-view/PlanReadView";
import { nutritionFacts, trainingFacts, weekdayLong } from "../plan-view/planView";
import { Button, Pill, Seg, Toast } from "../ui";
import { useBuilderMode } from "./useBuilderMode";
import { focusUnsavedField } from "./CellInput";
import { CompareVersionsModal, ConflictBanner } from "./ConflictBanner";
import { LibraryDrawer } from "./LibraryDrawer";
import {
  MealDayBoard,
  MealDayEditor,
  MealDayPicker,
  mealDaysToPick,
  mealsListed,
} from "./NutritionEditor";
import { PlanPreview } from "./PlanPreview";
import {
  TrainingDayEditor,
  TrainingWeek,
  cardOf,
  firstTrainingCard,
  workoutsFor,
} from "./TrainingEditor";
import type { Change } from "./change";
import { trainingWeekdays, type MealDay } from "./mealDays";
import { publishIssues, type PublishIssues } from "./validation";
import { scheduleProblems, type ScheduleProblem } from "./schedule";
import { useBuilderDraft, type SaveState } from "./useBuilderDraft";
import { WEEK_ORDER, weekdayShort } from "./weekdays";
import "./plan-builder.css";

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
 * versioned and every saved change applies straight away, so they show no pill
 * (null, D-WEB-14).
 */
export type BuilderVersionPill = {
  state: "draft" | "published";
  versionNumber?: number | null;
};

function VersionPill({ pill }: { pill: BuilderVersionPill }) {
  const published = pill.state === "published";
  return (
    <span data-testid="builder-version-pill">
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
      return state.at ? `Saved ${formatClockTime(state.at)}` : "Saved";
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
  versionPill = null,
  initialDayId = null,
  checkSchedule = true,
  newTemplate,
  menu,
}: {
  backTo: string;
  /** Where the back link goes; a client plan says whose plan instead. */
  backLabel: string;
  initialTitle: string;
  initialContent: PlanContent;
  /** Said on a plan that is only read and has no version of its own ("FitBud template"). */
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
  /** A template not stored yet: no autosave, a name to give and a Save of its own.
   *  Its way back is the Templates list, whatever `backTo` says. */
  newTemplate?: {
    namePlaceholder: string;
    /** What it still needs before it can be saved, or null. */
    missing: (content: PlanContent) => string | null;
    /** Stores it and answers with the saved template's address. */
    create: (title: string, content: PlanContent, idempotencyKey: string) => Promise<string>;
  };
  /** Behind the ⋯ button in the header. */
  menu?: OverflowMenuItem[];
}) {
  const mode = useBuilderMode();
  const small = mode === "small";
  const narrow = mode === "narrow";
  // Below 1024 a plan is read, not edited: no title or draft writes.
  const editable = !readOnly && !small;
  const [title, setTitle] = useState(initialTitle);
  const { content, setContent, undo, canUndo, saveState, hasUnsaved, flush, keepMine, takeTheirs } =
    useBuilderDraft({
      initialContent,
      title,
      save,
      enabled: editable && online && !newTemplate,
    });
  const contentRef = useRef(content);
  contentRef.current = content;
  const titleRef = useRef(title);
  titleRef.current = title;
  const rootRef = useRef<HTMLElement>(null);
  const goBack = useBackTo(backTo);
  const titleInput = useRef<HTMLInputElement>(null);
  // Why a new template was not saved; it goes as soon as something is changed.
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  useEffect(() => setSaveProblem(null), [title, content]);
  const [start] = useState(() => JSON.stringify(initialContent));
  const creation = useNewTemplate({
    dirty: Boolean(newTemplate) && (title !== "" || JSON.stringify(content) !== start),
    store: async (keyFor) => {
      if (!newTemplate || focusUnsavedField(rootRef.current)) return null;
      const name = titleRef.current.trim();
      if (!name) {
        setSaveProblem("Give it a name first.");
        titleInput.current?.focus();
        return null;
      }
      const body = contentRef.current;
      const problem = newTemplate.missing(body) ?? planContentError(body);
      if (problem) {
        setSaveProblem(problem);
        return null;
      }
      setSaveProblem(null);
      try {
        return await newTemplate.create(name, body, keyFor([name, body]));
      } catch (err) {
        setSaveProblem(userFacingMessage(err, { fallback: "Couldn't save the template." }));
        return null;
      }
    },
  });

  // Training: the open strip card, and which of its workouts the library adds to.
  const [pickedCard, setPickedCard] = useState<string>(() => {
    const day = initialContent.workoutDays.find((candidate) => candidate.id === initialDayId);
    return day ? cardOf(day) : firstTrainingCard(initialContent);
  });
  const [activeDayId, setActiveDayId] = useState<string | null>(initialDayId);
  const [wholeWeek, setWholeWeek] = useState(false);
  // Nutrition: the kind of day listed, and the open meal.
  const [pickedMealDay, setPickedMealDay] = useState<MealDay>("all");
  const [activeMealId, setActiveMealId] = useState<string | null>(null);
  const [wholeDay, setWholeDay] = useState(false);
  // A schedule message sends the cursor to the days it is about.
  const [ask, setAsk] = useState<{ id: string; count: number } | null>(null);

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const libraryOpener = useRef<HTMLElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Something left the screen; Undo is offered until the next change.
  const [notice, setNotice] = useState<{ message: string; content: PlanContent } | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const [preview, setPreview] = useState<PlanContent | null>(null);
  /** The half and day on screen when the plan is only read. */
  const [reading, setReading] = useState<PlanShown | null>(null);
  const [comparing, setComparing] = useState(false);
  const [remoteSummary, setRemoteSummary] = useState<string[]>([]);
  const [remotePayload, setRemotePayload] = useState<{
    title: string;
    content: PlanContent;
  } | null>(null);
  const [keepMineBusy, setKeepMineBusy] = useState(false);

  // The browser's own Back does not take the cursor out of a cell, so what was just
  // typed there is put in the plan before the page goes.
  useEffect(() => {
    const leaveCell = () => {
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.dataset.planField !== undefined) field.blur();
    };
    // Closing or reloading the tab would cut the save short, so the browser asks first.
    const onUnload = (event: BeforeUnloadEvent) => {
      flushSync(leaveCell);
      if (hasUnsaved()) event.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    const offBack = onBeforeBack(leaveCell);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      offBack();
    };
  }, [hasUnsaved]);
  // Fixed when the builder opens, so the list does not reorder while adding.
  const [usedExerciseIds] = useState(() => [
    ...new Set(
      initialContent.workoutDays.flatMap((day) =>
        day.exercises.flatMap((exercise) => exercise.sourceExerciseLibraryItemId ?? []),
      ),
    ),
  ]);

  // The last workout without a day may just have been given one.
  const card =
    pickedCard === UNPLACED && workoutsFor(content, UNPLACED).length === 0
      ? firstTrainingCard(content)
      : pickedCard;
  const sessions = workoutsFor(content, card);
  const activeDay = sessions.find((day) => day.id === activeDayId) ?? sessions[0] ?? null;
  const mealDayOptions = mealDaysToPick(content);
  const mealDay = mealDayOptions.includes(pickedMealDay) ? pickedMealDay : "all";
  const meals = mealsListed(content, mealDay);
  const activeMeal = meals.find((meal) => meal.id === activeMealId) ?? meals[0] ?? null;
  // The meal on screen is the open one from the start: a new time moves it in the
  // list, and "the first meal" would then be another one.
  if (activeMeal && activeMeal.id !== activeMealId) setActiveMealId(activeMeal.id);
  const training = tab === "workout";
  const everything = training ? wholeWeek : wholeDay;
  // The weekday being edited, for the preview to open on. "Every day" and a workout with no day have none.
  const dayOnScreen = training
    ? card === UNPLACED
      ? undefined
      : Number(card)
    : mealDay === "all"
      ? undefined
      : WEEK_ORDER.find(
          (weekday) => trainingWeekdays(content).includes(weekday) === (mealDay === "training"),
        );

  const conflict = saveState.kind === "conflict";
  // The first thing that would not reach the client, shown under the header.
  const problem =
    checkSchedule && onPublish && editable ? (scheduleProblems(content)[0] ?? null) : null;

  /** One edit, one undo step. Runs `update` once, so it may also say what to open next. */
  const change: Change = useCallback(
    (update, message) => {
      const current = contentRef.current;
      const next = update(current);
      if (next === current) return;
      contentRef.current = next;
      setContent(() => next);
      setNotice(message ? { message, content: next } : null);
      // A copied or removed card takes the cursor with it; it goes to the card now open.
      window.setTimeout(() => {
        if (document.activeElement !== document.body) return;
        rootRef.current
          ?.querySelector<HTMLElement>('.pv-strip [aria-selected="true"]')
          ?.focus({ preventScroll: true });
      }, 0);
    },
    [setContent],
  );

  /** What was just added is shown where it landed, however long the day is. */
  function showSoon(selector: string) {
    window.setTimeout(() => {
      const rows = rootRef.current?.querySelectorAll<HTMLElement>(selector);
      rows?.[rows.length - 1]?.scrollIntoView?.({ block: "nearest" });
    }, 0);
  }

  /** Puts the cursor on something the next render shows. */
  function focusSoon(selector: string, select = false) {
    window.setTimeout(() => {
      const node = rootRef.current?.querySelector<HTMLElement>(selector);
      node?.focus();
      if (select && node instanceof HTMLInputElement) node.select();
    }, 0);
  }

  function openCard(next: string) {
    setPickedCard(next);
    setAsk(null);
  }

  function openMeal(id: string) {
    setActiveMealId(id);
    setAsk(null);
  }

  function showProblem(target: ScheduleProblem) {
    if (target.tab !== tab) onTabChange?.(target.tab);
    if (target.tab === "workout") {
      const day = content.workoutDays.find((candidate) => candidate.id === target.dayId);
      if (day) setPickedCard(cardOf(day));
      setWholeWeek(false);
    } else {
      setActiveMealId(target.mealId ?? null);
      setPickedMealDay("all");
      setWholeDay(false);
    }
    const id = target.dayId ?? target.mealId;
    if (id) setAsk((current) => ({ id, count: (current?.count ?? 0) + 1 }));
  }

  const openLibrary = useCallback(() => {
    if (narrow) {
      libraryOpener.current = document.activeElement as HTMLElement | null;
      setAdded(null);
      setLibraryOpen(true);
    }
    // Already on screen: take the next key straight away. Otherwise once it is.
    if (searchRef.current) searchRef.current.focus();
    else window.setTimeout(() => searchRef.current?.focus(), 0);
  }, [narrow]);

  const closeLibrary = useCallback(() => {
    setLibraryOpen(false);
    libraryOpener.current?.focus();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!editable || isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (document.activeElement?.closest('[role="dialog"]')) return;
      if (event.key === "/") {
        event.preventDefault();
        // Here "/" is the library's search, not the app's.
        event.stopPropagation();
        setWholeWeek(false);
        setWholeDay(false);
        openLibrary();
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "z" &&
        !event.shiftKey
      ) {
        event.preventDefault();
        undo();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editable, openLibrary, undo]);

  function addWorkout(weekday: number) {
    let addedId: string | null = null;
    change((current) => {
      const next = addWorkoutDayOnWeekday(current, weekday);
      addedId =
        next.workoutDays.find(
          (day) => !current.workoutDays.some((existing) => existing.id === day.id),
        )?.id ?? null;
      return next;
    });
    if (!addedId) return;
    openCard(String(weekday));
    setActiveDayId(addedId);
    focusSoon(`[data-workout="${addedId}"] .pb-name input`, true);
  }

  function addExercise(item: ExerciseLibraryItem) {
    setLibraryError(null);
    try {
      const current = contentRef.current;
      let next = current;
      let dayId = activeDay?.id;
      if (!dayId) {
        // A rest day: its first exercise starts the workout.
        next = addWorkoutDayOnWeekday(current, Number(card));
        dayId = next.workoutDays.find(
          (day) => !current.workoutDays.some((existing) => existing.id === day.id),
        )?.id;
        if (!dayId) {
          setLibraryError(`A plan holds up to ${PLAN_COMPOSITION_LIMITS.workoutDays} workouts.`);
          return;
        }
      }
      next = addExerciseFromLibrary(next, dayId, item);
      const day = next.workoutDays.find((candidate) => candidate.id === dayId)!;
      const last = sortedByOrder(day.exercises).at(-1);
      if (last && last.setTargets.length === 0) next = addSetTarget(next, day.id, last.id);
      change(() => next);
      setActiveDayId(dayId);
      setAdded(`${item.name} added to ${day.name}.`);
      showSoon(`[data-workout="${dayId}"] .pb-card-f`);
    } catch (err) {
      setLibraryError(userFacingMessage(err, { fallback: "Couldn't add that exercise." }));
    }
  }

  function addNewMeal() {
    let addedId: string | null = null;
    change((current) => {
      const next = addMeal(current);
      addedId =
        next.mealPrescriptions.find(
          (meal) => !current.mealPrescriptions.some((existing) => existing.id === meal.id),
        )?.id ?? null;
      return next;
    });
    if (!addedId) return;
    setWholeDay(false);
    openMeal(addedId);
    focusSoon(`[data-meal="${addedId}"] .pb-name input`, true);
  }

  function addFood(item: FoodLibraryItem, servingId: string) {
    if (!activeMeal) return;
    setLibraryError(null);
    try {
      const next = addFoodItemFromLibrary(contentRef.current, activeMeal.id, item, servingId);
      change(() => next);
      setAdded(`${item.name} added to ${activeMeal.name}.`);
      showSoon(`[data-meal="${activeMeal.id}"] .pb-card-f`);
    } catch (err) {
      setLibraryError(userFacingMessage(err, { fallback: "Couldn't add that food." }));
    }
  }

  async function openPreview() {
    if (!loadPreview) {
      // A one-half builder previews the half it edits.
      const whole = contentRef.current;
      setPreview(
        onTabChange
          ? whole
          : { ...whole, ...(training ? { mealPrescriptions: [] } : { workoutDays: [] }) },
      );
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
    // A cell still holding something it cannot take is not in the plan yet.
    if (focusUnsavedField(rootRef.current)) return;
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

  const facts = [
    ...(training ? trainingFacts(content) : nutritionFacts(content)),
    ...(readOnly && !versionPill ? [statusLabel] : []),
  ];
  // A new template is not wrong for having no name yet, only once saving asks for one.
  const titleMissing = editable && !title.trim() && (!newTemplate || saveProblem !== null);
  const namePlaceholder = newTemplate?.namePlaceholder ?? "Plan title";
  const targets = sessions.length > 1 || narrow;

  const library =
    editable && (!narrow || libraryOpen) ? (
      <LibraryDrawer
        kind={tab}
        day={activeDay}
        startsOn={!activeDay && card !== UNPLACED ? weekdayLong(Number(card)) : undefined}
        meal={activeMeal}
        target={
          training ? (targets ? activeDay?.name : null) ?? null : narrow ? activeMeal?.name ?? null : null
        }
        added={added}
        error={libraryError}
        onAddExercise={addExercise}
        onAddFood={addFood}
        usedExerciseIds={usedExerciseIds}
        searchRef={searchRef}
        overlay={narrow}
        onClose={closeLibrary}
      />
    ) : null;

  return (
    <section ref={rootRef} className="page pb" data-testid={screenId}>
      <header className="pb-head">
        <div className="pb-head-main">
          {newTemplate ? (
            <BackToTemplates />
          ) : (
            <BackLink to={backTo} onClick={goBack}>
              {clientName?.trim() ? `${clientName.trim()}'s plan` : backLabel}
            </BackLink>
          )}
          <div className="pb-title">
            {editable ? (
              <>
                <h1 className="sr-only">
                  {training ? "Workout builder" : "Nutrition builder"}
                  {title.trim() ? ` · ${title.trim()}` : ""}
                </h1>
                <label
                  className={newTemplate ? "pb-grow is-new" : "pb-grow"}
                  data-text={title || namePlaceholder}
                >
                  <span className="sr-only">{newTemplate ? "Template name" : "Plan title"}</span>
                  <input
                    ref={titleInput}
                    autoFocus={Boolean(newTemplate)}
                    value={title}
                    size={1}
                    maxLength={160}
                    placeholder={namePlaceholder}
                    aria-invalid={titleMissing || undefined}
                    data-plan-field
                    autoComplete="off"
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </label>
              </>
            ) : (
              <h1>{title.trim() || (newTemplate ? "New template" : "Plan")}</h1>
            )}
            {versionPill ? <VersionPill pill={versionPill} /> : null}
          </div>
          <p className="pb-facts">
            {facts.length > 0 ? <span>{facts.join(" · ")}</span> : null}
            {readOnly ? null : (
              <span
                className={`pb-status is-${newTemplate ? "new" : saveState.kind}`}
                role="status"
                data-testid="autosave-status"
              >
                {newTemplate ? (creation.saving ? "Saving…" : "Not saved yet") : statusText(saveState)}
              </span>
            )}
          </p>
        </div>
        <div className="pb-actions">
          {editable ? (
            <Button variant="secondary" icon disabled={!canUndo} onClick={undo} aria-label="Undo">
              <Undo2 className="ui-i" strokeWidth={1.75} aria-hidden />
            </Button>
          ) : null}
          {newTemplate ? (
            <Button variant="secondary" onClick={creation.discard}>
              Discard
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => void openPreview()}>
            <Eye className="ui-i" strokeWidth={1.75} aria-hidden />
            Preview
          </Button>
          {onPublish && !readOnly ? (
            <Button
              variant="primary"
              aria-describedby={problem ? "builder-publish-problem" : undefined}
              disabled={!editable || !online || conflict || Boolean(problem?.blocking)}
              onClick={() => void publish()}
            >
              {publishLabel}
            </Button>
          ) : null}
          {newTemplate && !small ? (
            <Button
              variant="primary"
              disabled={!online || creation.saving}
              onClick={() => void creation.save()}
            >
              Save template
            </Button>
          ) : null}
          {menu ? <OverflowMenu label="More actions" items={menu} /> : null}
        </div>
      </header>

      {saveProblem ? (
        <p className="pb-banner is-warn" role="alert">
          {saveProblem}
        </p>
      ) : null}

      {problem ? (
        <button
          type="button"
          id="builder-publish-problem"
          className={problem.blocking ? "pb-problem is-blocking" : "pb-problem"}
          data-testid="publish-problem"
          onClick={() => showProblem(problem)}
        >
          <TriangleAlert size={16} strokeWidth={2} aria-hidden />
          {problem.message}
        </button>
      ) : null}
      {!online ? (
        <p className="pb-banner is-warn" role="status">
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
        <p className="pb-banner is-warn" role="alert">
          Couldn&apos;t save your latest change.{" "}
          <button type="button" className="button-link" onClick={() => void flush()}>
            Retry
          </button>
        </p>
      ) : null}
      {readOnlyNote ? <div className="pb-banner">{readOnlyNote}</div> : null}
      {small && !readOnly ? (
        <p className="pb-banner" role="status" data-testid="builder-small-screen">
          <strong>Open on a larger screen to {newTemplate ? "build it" : "edit"}.</strong> The
          builder needs a window at least 1024 px wide.
          {newTemplate ? null : " You can still read the plan here."}
        </p>
      ) : null}
      {banner}

      {editable ? (
        // A new template on its way to the server stays as sent: a change made now would be lost.
        <div className="pb-edit" {...inertWhen(creation.saving)}>
          <div className="pb-bar">
            {onTabChange ? (
              <>
                <h2 className="sr-only">{training ? "Weekly schedule" : "Daily nutrition"}</h2>
                <Seg
                  aria-label="Part of the plan"
                  value={tab}
                  onChange={onTabChange}
                  options={[
                    { value: "workout", label: "Training" },
                    { value: "nutrition", label: "Nutrition" },
                  ]}
                />
              </>
            ) : (
              <h2>{training ? "Weekly schedule" : "Daily nutrition"}</h2>
            )}
            {training ? null : (
              <MealDayPicker options={mealDayOptions} value={mealDay} onChange={setPickedMealDay} />
            )}
            <span className="pb-bar-gap" />
            {training || meals.length === 0 ? null : (
              <Button
                variant="quiet"
                disabled={content.mealPrescriptions.length >= PLAN_COMPOSITION_LIMITS.meals}
                onClick={addNewMeal}
              >
                <Plus className="ui-i" strokeWidth={1.75} aria-hidden />
                Add meal
              </Button>
            )}
            <Seg
              aria-label="How much to show"
              value={everything ? "all" : "one"}
              onChange={(value) => {
                setAsk(null);
                (training ? setWholeWeek : setWholeDay)(value === "all");
              }}
              options={
                training
                  ? [
                      { value: "one", label: "Day editor" },
                      { value: "all", label: "Full week" },
                    ]
                  : [
                      { value: "one", label: "Meal editor" },
                      { value: "all", label: "Full day" },
                    ]
              }
            />
          </div>

          {training ? (
            wholeWeek ? (
              <TrainingWeek
                content={content}
                card={card}
                onOpen={(next, exerciseId) => {
                  openCard(next);
                  setWholeWeek(false);
                  const day = workoutsFor(content, next).find((candidate) =>
                    candidate.exercises.some((exercise) => exercise.id === exerciseId),
                  );
                  if (day) setActiveDayId(day.id);
                  focusSoon(
                    exerciseId
                      ? `[data-exercise="${exerciseId}"] .pb-in`
                      : '.pv-strip [aria-selected="true"]',
                  );
                }}
                onAdd={(next) => {
                  setWholeWeek(false);
                  if (workoutsFor(content, next).length === 0) {
                    addWorkout(Number(next));
                    return;
                  }
                  openCard(next);
                  openLibrary();
                }}
              />
            ) : (
              <TrainingDayEditor
                content={content}
                card={card}
                onCard={openCard}
                change={change}
                onActive={setActiveDayId}
                onAddWorkout={addWorkout}
                onAddExercise={(dayId) => {
                  setActiveDayId(dayId);
                  openLibrary();
                }}
                canRemoveLast={Boolean(onTabChange) && content.mealPrescriptions.length > 0}
                pickWeekday={ask ? { dayId: ask.id, ask: ask.count } : null}
                library={library}
              />
            )
          ) : wholeDay && meals.length > 0 ? (
            <MealDayBoard
              content={content}
              day={mealDay}
              mealId={activeMeal?.id ?? null}
              onOpen={(mealId) => {
                openMeal(mealId);
                setWholeDay(false);
                focusSoon('.pv-strip [aria-selected="true"]');
              }}
              onAdd={(mealId) => {
                openMeal(mealId);
                setWholeDay(false);
                openLibrary();
              }}
            />
          ) : (
            <MealDayEditor
              content={content}
              day={mealDay}
              mealId={activeMeal?.id ?? null}
              onMeal={openMeal}
              change={change}
              onAddMeal={addNewMeal}
              onAddFood={openLibrary}
              canRemoveLast={Boolean(onTabChange) && content.workoutDays.length > 0}
              pickDays={ask ? { mealId: ask.id, ask: ask.count } : null}
              library={library}
            />
          )}
        </div>
      ) : content.workoutDays.length + content.mealPrescriptions.length > 0 ? (
        <div data-testid="builder-readonly-summary">
          <PlanReadView
            key={tab}
            content={content}
            initialHalf={training ? "training" : "nutrition"}
            onShow={setReading}
          />
        </div>
      ) : (
        <p className="pv-rest">This plan is empty.</p>
      )}

      {notice && notice.content === content ? (
        <Toast
          message={notice.message}
          actionLabel="Undo"
          onAction={() => {
            setNotice(null);
            undo();
            focusSoon('.pv-strip [aria-selected="true"]');
          }}
          onDismiss={dismissNotice}
        />
      ) : null}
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
        <PlanPreview
          content={preview}
          clientName={clientName}
          planName={title}
          half={editable || !reading ? tab : reading.half === "training" ? "workout" : "nutrition"}
          weekday={editable || !reading ? dayOnScreen : reading.weekday}
          onClose={() => setPreview(null)}
        />
      ) : null}
      {newTemplate ? <SaveNewModal flow={creation} /> : null}
    </section>
  );
}
