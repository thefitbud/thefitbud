import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import type {
  ActivityFeedEvent,
  Checkin,
  ClientWorkspace,
  Exception as ClientException,
  ProgressMetricPoint,
  MealComplianceItem,
  TrainerNote,
  WeekReadModel,
  WorkspaceActivityItem,
  WorkoutAdherenceItem,
} from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatInstant,
  formatKcal,
  formatLocalDate,
  formatNumber,
  formatRelative,
  formatWeight,
  labelFor,
} from "@fitbud/core";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import { openForSentence } from "../lib/attentionRow";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Info,
  type LucideIcon,
} from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { useAuth } from "../auth/AuthProvider";
import {
  chipValueForActivity,
  mealChipLabel,
  workoutChipLabel,
} from "../components/activity/activityUtils";
import { Button as UiButton } from "../components/ui/Button";
import { ExceptionDrawer } from "../components/ExceptionDrawer";
import {
  compareReviewOrder,
  itemTitle,
} from "../components/side-panel/panelModel";
import { ErrorState } from "../components/StatePanels";
import { WeightCard } from "../components/MeasurementTrend";
import { StatusChip } from "../components/StatusChip";
import {
  RemindersDrawer,
  ResponsivenessPanel,
} from "../components/workspace/ResponsivenessPanel";
import { formatSetValue } from "../components/activity/ActivityRow";
import { WorkspaceDialog } from "../components/workspace/WorkspaceModals";
import { WeekCircle } from "../components/WeekCircle";
import { apiClient } from "../lib/api";
import { createIdempotencyKey } from "../lib/idempotency";
import { stage1Api } from "../lib/stage1-api";
import { isWorkspaceReadOnly } from "../hooks/useWorkspaceReadOnly";
import type { WorkspaceOutletContext } from "./workspaceContext";
import {
  StartChecklist,
  isGettingStarted,
} from "../components/workspace/StartChecklist";
import {
  checkinDueText,
  isCheckinPastDue,
} from "../lib/checkinDue";
import "./ClientOverviewPage.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const DAY_MS = 86_400_000;

function civilParts(date: string) {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

/** Monday of the civil week containing `date` (trainee-local YYYY-MM-DD). */
function mondayOfWeek(date: string): string {
  const { y, m, d } = civilParts(date);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const day = utc.getUTCDay(); // 0 Sun … 6 Sat
  const delta = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + delta);
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(utc.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function todayCivilUtc(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function weekdayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  const { y, m, d } = civilParts(date);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS[utc.getUTCDay()]!;
}

function dayNum(date: string): number {
  return civilParts(date).d;
}

/** Civil date `days` after `date` (YYYY-MM-DD, negative goes back). */
function addCivilDays(date: string, days: number): string {
  const { y, m, d } = civilParts(date);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

const WEEK_MS = 7 * DAY_MS;

/** Same current-week index as WorkspaceHeader; past weeks subtract the Monday offset. */
function coachingWeekNumber(
  startedAt: string | null | undefined,
  weekMonday: string,
  timeZone: string,
  nowMs = Date.now(),
): number | null {
  if (!startedAt) return null;
  const started = Date.parse(startedAt);
  if (Number.isNaN(started)) return null;
  const current = Math.max(1, Math.floor((nowMs - started) / WEEK_MS) + 1);
  const thisMonday = mondayOfWeek(formatLocalDate(new Date(nowMs), timeZone));
  const a = civilParts(thisMonday);
  const b = civilParts(weekMonday);
  const offsetWeeks = Math.round(
    (Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / WEEK_MS,
  );
  return Math.max(1, current + offsetWeeks);
}

function overviewActivityLabel(item: WorkspaceActivityItem): string {
  if (item.type === "meal") {
    return mealChipLabel(item.state) ?? labelFor("meal_assignment_status", item.state);
  }
  if (item.type === "workout") {
    if (item.state === "completed") return "Done";
    return workoutChipLabel(item.state) ?? labelFor("workout_assignment_status", item.state);
  }
  return labelFor("checkin_status", item.state);
}

type ChipTone = "critical" | "attention" | "positive" | "info" | "neutral";

function overviewActivityTone(item: WorkspaceActivityItem): ChipTone {
  if (item.type === "meal") {
    if (item.state === "confirmed" || item.state === "logged_later") return "positive";
    if (item.state === "overdue" || item.state === "pending") return "attention";
    return "neutral";
  }
  if (item.type === "workout") {
    if (item.state === "completed") return "positive";
    if (item.state === "missed") return "attention";
    return "neutral";
  }
  if (item.state === "reviewed") return "positive";
  if (item.state === "submitted") return "info";
  if (item.state === "overdue" || item.state === "due") return "attention";
  return "neutral";
}

function OverviewActivityChip({ item }: { item: WorkspaceActivityItem }) {
  const tone = overviewActivityTone(item);
  const Icon: LucideIcon =
    tone === "attention"
      ? AlertTriangle
      : tone === "positive"
        ? CheckCircle2
        : tone === "info"
          ? Info
          : CircleDashed;
  return (
    <span
      className={`status-chip status-chip-${tone}`}
      data-kind={item.type}
      data-value={chipValueForActivity(item)}
    >
      <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
      <span>{overviewActivityLabel(item)}</span>
    </span>
  );
}

type WeekDayView = WeekReadModel["days"][number];

function mealSlotsFor(day: WeekDayView) {
  if (day.mealSlots) return day.mealSlots;
  const assigned = day.mealsAssigned ?? 0;
  const logged = day.mealsLogged ?? 0;
  return Array.from({ length: assigned }, (_, i) =>
    i < logged ? ("logged" as const) : ("missed" as const),
  );
}

function mealCountLabel(day: WeekDayView, isToday: boolean): string | null {
  const assigned = day.mealsAssigned ?? mealSlotsFor(day).length;
  if (assigned === 0) return null;
  const slots = mealSlotsFor(day);
  if (slots.length > 0 && slots.every((slot) => slot === "upcoming")) {
    return `${slots.length} planned`;
  }
  const logged = day.mealsLogged ?? slots.filter((slot) => slot === "logged").length;
  const suffix = isToday && slots.some((slot) => slot === "later") ? " so far" : "";
  return `${logged} of ${assigned}${suffix}`;
}

/** Thin progress bar; the figures are printed beside it, never colour alone. */
function MacroBar({
  value,
  max,
  tone,
}: {
  value: number;
  max: number;
  tone: "kcal" | "protein" | "carbs" | "fat";
}) {
  const width = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="ov-bar" aria-hidden="true">
      <i className={`is-${tone}`} style={{ width: `${width}%` }} />
    </div>
  );
}

export function ClientOverviewPage() {
  const { relationshipId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const drawerId = params.get("exception");
  const reviewBtnRef = useRef<HTMLButtonElement | null>(null);
  /** Closing the review modal returns focus to the Review button (W13-6). */
  const closeReview = useCallback(() => {
    setParams({});
    window.setTimeout(() => reviewBtnRef.current?.focus(), 0);
  }, [setParams]);
  const { workspace, openWorkspaceModal, refreshEpoch, online = true } =
    useOutletContext<WorkspaceOutletContext>();
  /** Every open item for this client (the review modal walks the same list). */
  const [openItems, setOpenItems] = useState<ClientException[] | null>(null);
  useEffect(() => {
    if (!relationshipId) return;
    let cancelled = false;
    void apiClient
      .listExceptions(relationshipId)
      .then((res) => {
        if (!cancelled) setOpenItems(res.items.filter((i) => i.status !== "resolved"));
      })
      .catch(() => {
        // The card falls back to the most severe item from the workspace read model.
        if (!cancelled) setOpenItems(null);
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshEpoch, drawerId]);
  // The client's latest changed set (planned next to logged), from the same
  // feed as Home and Activity. An extra: if it cannot be read, the card is hidden.
  const [latestChange, setLatestChange] = useState<Pick<
    ActivityFeedEvent,
    "type" | "summary" | "occurredAt" | "setChange"
  > | null>(null);
  useEffect(() => {
    if (!relationshipId) return;
    let cancelled = false;
    void Promise.resolve()
      .then(() => stage1Api.getActivityFeed({ rid: relationshipId, limit: 1, changes: true }))
      .then((feed) => {
        if (cancelled) return;
        const latest = (feed as unknown as { events: ActivityFeedEvent[] }).events[0];
        setLatestChange(latest ?? null);
      })
      .catch(() => {
        if (!cancelled) setLatestChange(null);
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshEpoch]);
  const { me } = useAuth();
  const viewerTz = me?.timezone ?? "Asia/Kolkata";
  const thisWeekMonday = mondayOfWeek(todayCivilUtc());
  const [weekStart, setWeekStart] = useState(thisWeekMonday);
  const [selectedDate, setSelectedDate] = useState(todayCivilUtc());
  const [week, setWeek] = useState<WeekReadModel | null>(null);
  const [notes, setNotes] = useState<TrainerNote[]>([]);
  const [weekError, setWeekError] = useState(false);

  // Reminders details open as the shared modal; `useDialog` returns focus to Details on close.
  const [remindersOpen, setRemindersOpen] = useState(false);
  const closeReminders = useCallback(() => setRemindersOpen(false), []);

  const [noteBusyId, setNoteBusyId] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [notePendingDelete, setNotePendingDelete] = useState<TrainerNote | null>(
    null,
  );
  const [notesLoadError, setNotesLoadError] = useState<{
    message: string;
    requestId: string | null;
  } | null>(null);

  const loadNotes = useCallback(() => {
    if (!relationshipId) return;
    void apiClient
      .listTrainerNotes(relationshipId)
      .then((res) => {
        setNotesLoadError(null);
        setNotes(res.items.slice(0, 3));
      })
      .catch((err: unknown) => {
        setNotes([]);
        const apiError = err instanceof ApiClientError ? err : null;
        const rid = apiError?.requestId;
        setNotesLoadError({
          message: apiError?.message ?? "Could not load notes.",
          requestId: rid && rid !== "unknown" ? rid : null,
        });
      });
  }, [relationshipId]);

  async function makeNotePrivate(note: TrainerNote) {
    setNoteBusyId(note.id);
    setNoteError(null);
    try {
      await stage1Api.patchTrainerNote(
        relationshipId,
        note.id,
        { visibility: "private" },
        createIdempotencyKey(),
      );
      loadNotes();
    } catch (err) {
      setNoteError(
        userFacingMessage(err, { fallback: "Could not update note." }),
      );
    } finally {
      setNoteBusyId(null);
    }
  }

  async function confirmDeleteNote() {
    const note = notePendingDelete;
    if (!note) return;
    setNotePendingDelete(null);
    setNoteBusyId(note.id);
    setNoteError(null);
    try {
      await apiClient.deleteTrainerNote(relationshipId, note.id);
      loadNotes();
    } catch (err) {
      setNoteError(
        userFacingMessage(err, { fallback: "Could not delete note." }),
      );
    } finally {
      setNoteBusyId(null);
    }
  }

  const workspaceLoaded = workspace != null;
  const endedWorkspace = isWorkspaceReadOnly(workspace);

  const loadWeek = useCallback(
    (start: string) => {
      if (!relationshipId) return;
      setWeekError(false);
      void stage1Api
        .getWorkspaceWeek(relationshipId, start)
        .then((model) => {
          setWeek(model);
          setSelectedDate((prev) => {
            const inWeek = (date: string) =>
              model.days.some((day) => day.date === date);
            const nutritionDay = model.todayNutrition?.date;
            // Prefer trainee-local today when this payload is the current week.
            // Browser-local today can disagree across the IST/UTC date line.
            if (
              nutritionDay &&
              inWeek(nutritionDay) &&
              mondayOfWeek(nutritionDay) === model.start
            ) {
              if (!inWeek(prev) || prev === todayCivilUtc()) {
                return nutritionDay;
              }
              return prev;
            }
            if (inWeek(prev)) return prev;
            return model.days[model.days.length - 1]?.date ?? prev;
          });
        })
        .catch(() => {
          setWeek(null);
          setWeekError(true);
        });
    },
    [relationshipId],
  );

  useEffect(() => {
    if (!relationshipId || !workspaceLoaded) return;
    loadNotes();
    // Frame 179: an ended client's Overview has no live week, so skip the fetch.
    if (endedWorkspace) return;
    loadWeek(weekStart);
  }, [
    relationshipId,
    refreshEpoch,
    loadNotes,
    workspaceLoaded,
    endedWorkspace,
    weekStart,
    loadWeek,
  ]);

  if (!workspace) {
    return (
      <p className="muted" data-testid="screen-TW-09">
        Loading overview…
      </p>
    );
  }

  const { header, overview, plan } = workspace;
  const version = plan.version;
  const planStartsLater =
    version?.effectiveFrom != null &&
    Date.parse(version.effectiveFrom) > Date.now();
  const ended = isWorkspaceReadOnly(workspace);
  const coachingReady =
    ended ||
    header.onboardingStatus === "active" ||
    header.onboardingStatus === "coaching_ready";
  const firstName = header.traineeDisplayName.split(" ")[0] ?? "Client";

  if (!coachingReady) {
    return (
      <div className="overview-guided" data-testid="screen-TW-09">
        <StartChecklist workspace={workspace} relationshipId={relationshipId} />
      </div>
    );
  }

  if (ended) {
    return (
      <EndedOverviewBody
        workspace={workspace}
        relationshipId={relationshipId}
        refreshEpoch={refreshEpoch}
        viewerTz={viewerTz}
        latestNote={notes[0] ?? null}
        notesLoadError={notesLoadError}
        onRetryNotes={loadNotes}
      />
    );
  }

  const openEx = overview.openException;
  const attentionRows: Array<
    Pick<
      ClientException,
      "id" | "type" | "severity" | "status" | "summary" | "detectedAt"
    > &
      Partial<Pick<ClientException, "details">>
  > =
    openItems && openItems.length > 0
      ? [...openItems].sort(compareReviewOrder)
      : openEx
        ? [openEx]
        : [];
  const topItem = attentionRows[0];
  const topTitle = topItem ? itemTitle({ details: null, ...topItem }) : "";
  const notedCount = attentionRows.filter(
    (row) => row.status === "acknowledged",
  ).length;
  const nutrition = week?.todayNutrition;
  const traineeTz = resolveTraineeTimezone(header).timezone;
  const todayDate =
    nutrition?.date ?? formatLocalDate(new Date(), traineeTz);
  const currentWeekMonday = mondayOfWeek(todayDate);
  const weekEnd = week?.days[week.days.length - 1]?.date;
  const isCurrentWeek = weekStart === currentWeekMonday;
  const weekNumber = coachingWeekNumber(
    header.startedAt,
    weekStart,
    traineeTz,
  );
  const coachingStartMonday = header.startedAt
    ? mondayOfWeek(formatLocalDate(new Date(header.startedAt), traineeTz))
    : null;
  const canGoPrev =
    coachingStartMonday == null || weekStart > coachingStartMonday;
  const canGoNext = !isCurrentWeek;
  const selectedDay =
    week?.days.find((day) => day.date === selectedDate) ?? null;
  const showNutritionRings =
    nutrition != null && selectedDate === nutrition.date;
  const selectedMealLabel = selectedDay
    ? mealCountLabel(selectedDay, selectedDate === todayDate)
    : null;
  const goToWeek = (nextMonday: string, preferredDate?: string) => {
    const clamped =
      coachingStartMonday && nextMonday < coachingStartMonday
        ? coachingStartMonday
        : nextMonday > currentWeekMonday
          ? currentWeekMonday
          : nextMonday;
    setWeekStart(clamped);
    setWeek(null);
    if (preferredDate && mondayOfWeek(preferredDate) === clamped) {
      setSelectedDate(preferredDate);
    } else if (clamped === currentWeekMonday) {
      setSelectedDate(todayDate);
    } else {
      setSelectedDate(addCivilDays(clamped, 6));
    }
  };

  const stepDay = (delta: number) => {
    const next = addCivilDays(selectedDate, delta);
    const nextMonday = mondayOfWeek(next);
    if (nextMonday !== weekStart) {
      if (coachingStartMonday && nextMonday < coachingStartMonday) return;
      if (nextMonday > currentWeekMonday) return;
      goToWeek(nextMonday, next);
      return;
    }
    setSelectedDate(next);
  };

  const configured = workspace.configuration.configuration;
  // The Plan card describes the plan itself: the days it schedules, not the
  // target typed in coaching setup, which can differ (D-WEB-13).
  const planDays = plan.version?.content.workoutDays ?? [];
  const scheduledDays = planDays.filter((day) => day.weekday != null).length;
  const sessionsPerWeek = plan.version
    ? scheduledDays || planDays.length
    : configured?.workout.sessionsPerWeek;
  const mealsPerDay = plan.version
    ? plan.version.content.mealPrescriptions.length
    : configured?.nutrition.mealsPerDay;
  const gettingStarted = isGettingStarted(workspace);
  // Before coaching is active there is no week to show, only the steps left.
  const showWeek = header.onboardingStatus === "active" || plan.version != null;
  // Both week totals stop at today (the API's workout total already does), so
  // meals still to come are not read as meals not logged (D-WEB-13).
  const mealsSoFar = (() => {
    const total = week?.meals ?? { logged: 0, assigned: 0 };
    if (!week || !isCurrentWeek) return total;
    const soFar = { logged: 0, assigned: 0 };
    for (const day of week.days) {
      if (day.mealsLogged == null || day.mealsAssigned == null) return total;
      if (day.date > todayDate) continue;
      soFar.logged += day.mealsLogged;
      soFar.assigned += day.mealsAssigned;
    }
    return soFar;
  })();
  const planWorkoutsLabel =
    sessionsPerWeek != null && sessionsPerWeek > 0
      ? `${sessionsPerWeek} a week`
      : null;
  const planMealsLabel =
    mealsPerDay != null && mealsPerDay > 0
      ? `${mealsPerDay} a day${
          nutrition?.assigned?.kcal
            ? ` · ${formatKcal(nutrition.assigned.kcal)}`
            : ""
        }`
      : null;

  return (
    <div className="overview-grid" data-testid="screen-TW-09">
      <div className="overview-main">
        {gettingStarted ? (
          <StartChecklist
            workspace={workspace}
            relationshipId={relationshipId}
          />
        ) : null}
        {topItem ? (
          <section className="ov-card ov-attention" data-testid="ov-attention">
            <div className="ov-card-h">
              <h2 className="t-h3">Needs attention</h2>
            </div>
            <div className="ov-att">
              <span
                className={`ov-att-ico is-${topItem.severity}`}
                aria-hidden="true"
              >
                {topItem.severity === "critical" ? (
                  <AlertOctagon size={20} strokeWidth={1.75} />
                ) : (
                  <AlertTriangle size={20} strokeWidth={1.75} />
                )}
              </span>
              <div className="ov-att-tx">
                <b>
                  {attentionRows.length === 1
                    ? "1 item needs attention"
                    : `${attentionRows.length} items need attention`}
                </b>
                <span title={topTitle}>
                  Most severe: {topTitle} · {openForSentence(
                    Math.floor((Date.now() - Date.parse(topItem.detectedAt)) / 60_000),
                  )}
                  {notedCount > 0 ? ` · ${notedCount} noted by you` : ""}
                </span>
              </div>
              <StatusChip kind="severity" value={topItem.severity} />
              <UiButton
                variant="quiet"
                disabled={!online}
                onClick={(e) => {
                  reviewBtnRef.current = e.currentTarget;
                  setParams({ exception: topItem.id });
                }}
              >
                Review
              </UiButton>
            </div>
          </section>
        ) : null}

        {showWeek ? (
        <section className="ov-card">
          <div className="ov-card-h">
            <div className="ov-week-head">
              <div className="ov-week-head-main">
                <div>
                  <h2 className="t-h3">
                    {isCurrentWeek
                      ? "This week"
                      : weekNumber != null
                        ? `Week ${weekNumber}`
                        : "Week"}
                  </h2>
                  {week ? (
                    <div className="t-cap muted ov-week-range">
                      {formatCivilDate(week.start)}
                      {weekEnd ? ` – ${formatCivilDate(weekEnd)}` : ""}
                      {isCurrentWeek && weekNumber != null
                        ? ` · week ${weekNumber}`
                        : ""}
                    </div>
                  ) : null}
                </div>
                <div className="ov-wnav" aria-label="Week">
                  <button
                    type="button"
                    className="ov-wnav-btn"
                    aria-label="Previous week"
                    disabled={!canGoPrev}
                    onClick={() => goToWeek(addCivilDays(weekStart, -7))}
                  >
                    <ChevronLeft size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="ov-wnav-btn"
                    aria-label="Next week"
                    disabled={!canGoNext}
                    onClick={() => goToWeek(addCivilDays(weekStart, 7))}
                  >
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                  {!isCurrentWeek ? (
                    <button
                      type="button"
                      className="ov-wnav-pill"
                      onClick={() => goToWeek(currentWeekMonday, todayDate)}
                    >
                      This week
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="ov-legend" aria-label="Legend">
                <span>
                  <i className="is-workout-done" />
                  Workout done
                </span>
                <span>
                  <i className="is-workout-missed" />
                  Missed
                </span>
                {week?.days.some((day) => day.workoutSkipped) ? (
                  <span>
                    <i className="is-workout-skipped" />
                    Skipped
                  </span>
                ) : null}
                <span>
                  <i className="is-meal-logged" />
                  Meal logged
                </span>
                <span>
                  <i className="is-meal-no" />
                  Not logged
                </span>
              </div>
            </div>
          </div>
          {week ? (
            <>
              <div className="ov-week" role="list" aria-label="Week consistency">
                {week.days.map((day) => {
                  const isToday = todayDate === day.date;
                  const isSelected = selectedDate === day.date;
                  const slots = mealSlotsFor(day);
                  const countLabel = mealCountLabel(day, isToday);
                  const label = day.workoutLabel ?? "Rest";
                  const isRestLabel = day.state === "rest" || label === "Rest";
                  return (
                    <div
                      key={day.date}
                      className={`ov-day${isToday ? " is-today" : ""}${
                        isSelected ? " is-selected" : ""
                      }`}
                      role="listitem"
                    >
                      <button
                        type="button"
                        className="ov-day-btn"
                        aria-pressed={isSelected}
                        aria-label={formatCivilDate(day.date)}
                        onClick={() => setSelectedDate(day.date)}
                      >
                        <div className="ov-dn">
                          {weekdayLabel(day.date, todayDate)}
                        </div>
                        <div className="ov-dd">{dayNum(day.date)}</div>
                        {/* D-W7-10: the API day-state as is; a started past day is partial, unlogged today is To do. */}
                        <WeekCircle state={day.state} skipped={day.workoutSkipped} className="ov-wk" />
                        <div className={`ov-wl${isRestLabel ? " is-muted" : ""}`}>
                          {label}
                        </div>
                        <div className="ov-meals" aria-hidden="true">
                          {slots.map((slot, index) => (
                            <i key={index} className={`is-${slot}`} />
                          ))}
                        </div>
                        <div className="ov-ml">{countLabel ?? "\u00a0"}</div>
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="ov-stats">
                <div className="ov-stat">
                  <div className="ov-stat-v">
                    {week.workouts.completed}{" "}
                    <small>of {week.workouts.assigned}</small>
                  </div>
                  <div className="ov-stat-l">
                    {isCurrentWeek ? "Workouts done so far" : "Workouts done"}
                  </div>
                </div>
                <div className="ov-stat">
                  <div className="ov-stat-v">
                    {mealsSoFar.logged}{" "}
                    <small>of {mealsSoFar.assigned}</small>
                  </div>
                  <div className="ov-stat-l">
                    {isCurrentWeek ? "Meals logged so far" : "Meals logged"}
                  </div>
                </div>
                <div className="ov-stat">
                  <div className="ov-stat-v">
                    {overview.pendingReviewCheckin
                      ? formatCivilDate(
                          overview.pendingReviewCheckin.localDate,
                          { includeWeekday: true },
                        ).split(" ")[0]
                      : overview.nextCheckin
                        ? formatCivilDate(overview.nextCheckin.localDate, {
                            includeWeekday: true,
                          }).split(" ")[0]
                        : "—"}
                  </div>
                  <div className="ov-stat-l">
                    {overview.pendingReviewCheckin
                      ? "Check-in submitted"
                      : overview.nextCheckin
                        ? isCheckinPastDue(
                            overview.nextCheckin.localDate,
                            todayDate,
                          )
                          ? "Check-in still due"
                          : "Next check-in"
                        : "No check-in"}
                  </div>
                </div>
              </div>
            </>
          ) : weekError ? (
            <p className="form-error" role="alert">
              Could not load this week.{" "}
              <UiButton
                variant="ghost"
                size="sm"
                onClick={() => loadWeek(weekStart)}
              >
                Retry
              </UiButton>
            </p>
          ) : (
            <p className="muted">Loading week…</p>
          )}
        </section>
        ) : null}

        {showWeek && week ? (
          <section className="ov-card ov-food" data-testid="ov-food">
            <div className="ov-card-h">
              <h2 className="t-h3">
                {selectedDate === todayDate ? "Today\u2019s food" : "Food"}
              </h2>
              <div className="ov-food-nav">
                <span className="t-cap muted">
                  {formatCivilDate(selectedDate)}
                </span>
                <div className="ov-dnav" aria-label="Day">
                  <button
                    type="button"
                    className="ov-dnav-btn"
                    aria-label={`Previous day, ${formatCivilDate(addCivilDays(selectedDate, -1))}`}
                    disabled={
                      coachingStartMonday != null &&
                      addCivilDays(selectedDate, -1) < coachingStartMonday
                    }
                    onClick={() => stepDay(-1)}
                  >
                    <ChevronLeft size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="ov-dnav-btn"
                    aria-label={
                      selectedDate >= todayDate
                        ? "Next day"
                        : `Next day, ${formatCivilDate(addCivilDays(selectedDate, 1))}`
                    }
                    disabled={selectedDate >= todayDate}
                    onClick={() => stepDay(1)}
                  >
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                </div>
                <Link
                  className="text-link ov-food-link"
                  to={`/clients/${relationshipId}/activity?date=${selectedDate}`}
                >
                  Review day
                  <ChevronRight size={14} strokeWidth={1.75} aria-hidden />
                </Link>
              </div>
            </div>
            {showNutritionRings && nutrition ? (
              <div className="ov-food-body">
                <div className="ov-food-kcal">
                  <b>{formatNumber(nutrition.logged.kcal)}</b>
                  <span>
                    {nutrition.assigned?.kcal
                      ? `of ${formatNumber(nutrition.assigned.kcal)} kcal planned`
                      : "kcal logged"}
                  </span>
                </div>
                <MacroBar
                  value={nutrition.logged.kcal}
                  max={nutrition.assigned?.kcal ?? 0}
                  tone="kcal"
                />
                <div className="ov-macros">
                  {(
                    [
                      ["Protein", nutrition.logged.proteinG, nutrition.assigned?.proteinG, "protein"],
                      ["Carbs", nutrition.logged.carbsG, nutrition.assigned?.carbsG, "carbs"],
                      ["Fat", nutrition.logged.fatG, nutrition.assigned?.fatG, "fat"],
                    ] as const
                  ).map(([label, logged, planned, tone]) => (
                    <div className="ov-macro" key={label}>
                      <div className="ov-macro-h">
                        <span>{label}</span>
                        <b>
                          {formatNumber(logged)}
                          {planned ? ` / ${formatNumber(planned)}` : ""} g
                        </b>
                      </div>
                      <MacroBar value={logged} max={planned ?? 0} tone={tone} />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="muted ov-pad">
                {selectedMealLabel
                  ? `Nutrition logged · ${selectedMealLabel} meals`
                  : "Nutrition logged"}
              </p>
            )}
          </section>
        ) : null}

        {latestChange ? (
          <section className="ov-card" data-testid="ov-latest-change">
            <div className="ov-card-h">
              <h2 className="t-h3">Latest change</h2>
              <Link
                className="text-link"
                to={
                  latestChange.setChange
                    ? `/clients/${relationshipId}/activity?type=workout&item=workout:${latestChange.setChange.assignmentId}`
                    : `/clients/${relationshipId}/activity`
                }
              >
                View in Activity
              </Link>
            </div>
            <p className="ov-pad">
              {latestChange.setChange ? (
                <>
                  <b>
                    {latestChange.setChange.exerciseName} · set {latestChange.setChange.setOrder}
                  </b>
                  <span className="muted s">
                    Planned {formatSetValue(latestChange.setChange.planned)} · Logged{" "}
                    {formatSetValue(latestChange.setChange.logged)} ·{" "}
                    {formatInstant(latestChange.occurredAt, viewerTz)}
                  </span>
                </>
              ) : (
                <>
                  <b>{latestChange.summary}</b>
                  <span className="muted s">{formatInstant(latestChange.occurredAt, viewerTz)}</span>
                </>
              )}
            </p>
          </section>
        ) : null}

        <section className="ov-card">
          <div className="ov-card-h">
            <h2 className="t-h3">Recent activity</h2>
            <Link
              className="text-link"
              to={`/clients/${relationshipId}/activity`}
            >
              View all activity
            </Link>
          </div>
          {overview.recentActivity.length === 0 ? (
            <p className="muted ov-pad">
              No activity logged yet. Activity appears once {firstName} starts
              logging.
            </p>
          ) : (
            <ul className="ov-activity">
              {overview.recentActivity.slice(0, 5).map((item) => (
                <li key={`${item.type}:${item.id}`}>
                  <div>
                    <b>{item.title}</b>
                    <span className="muted s">
                      {labelFor("workspace_activity_type", item.type)}
                    </span>
                  </div>
                  <OverviewActivityChip item={item} />
                  <time
                    className="ov-when"
                    title={formatInstant(item.occurredAt, viewerTz)}
                    dateTime={item.occurredAt}
                  >
                    {formatCivilDate(item.localDate)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="overview-side">
        <WeightCard
          progressHref={`/clients/${relationshipId}/progress`}
          points={overview.progress.measurements
            .filter((m) => m.type === "body_weight_kg")
            .map((m) => ({
              id: m.id,
              value: m.value,
              unit: m.unit,
              observedAt: m.observedAt,
            }))}
        />

        {overview.pendingReviewCheckin || overview.nextCheckin ? (
          <section className="ov-card ov-side">
            {(() => {
              const checkin =
                overview.pendingReviewCheckin ?? overview.nextCheckin!;
              return (
                <>
                  <div className="ov-side-h">
                    <h3>
                      {overview.pendingReviewCheckin ||
                      isCheckinPastDue(checkin.localDate, todayDate)
                        ? "Check-in"
                        : "Next check-in"}
                    </h3>
                    <Link
                      className="text-link"
                      to={`/clients/${relationshipId}/check-ins/${checkin.id}`}
                    >
                      Open
                    </Link>
                  </div>
                  <div className="ov-big">
                    {labelFor("checkin_status", checkin.status)} check-in
                  </div>
                  <div className="ov-sub">
                    {overview.pendingReviewCheckin
                      ? formatCivilDate(checkin.localDate)
                      : checkinDueText(checkin.localDate, todayDate)}
                    {checkin.status === "submitted"
                      ? " · waiting for your review"
                      : ""}
                  </div>
                </>
              );
            })()}
          </section>
        ) : null}

        {plan.plan && version ? (
          <section className="ov-card ov-side">
            <div className="ov-side-h">
              <h3>Plan</h3>
              <Link
                className="text-link"
                to={`/clients/${relationshipId}/plan`}
              >
                Open plan
              </Link>
            </div>
            <div className="ov-big">{plan.plan.title}</div>
            <div className="ov-sub">
              {planStartsLater ? "Starts" : "Since"}{" "}
              {version.effectiveFrom
                ? formatCivilDate(
                    formatLocalDate(
                      new Date(version.effectiveFrom),
                      resolveTraineeTimezone(header).timezone,
                    ),
                  )
                : "—"}{" "}
              · Version {version.versionNumber}
            </div>
            {header.hasCustomMealTimes ? (
              <div className="ov-sub">Custom meal times</div>
            ) : null}
            {planWorkoutsLabel ? (
              <div className="ov-kv">
                <span>Workouts</span>
                <b>{planWorkoutsLabel}</b>
              </div>
            ) : null}
            {planMealsLabel ? (
              <div className="ov-kv">
                <span>Meals</span>
                <b>{planMealsLabel}</b>
              </div>
            ) : null}
          </section>
        ) : (
          <section className="ov-card ov-side">
            <div className="ov-side-h">
              <h3>Plan</h3>
            </div>
            <div className="ov-big">No plan yet</div>
            <Link
              className="ui-btn ui-btn-secondary ov-setup-plan"
              to={`/clients/${relationshipId}/plan`}
            >
              Set up plan
            </Link>
          </section>
        )}

        <section className="ov-card ov-side">
          <div className="ov-side-h">
            <h3>Reminders</h3>
            <UiButton
              variant="ghost"
              size="sm"
              aria-haspopup="dialog"
              aria-expanded={remindersOpen}
              onClick={() => setRemindersOpen(true)}
            >
              Details
            </UiButton>
          </div>
          <ResponsivenessPanel
            relationshipId={relationshipId}
            refreshEpoch={refreshEpoch}
            compact
            gender={header.traineeProfile.gender}
            traineeFirstName={firstName}
            clientWhatsappE164={header.clientWhatsappE164}
          />
        </section>

        {header.renewalState && header.renewalState !== "current" ? (
          <section className="ov-card ov-side">
            <div className="ov-side-h">
              <h3>Renewal</h3>
              <Link
                className="text-link"
                to={`/clients/${relationshipId}/configure`}
              >
                Open settings
              </Link>
            </div>
            <StatusChip kind="renewal" value={header.renewalState} />
          </section>
        ) : null}

        <section className="ov-card ov-side">
          <div className="ov-side-h">
            <h3>Coach notes</h3>
            <UiButton
              variant="ghost"
              size="sm"
              disabled={!online}
              onClick={() => openWorkspaceModal({ type: "note" })}
            >
              Add note
            </UiButton>
          </div>
          {noteError ? (
            <p className="form-error" role="alert">
              {noteError}
            </p>
          ) : null}
          {notesLoadError ? (
            <ErrorState
              kind="server"
              title="We couldn't load notes"
              message={notesLoadError.message}
              requestId={notesLoadError.requestId}
              onRetry={loadNotes}
              screenId="TW-09"
            />
          ) : notes.length === 0 ? (
            <p className="muted">No notes yet</p>
          ) : (
            <ul className="ov-notes">
              {notes.map((note) => (
                <li key={note.id}>
                  <p>{note.body}</p>
                  <div className="ov-note-meta">
                    <span
                      className={`note-vis-badge is-${note.visibility === "client" ? "client" : "private"}`}
                    >
                      {labelFor("trainer_note_visibility", note.visibility)}
                    </span>
                    <time dateTime={note.createdAt}>
                      {formatRelative(note.createdAt)}
                    </time>
                  </div>
                  <div className="ov-note-actions">
                    <UiButton
                      variant="ghost"
                      size="sm"
                      disabled={!online || noteBusyId === note.id}
                      onClick={() => openWorkspaceModal({ type: "note", note })}
                    >
                      Edit
                    </UiButton>
                    {note.visibility === "client" ? (
                      <UiButton
                      variant="ghost"
                      size="sm"
                      disabled={!online || noteBusyId === note.id}
                      onClick={() => void makeNotePrivate(note)}
                    >
                      Make private
                    </UiButton>
                    ) : null}
                    <UiButton
                      variant="ghost"
                      size="sm"
                      disabled={!online || noteBusyId === note.id}
                      onClick={() => setNotePendingDelete(note)}
                    >
                      Delete
                    </UiButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>

      {notePendingDelete ? (
        <WorkspaceDialog
          screenId="screen-TW-34-delete"
          title="Delete this note?"
          onClose={() => setNotePendingDelete(null)}
          footer={
            <>
              <span className="ui-sp" />
              <UiButton variant="secondary" onClick={() => setNotePendingDelete(null)}>
                Cancel
              </UiButton>
              <UiButton
                variant="danger"
                disabled={!online}
                onClick={() => void confirmDeleteNote()}
              >
                Delete note
              </UiButton>
            </>
          }
        >
          <p className="muted">This cannot be undone.</p>
        </WorkspaceDialog>
      ) : null}

      {remindersOpen ? (
        <RemindersDrawer
          relationshipId={relationshipId}
          traineeName={header.traineeDisplayName}
          gender={header.traineeProfile.gender}
          clientWhatsappE164={header.clientWhatsappE164}
          timeZone={resolveTraineeTimezone(header).timezone}
          refreshEpoch={refreshEpoch}
          onClose={closeReminders}
        />
      ) : null}

      {drawerId ? (
        <ExceptionDrawer
          variant="modal"
          exceptionId={drawerId}
          relationshipId={relationshipId}
          onClose={closeReview}
        />
      ) : null}
    </div>
  );
}

/* —— Frame 179: ended client's read-only Overview body (Z8-20) —— */

const MINUS = "−";

/** "68.2 kg → 65.1 kg · −3.1 kg"; one weigh-in shows just that value. */
function weightLine(
  first: ProgressMetricPoint,
  last: ProgressMetricPoint,
): string {
  if (first === last) return formatWeight(first.value);
  const delta = Math.round((last.value - first.value) * 10) / 10;
  const sign = delta > 0 ? "+" : delta < 0 ? MINUS : "";
  return `${formatWeight(first.value)} → ${formatWeight(last.value)} · ${sign}${formatWeight(Math.abs(delta))}`;
}

const WORKOUT_DONE = new Set<WorkoutAdherenceItem["status"]>([
  "completed",
  "modified",
]);
/** Same "logged" rule as the week read model (a skip is a logged answer). */
const MEAL_LOGGED = new Set<MealComplianceItem["status"]>([
  "confirmed",
  "modified",
  "logged_later",
  "skipped",
]);
const CHECKIN_SUBMITTED = new Set<Checkin["status"]>(["submitted", "reviewed"]);

type EndedData = {
  /** Weight for the coached range: oldest first, one point per local date. */
  weights: ProgressMetricPoint[];
  workouts: WorkoutAdherenceItem[];
  meals: MealComplianceItem[];
  checkins: Checkin[];
};

async function loadAllCheckins(
  relationshipId: string,
  fromDate: string,
  toDate: string,
): Promise<Checkin[]> {
  const items: Checkin[] = [];
  let cursor: string | undefined;
  // Bounded: a coaching period has at most a few dozen check-ins.
  for (let page = 0; page < 10; page += 1) {
    const res = await apiClient.listCheckins(relationshipId, {
      fromDate,
      toDate,
      cursor,
      limit: 100,
    });
    items.push(...res.items);
    if (!res.nextCursor) break;
    cursor = res.nextCursor;
  }
  return items;
}

const endedRowsStyle = {
  display: "grid",
  gap: "0.75rem",
  margin: 0,
  padding: "0.5rem 1.25rem 1.5rem 2rem",
} as const;
const endedRowStyle = {
  display: "grid",
  gridTemplateColumns: "minmax(7rem, 11rem) minmax(0, 1fr)",
  gap: "1rem",
  alignItems: "baseline",
} as const;
const endedLabelStyle = {
  margin: 0,
  fontSize: "0.875rem",
  color: "var(--ink-500)",
} as const;
const endedValueStyle = {
  margin: 0,
  fontSize: "0.875rem",
  color: "var(--deep-navy)",
  fontVariantNumeric: "tabular-nums",
} as const;

function EndedRows({ label, rows }: { label: string; rows: Array<[string, string]> }) {
  return (
    <dl aria-label={label} style={endedRowsStyle}>
      {rows.map(([rowLabel, value]) => (
        <div key={rowLabel} style={endedRowStyle}>
          <dt style={endedLabelStyle}>{rowLabel}</dt>
          <dd style={endedValueStyle}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EndedOverviewBody({
  workspace,
  relationshipId,
  refreshEpoch,
  viewerTz,
  latestNote,
  notesLoadError,
  onRetryNotes,
}: {
  workspace: ClientWorkspace;
  relationshipId: string;
  refreshEpoch: number;
  viewerTz: string;
  latestNote: TrainerNote | null;
  notesLoadError: { message: string; requestId: string | null } | null;
  onRetryNotes: () => void;
}) {
  const { header, plan } = workspace;
  const traineeTz = resolveTraineeTimezone(header).timezone;
  const startedAt = header.startedAt ?? null;
  const endedAt = header.endedAt ?? null;
  const startDate = startedAt
    ? formatLocalDate(new Date(startedAt), traineeTz)
    : null;
  const endDate = endedAt ? formatLocalDate(new Date(endedAt), traineeTz) : null;
  const lastWeekStart = endDate ? addCivilDays(endDate, -6) : null;

  const [data, setData] = useState<EndedData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!startedAt || !endedAt || !startDate || !endDate || !lastWeekStart) {
      return;
    }
    let cancelled = false;
    setLoadError(null);
    void Promise.all([
      apiClient.getProgressMetrics(relationshipId, {
        keys: ["weight"],
        range: "custom",
        from: startDate,
        to: endDate,
      }),
      apiClient.getWorkoutAdherence(relationshipId, {
        fromDate: startDate,
        toDate: endDate,
      }),
      apiClient.getMealCompliance(relationshipId, {
        fromDate: lastWeekStart,
        toDate: endDate,
      }),
      loadAllCheckins(relationshipId, startDate, endDate),
    ])
      .then(([metrics, adherence, compliance, checkins]) => {
        if (cancelled) return;
        setData({
          weights:
            metrics.series.find((series) => series.key === "weight")?.points ??
            [],
          workouts: adherence.items,
          meals: compliance.items,
          checkins,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setData(null);
        setLoadError(
          userFacingMessage(err, { fallback: "Could not load the coaching summary." }),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [
    relationshipId,
    refreshEpoch,
    attempt,
    startedAt,
    endedAt,
    startDate,
    endDate,
    lastWeekStart,
  ]);

  const range = (from: string, to: string) =>
    `${formatCivilDate(from)} — ${formatCivilDate(to)}`;

  const summaryRows: Array<[string, string]> = [];
  const lastWeekRows: Array<[string, string]> = [];
  if (data && lastWeekStart) {
    const firstWeight = data.weights[0];
    const lastWeight = data.weights[data.weights.length - 1];
    if (firstWeight && lastWeight) {
      summaryRows.push(["Weight", weightLine(firstWeight, lastWeight)]);
    }
    if (data.workouts.length > 0) {
      const done = data.workouts.filter((w) => WORKOUT_DONE.has(w.status)).length;
      summaryRows.push(["Workouts", `${done} of ${data.workouts.length}`]);
    }
    // A check-in still scheduled was never due, so it is not counted.
    const dueCheckins = data.checkins.filter((c) => c.status !== "scheduled");
    if (dueCheckins.length > 0) {
      const submitted = dueCheckins.filter((c) =>
        CHECKIN_SUBMITTED.has(c.status),
      ).length;
      summaryRows.push(["Check-ins", `${submitted} of ${dueCheckins.length}`]);
    }

    const weekWorkouts = data.workouts.filter(
      (w) => w.localDate >= lastWeekStart,
    );
    if (weekWorkouts.length > 0) {
      const done = weekWorkouts.filter((w) => WORKOUT_DONE.has(w.status)).length;
      lastWeekRows.push(["Workouts", `${done} of ${weekWorkouts.length}`]);
    }
    if (data.meals.length > 0) {
      const logged = data.meals.filter((m) => MEAL_LOGGED.has(m.status)).length;
      lastWeekRows.push(["Meals logged", `${logged} of ${data.meals.length}`]);
    }
    // Only a check-in inside this week; an older one is left out.
    const lastCheckin = data.checkins
      .filter(
        (c) => CHECKIN_SUBMITTED.has(c.status) && c.localDate >= lastWeekStart,
      )
      .sort((a, b) => b.localDate.localeCompare(a.localDate))[0];
    // D-W9-11: the row is always there; no check-in that week reads "None this week".
    if (lastCheckin) {
      // The weight point from this check-in, else the one on its date.
      const kg =
        data.weights.find((p) => p.checkinId === lastCheckin.id)?.value ??
        data.weights.find((p) => p.localDate === lastCheckin.localDate)
          ?.value ??
        null;
      lastWeekRows.push([
        "Last check-in",
        `${formatCivilDate(lastCheckin.localDate)}${
          kg != null ? ` · ${formatWeight(kg)}` : ""
        }`,
      ]);
    } else {
      lastWeekRows.push(["Last check-in", "None this week"]);
    }
  }
  if (plan.plan && plan.version) {
    summaryRows.push([
      "Last plan",
      `${plan.plan.title} · v${plan.version.versionNumber}`,
    ]);
  } else if (header.effectivePlan) {
    summaryRows.push(["Last plan", header.effectivePlan.title]);
  }

  const loading = !data && !loadError && endDate != null && startDate != null;
  const errorLine = loadError ? (
    <p className="form-error ov-pad" role="alert">
      {loadError}{" "}
      <UiButton
        variant="ghost"
        size="sm"
        onClick={() => setAttempt((n) => n + 1)}
      >
        Retry
      </UiButton>
    </p>
  ) : null;

  return (
    <div
      className="overview-grid overview-ended"
      data-testid="screen-TW-09"
      data-state="ended"
    >
      <div className="overview-main">
        <section className="ov-card" aria-labelledby="ov-ended-summary">
          <div className="ov-card-h">
            <h2 className="t-h3" id="ov-ended-summary">
              Summary
              {startDate && endDate ? ` · ${range(startDate, endDate)}` : ""}
            </h2>
          </div>
          {errorLine}
          {loading ? <p className="muted ov-pad">Loading summary…</p> : null}
          {summaryRows.length > 0 ? (
            <EndedRows label="Summary" rows={summaryRows} />
          ) : null}
          {!loading && !loadError && summaryRows.length === 0 ? (
            <p className="muted ov-pad">Nothing was logged while coaching ran.</p>
          ) : null}
        </section>

        {endDate && lastWeekStart ? (
          <section className="ov-card" aria-labelledby="ov-ended-week">
            <div className="ov-card-h">
              <h2 className="t-h3" id="ov-ended-week">
                Last week · {range(lastWeekStart, endDate)}
              </h2>
              <span className="t-cap muted">Read-only</span>
            </div>
            {loadError ? null : loading ? (
              <p className="muted ov-pad">Loading last week…</p>
            ) : (
              <EndedRows label="Last week" rows={lastWeekRows} />
            )}
          </section>
        ) : null}
      </div>

      <aside className="overview-side">
        <section className="ov-card" aria-labelledby="ov-ended-notes">
          <div className="ov-card-h">
            <h2 className="t-h3" id="ov-ended-notes">
              Your notes
            </h2>
          </div>
          <div className="ov-ended-notes-body">
            {notesLoadError ? (
              <ErrorState
                kind="server"
                title="We couldn't load notes"
                message={notesLoadError.message}
                requestId={notesLoadError.requestId}
                onRetry={onRetryNotes}
                screenId="TW-09"
              />
            ) : latestNote ? (
              <div>
                <p className="ov-ended-note-text">
                  {latestNote.body}
                </p>
                <time
                  className="t-cap muted ov-ended-note-time"
                  dateTime={latestNote.createdAt}
                >
                  {`${formatCivilDate(
                    formatLocalDate(new Date(latestNote.createdAt), viewerTz),
                  )}, ${formatClockTime(latestNote.createdAt, viewerTz)}`}
                </time>
              </div>
            ) : (
              <p className="muted">No notes yet</p>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
