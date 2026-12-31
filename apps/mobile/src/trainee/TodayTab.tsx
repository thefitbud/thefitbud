import { isNetworkFailure, userFacingMessage } from "@fitbud/api-client";
import { mealTimeLabel } from "./today/mealTime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { Text } from "../components/Text";
import type {
  Checkin,
  CoachingRelationship,
  EffectivePlanResponse,
  MealAssignment,
  WorkoutAssignment,
} from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatKcal,
    whatsappHref,
} from "@fitbud/core";
import { weekRangeLabel } from "@fitbud/ui-mobile";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { HeroButton, HeroCard } from "../components/HeroCard";
import { IconTile } from "../components/IconTile";
import { LinkButton } from "../components/LinkButton";
import { SectionTitle } from "../components/Mast";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { OfflineBanner, offlineSavedAtText } from "../components/OfflineBanner";
import { Screen } from "../components/Screen";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { StatusChip } from "../components/StatusChip";
import { formatInstant } from "@fitbud/core";
import { addDays, startOfWeekMonday } from "../lib/dates";
import { FutureDayBanner } from "./FutureDayBanner";
import { PlannedMealSheet } from "./PlannedMealSheet";
import { todayFutureBannerText } from "./futureDay";
import { reportError } from "../lib/reportError";
import { stage1Api } from "../lib/stage1Api";
import { useWaited } from "../motion/Bone";
import { Fold } from "../motion/Fold";
import { FadeOnChange, Reveal } from "../motion/Reveal";
import type { TraineeOverlayOpener } from "../navigation/TraineeOverlay";
import { useSyncEngine } from "../sync/SyncProvider";
import { useApiReachable } from "../sync/useSyncStatus";
import { useTodayCheckinCard } from "./CheckinScreen";
import { useTraineeFirstName } from "./useTraineeName";
import {
  TraineeDateNavigator,
  WEEK_UNAVAILABLE_MESSAGE,
} from "./TraineeDateNavigator";
import { confirmMealAssignment } from "./mealActions";
import {
  canShowMealLogActions,
  cleanFoodLabel,
  mealLockCopy,
} from "./mealHelpers";
import {
  durationMinutesFromExecution,
  estimateDurationMinutesFromDay,
} from "./workoutDuration";
import { isWorkoutDone, workoutHeroState } from "./workoutHeroState";
import { cacheKey, dayViewKey, getCached, subscribeAll } from "./dataCache";
import { dayEyebrow, useDayState } from "./useDayState";
import {
  sharedRead,
  needsRevalidate,
  useOnReturn,
  useTraineeDayCache,
  useTraineeWeek,
} from "./useTraineeDayCache";
import {
  buildNutritionRings,
  dayKcalSummary,
  mealsForDay,
  isMealLoggedForCount,
  nutrientsFromMealPrescription,
} from "./nutrition";
import { nextUp, nextUpEyebrow } from "./nextUp";
import { pickTodayCheckin } from "./pickTodayCheckin";
import { RemindersPausedCard } from "./today/RemindersPausedCard";
import { ReviewedBanner } from "./today/ReviewedBanner";
import {
  scheduledAssignments,
  sortMealsByTime,
} from "./scheduledAssignments";
import { useStepsSync } from "./steps/useStepsSync";
import {
  TodaySummaryCard,
  pastStepsTileState,
  stepsTileState,
  type StepsChipState,
  type StepsWeekRead,
} from "./today/TodaySummaryCard";
import { PastDayBanner } from "./today/PastDayBanner";
import { WeekCard } from "./today/WeekCard";
import { workoutTimeLabel } from "./today/workoutTime";
import { coachInitials } from "./workoutDisplay";
import { TodayHeader } from "./today/TodayHeader";
import { TodaySkeleton } from "./today/TodaySkeleton";
import {
  overlayMeals,
  overlayWorkout,
  queuedLogsLabel,
  useDeviceOffline,
  useOutboxOverlay,
} from "./today/queuedLogs";
import { Glyph } from "../components/Glyph";

function mealItemLine(meal: MealAssignment): string {
  const items = meal.prescription.items
    .slice(0, 3)
    .map((item) => {
      if ("label" in item && typeof item.label === "string" && item.label) {
        return cleanFoodLabel(item.label);
      }
      if ("name" in item && typeof item.name === "string" && item.name) {
        return cleanFoodLabel(item.name);
      }
      return null;
    })
    .filter(Boolean);
  return items.join(" · ");
}

function exerciseCountLabel(count: number): string {
  return count === 1 ? "1 exercise" : `${count} exercises`;
}

/**
 * The trainee's effective plan as an explicit load state (CU22, D-W3b-24;
 * the fourth `unavailable` member is CU24, D-W3b-27).
 *
 * `effectivePlan: EffectivePlanResponse | null` used to carry two different
 * facts — "not loaded yet" and "no plan published" — and the shell's initial
 * value was the same `null` a plan-less trainee ends on. The shell's plan
 * load awaits a full sync pull first, so it always settles after `TodayTab`'s
 * own day load; every trainee with a published plan therefore saw their real
 * workout under "<Coach> is preparing your plan" on every cold start.
 *
 * This is a discriminated union, not a nullable plan and not a boolean: the
 * plan is reachable only through the `loaded` member, so `loading` and
 * `unavailable` cannot be read as `none` (nor any of them as "ready") without
 * narrowing on `status` first. Keep it that way — a `plan | null` prop
 * anywhere on this path, or a boolean beside the union, is the same defect
 * again.
 */
export type EffectivePlanState =
  | { readonly status: "loading" }
  | { readonly status: "none" }
  | { readonly status: "loaded"; readonly plan: EffectivePlanResponse }
  | { readonly status: "unavailable" };

/** The state before the first load settles. Never means "no plan published". */
export const EFFECTIVE_PLAN_LOADING: EffectivePlanState = { status: "loading" };

/**
 * The fourth state (CU24, D-W3b-27): the app could not ask, and has nothing
 * cached to fall back to.
 *
 * It is a fourth member of the union rather than a boolean beside it for the
 * same reason `loading` is a member: a boolean can be read without narrowing,
 * so it would collapse back into `none` at the first call site that forgets
 * it — which is the defect CU22 removed. A fetch failure *with* a cached plan
 * is still `loaded`; this state is only "could not ask and have nothing", not
 * "could not refresh".
 */
export const EFFECTIVE_PLAN_UNAVAILABLE: EffectivePlanState = {
  status: "unavailable",
};

/**
 * What a trainee reads when the plan could not be loaded (CU24, D-W3b-27,
 * decided by Firoz 4 Nov 2026, verbatim copy).
 *
 * Static text: nothing derived from the error reaches the screen, which is
 * what AGENTS.md's error-message rule requires (D-W3-12, D-W3b-7) and what
 * D-W3b-30 settled for the sibling cache-write message. The failure's own
 * detail goes to `reportError` only.
 *
 * "try again" is actionable on both screens that render it. On Today the card
 * carries a Try again control that calls the same handler as pull-to-refresh
 * (`onRefresh` -> `onRefreshPlan` -> the shell's `loadEffectivePlan`); on the
 * Workout tab it calls that tab's own `onRefresh` -> `load`, the fetch that
 * failed. Neither screen promises a retry it cannot perform.
 */
export const PLAN_UNAVAILABLE_MESSAGE =
  "Couldn't load your plan. Check your connection and try again";

/**
 * Maps a settled plan response (or no response at all) onto the union. A
 * response without a `version` is a relationship whose trainer has published
 * nothing yet, which is `none`: the one place that judgement is made.
 */
export function effectivePlanStateFor(
  plan: EffectivePlanResponse | null | undefined,
): EffectivePlanState {
  return plan?.version != null ? { status: "loaded", plan } : { status: "none" };
}

/**
 * The plan for the one consumer that still takes `EffectivePlanResponse |
 * null`: `TraineeOverlayHost`, which is outside CU24's `files_owned`, so the
 * shell narrows for it here instead of leaving it to re-derive readiness from
 * a nullable. It renders none of the plan-state copy.
 *
 * `WorkoutTab` used to be narrowed here too; CU24 (D-W3b-29) moved it onto
 * the union, because it did re-derive readiness from a nullable — its "No
 * plan yet" card was gated on an empty assignment list, which is also true
 * while loading and when the load failed.
 */
export function planFromState(
  state: EffectivePlanState,
): EffectivePlanResponse | null {
  return state.status === "loaded" ? state.plan : null;
}

function mealStatusChip(
  meal: MealAssignment,
  nextId: string | undefined,
  now = new Date(),
): { label: string; tone: "neutral" | "positive" | "attention" | "info" } {
  // Answered, but not eaten: grey, as on Diet. Green is for done (MOBILE-STYLE.md).
  if (meal.status === "skipped") return { label: "Skipped", tone: "neutral" };
  if (isMealLoggedForCount(meal.status)) {
    return { label: "Logged", tone: "positive" };
  }
  if (
    meal.status === "overdue" ||
    now.getTime() > new Date(meal.windowEndsAt).getTime()
  ) {
    return { label: "Overdue", tone: "attention" };
  }
  if (meal.id === nextId) {
    return { label: "Up next", tone: "info" };
  }
  if (now.getTime() >= new Date(meal.windowStartsAt).getTime()) {
    return { label: "Due", tone: "neutral" };
  }
  return { label: "Later", tone: "neutral" };
}

/**
 * "Up next" on the quiet brand tint with a clock (frames 04 empty/partial).
 * StatusChip's tone-only API has no info tone and lives outside this lane,
 * so the same chip shape is drawn here from the shared tokens.
 */
function UpNextChip({ label }: { label: string }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = { fill: theme.colors.brandTint, text: theme.colors.brandInk };
  return (
    <View style={[styles.upNextChip, { backgroundColor: palette.fill }]}>
      <Glyph name="clock" color={palette.text} size={14} />
      <Text style={[styles.upNextLabel, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

/** A log saved on the phone and not yet sent (frame 104). */
function WaitingChip() {
  const theme = useTheme();
  const styles = useStyles();
  const palette = { fill: theme.colors.infoTint, text: theme.colors.info };
  return (
    <View
      style={[styles.upNextChip, { backgroundColor: palette.fill }]}
      accessibilityLabel="Waiting to send"
    >
      <Glyph name="cloud" color={palette.text} size={14} />
      <Text style={[styles.upNextLabel, { color: palette.text }]}>
        Waiting to send
      </Text>
    </View>
  );
}

type CoachNote = Awaited<
  ReturnType<ReturnType<typeof stage1Api>["listMeCoachNotes"]>
>["items"][number];

type MeDay = Awaited<ReturnType<ReturnType<typeof stage1Api>["getMeDay"]>>;

/**
 * Everything Today shows for one civil date, cached per relationship and
 * date (Z12-40): moving to a day already seen or prefetched paints from here
 * at once and refreshes underneath.
 */
export type TodayDayBundle = {
  workout: WorkoutAssignment | null;
  meals: MealAssignment[];
  day: MeDay | null;
  notes: CoachNote[];
  checkin: Checkin | null;
};

/**
 * Today. Opted in to the system theme (`ThemeScope`, D-W12-12): everything
 * the tab draws, including the reviewed banner and the planned-meal sheet,
 * reads the v3 tokens through `useTheme()` in the inner component.
 */
export function TodayTab(props: TodayTabProps) {
  return (
    <ThemeScope scheme="system">
      <TodayTabInner {...props} />
    </ThemeScope>
  );
}

type TodayTabProps = {
  relationship: CoachingRelationship;
  /** Three-state, never a nullable plan: see `EffectivePlanState` above. */
  planState: EffectivePlanState;
  /** Set when the plan loaded but writing it to the device cache failed. */
  planCacheError: string | null;
  selectedDate: string;
  onSelectDate: (localDate: string) => void;
  onStartWorkout: () => void;
  onOpenDiet: () => void;
  /** Workout chip: switch to the Workout tab for the visible day. */
  onOpenWorkoutTab?: () => void;
  onOpenCheckin: (checkin: Checkin) => void;
  onRefreshPlan: () => void;
  onOpenOverlay: TraineeOverlayOpener;
  /** Unread count for the title-row bell (frame 04). */
  unreadNotifications?: number;
  /**
   * "View summary" on the done card: the shell switches to Workout and opens
   * that execution's summary (D-W10-9).
   */
  onViewSummary?: (executionId: string) => void;
  /**
   * Called once, when Today first paints its content (the TR-06f skeleton
   * gate opened). The shell holds in-app banners until then (Z14-2).
   */
  onFirstPaint?: () => void;
  /**
   * False while Today is a kept tab off screen (Z14-2): it stays mounted but
   * queues no in-app banner.
   */
  active?: boolean;
};

function TodayTabInner({
  relationship,
  planState,
  planCacheError,
  selectedDate,
  onSelectDate,
  onStartWorkout,
  onOpenDiet,
  onOpenWorkoutTab,
  onOpenCheckin,
  onRefreshPlan,
  onOpenOverlay,
  unreadNotifications = 0,
  onViewSummary,
  onFirstPaint,
  active = true,
}: TodayTabProps) {
  const theme = useTheme();
  const styles = useStyles();
  const { api, me } = useAuth();
  const firstName = useTraineeFirstName();
  const sync = useSyncEngine();
  const s1 = stage1Api(api);
  const timeZone = me?.timezone ?? "UTC";
  // Kept current across local midnight and app foregrounding, so a future
  // day unlocks when it becomes today (D-W12-7, Z12-39).
  // One day state for Today, Diet and Workout (Z12-40); kept current across
  // local midnight and app foregrounding, so a future day unlocks when it
  // becomes today (D-W12-7, Z12-39).
  const dayState = useDayState({ selectedDate, onSelectDate, timeZone });
  const { today, isToday, isFuture } = dayState;
  /** A planned meal opened read-only on a future day (TR-07j without actions). */
  const [plannedMeal, setPlannedMeal] = useState<MealAssignment | null>(null);

  const fetchDay = useCallback(
    async (date: string, { force }: { force: boolean }): Promise<TodayDayBundle> => {
      const nextDay = addDays(date, 1);
      const [workouts, mealList, day, notes, checkins] = await Promise.all([
        api.listWorkoutAssignments(relationship.id, {
          fromDate: date,
          toDate: nextDay,
        }),
        sharedRead(
          cacheKey("meals", relationship.id, date, date),
          () =>
            api.listMealAssignments(relationship.id, {
              fromDate: date,
              toDate: date,
            }),
          { force },
        ),
        // A failed `GET /me/day` with a cached day fails the refresh, so the
        // screen keeps the last answer whole (meals and totals from one
        // moment) and says it couldn't refresh; it is never replaced by
        // fresh meals beside no totals (the inconsistent home, Z14-2). With
        // nothing cached the day still paints, without server totals.
        s1.getMeDay(date).catch((err: unknown) => {
          if (getCached(dayViewKey("today", relationship.id, date)) !== undefined) {
            throw err;
          }
          return null;
        }),
        sharedRead(
          cacheKey("day", "coach-notes", relationship.id),
          () =>
            s1.listMeCoachNotes().catch(() => ({ items: [] as CoachNote[] })),
          { force },
        ),
        sharedRead(
          cacheKey("day", "checkins", relationship.id),
          () =>
            api
              .listCheckins(relationship.id)
              .catch(() => ({ items: [] as Checkin[] })),
          { force },
        ),
      ]);
      return {
        workout:
          scheduledAssignments(workouts.items).find(
            (item) => item.localDate === date,
          ) ?? null,
        meals: sortMealsByTime(
          mealsForDay(scheduledAssignments(mealList.items), date),
        ),
        day,
        notes: notes.items.slice(0, 2),
        checkin: pickTodayCheckin(checkins.items),
      };
    },
    [api, relationship.id, s1],
  );
  const dayCache = useTraineeDayCache({
    screen: "today",
    relationshipId: relationship.id,
    date: selectedDate,
    fetchDay,
    active,
  });
  const bundle = dayCache.data;
  /** The last load of this day failed; what shows is its cached copy, if any. */
  const loadFailed = dayCache.error != null;
  // Offline is a state, not a failure (D-W14-9): a load that never got an
  // answer, an API last seen unreachable, or a device with no network.
  const apiReachable = useApiReachable();
  const deviceOffline = useDeviceOffline();
  const loadFailedOffline = loadFailed && isNetworkFailure(dayCache.error);
  const offline = loadFailedOffline || apiReachable === false || deviceOffline;
  // Four-state, never a nullable model: see `WeekModelState` (CU23,
  // D-W3b-25). Cached per week and shared with Diet (Z12-40); a failed
  // `GET /me/week` reads `unavailable`, never days derived from the date.
  const {
    weekState,
    refresh: refreshWeek,
    settled: weekSettled,
  } = useTraineeWeek({
    relationshipId: relationship.id,
    selectedDate,
    getMeWeek: (start) => s1.getMeWeek(start),
    where: "TodayTab.getMeWeek",
    active,
  });
  /*
   * One skeleton (TR-06f, diagnosis #2): nothing but the header, the strip
   * and the skeleton until the day bundle, the plan state and the week have
   * answered or failed; then every block at once. A day painted from a
   * snapshot (memory or the phone) opens the gate at once and never shows
   * the skeleton. Once open it stays open; a later first visit to a day with
   * nothing cached shows the same whole-body skeleton.
   */
  const paintedFromSnapshot = useRef(bundle !== undefined);
  const daySettled = bundle !== undefined || loadFailed;
  const planSettled = planState.status !== "loading";
  const gateReady =
    daySettled && planSettled && (weekSettled || paintedFromSnapshot.current);
  const [gateOpen, setGateOpen] = useState(gateReady);
  useEffect(() => {
    if (gateReady && !gateOpen) setGateOpen(true);
  }, [gateReady, gateOpen]);
  const firstPaintSent = useRef(false);
  const painted = gateOpen || gateReady;
  useEffect(() => {
    if (!painted || firstPaintSent.current) return;
    firstPaintSent.current = true;
    onFirstPaint?.();
  }, [painted, onFirstPaint]);
  /** The whole-body skeleton: before the gate, or a first visit to a day with nothing cached. */
  const loading = !painted || dayCache.firstLoad;
  const waited = useWaited(loading);
  // The phone's own logs on top of the cached day (D-W14-6): what is still in
  // the outbox, and what was just sent until the server's copy shows it.
  const { overlay, queued } = useOutboxOverlay({
    relationshipId: relationship.id,
    offline,
  });
  const workout = useMemo(
    () => overlayWorkout(bundle?.workout ?? null, overlay),
    [bundle, overlay],
  );
  // Z11b-1: counts, rings and rows read the selected day's meals only.
  const meals = useMemo(
    () => overlayMeals(mealsForDay(bundle?.meals ?? [], selectedDate), overlay),
    [bundle, selectedDate, overlay],
  );
  const checkin = bundle?.checkin ?? null;
  /** False until listMealAssignments returns derived loggingLocked flags. */
  const lockStateKnown = bundle !== undefined && !loadFailed;
  const [actionError, setActionError] = useState<string | null>(null);
  /** When what Today shows was answered by the server (or saved on the phone). */
  const shownAt = dayCache.updatedAt;
  const refreshFailedText =
    shownAt != null
      ? `Couldn't refresh. Showing ${formatClockTime(new Date(shownAt).toISOString(), timeZone)}.`
      : "Couldn't load today. Try again.";
  const offlineText =
    shownAt != null
      ? offlineSavedAtText(shownAt, timeZone)
      : "You're offline. Today will load when you're back. Anything you log is saved on your phone.";
  const [refreshing, setRefreshing] = useState(false);
  const dayTotals = bundle?.day ?? null;
  // The strip keeps the last `GET /me/day` answer while the next day loads;
  // `navigatorDaysFor` applies it only to the date it names (Z5-8).
  const [stripDay, setStripDay] = useState<MeDay | null>(null);
  useEffect(() => {
    if (bundle?.day) setStripDay(bundle.day);
  }, [bundle]);
  // Steps chip (D-W9-3): the server's answer, not native sync. Kept with the
  // day it was asked on, so it is never shown as a later day's.
  const [todaySteps, setTodaySteps] = useState<{
    date: string;
    chip: StepsChipState;
  } | null>(null);
  const stepsChip: StepsChipState =
    todaySteps?.date === today ? todaySteps.chip : { status: "loading" };
  const { status: stepsSync, sync: syncSteps } = useStepsSync();
  // A run that may have saved steps; a new object per run, so each one re-reads.
  const stepsSaved =
    stepsSync.kind === "synced" || stepsSync.kind === "error" ? stepsSync : null;
  // The run the chip's answer came after.
  const [stepsReadFor, setStepsReadFor] = useState<typeof stepsSaved>(null);
  // Past days read their whole week at once (D-MFX1-26), and again only when a
  // run settles, not when the next one starts.
  const [stepsWeek, setStepsWeek] = useState<StepsWeekRead | null>(null);
  const pastStepsWeek = dayState.isPast ? startOfWeekMonday(selectedDate) : null;
  const lastStepsSaved = useRef(stepsSaved);
  if (stepsSaved) lastStepsSaved.current = stepsSaved;
  const settledStepsRun = lastStepsSaved.current;
  // Rest-day card: the next scheduled workout, from the same assignments
  // endpoint. Null when none is scheduled or the read failed (line omitted).
  const [nextWorkout, setNextWorkout] = useState<WorkoutAssignment | null>(
    null,
  );
  const coachNotes = bundle?.notes ?? [];
  // Trainee listExceptions is 403 — late-log gate uses a positive sentinel.
  const unresolvedExceptions = 1;
  const [mealActingId, setMealActingId] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const coachName =
    relationship.trainerDisplayName?.split(/\s+/)[0] ?? "Your coach";

  useEffect(() => {
    return subscribeAll(() => {
      setRefreshNonce((value) => value + 1);
    });
  }, []);
  // A kept Today shown again (Z14-2): what it read beside the day (steps,
  // the next workout) refreshes by the day's own age rule, underneath.
  const dayUpdatedAt = dayCache.updatedAt;
  useOnReturn(active, () => {
    if (
      needsRevalidate(
        dayUpdatedAt == null ? undefined : { updatedAt: dayUpdatedAt, stale: false },
        Date.now(),
      )
    ) {
      setRefreshNonce((value) => value + 1);
    }
  });

  const refreshDay = dayCache.refresh;
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setActionError(null);
    onRefreshPlan();
    syncSteps();
    setRefreshNonce((value) => value + 1);
    await Promise.all([refreshDay(), refreshWeek()]);
    setRefreshing(false);
  }, [refreshDay, refreshWeek, onRefreshPlan, syncSteps]);

  useEffect(() => {
    if (!isToday) return;
    let cancelled = false;
    api
      .getStepsToday()
      .then((res) => {
        if (cancelled) return;
        setTodaySteps({
          date: today,
          chip:
            res.steps == null
              ? { status: "not_synced", target: res.target }
              : { status: "synced", steps: res.steps, target: res.target },
        });
        setStepsReadFor(stepsSaved);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        reportError("TodayTab.getStepsToday", err);
        setTodaySteps({ date: today, chip: { status: "unavailable" } });
      });
    return () => {
      cancelled = true;
    };
  }, [api, isToday, today, refreshNonce, stepsSaved]);

  useEffect(() => {
    if (!pastStepsWeek) return;
    let cancelled = false;
    api
      .getStepsDays(pastStepsWeek, addDays(pastStepsWeek, 6))
      .then((week) => {
        if (!cancelled) setStepsWeek({ weekStart: pastStepsWeek, week });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        reportError("TodayTab.getStepsDays", err);
        setStepsWeek({ weekStart: pastStepsWeek, week: null });
      });
    return () => {
      cancelled = true;
    };
  }, [api, pastStepsWeek, refreshNonce, settledStepsRun]);

  // Rest only from a day the server answered (now or in a saved snapshot): a
  // failed load with nothing cached also leaves `workout` null, and must not
  // read as a rest day.
  const doneMinutes = workout?.execution
    ? durationMinutesFromExecution(workout.execution)
    : null;
  // "N of M" on the done card (frame 04 done): exercises the trainee executed
  // out of the planned ones. The day's execution here is a summary without
  // exercises, so the full one is read through the API client; when that
  // cannot be read the card keeps its plain "N exercises" label.
  // One state for this card and the Workout tab's (Z12-44): a day is done
  // when its assignment or its execution says so, so a stale assignment
  // status can no longer show Start beside View summary (ISSUE-MAP #4).
  const workoutHero = workoutHeroState(workout, today);
  const workoutShowsDone =
    workoutHero.kind === "done" || workoutHero.kind === "coach_logged";
  const doneExecutionId =
    workout && workoutShowsDone ? (workout.execution?.id ?? null) : null;
  const [doneExecuted, setDoneExecuted] = useState<number | null>(null);
  useEffect(() => {
    setDoneExecuted(null);
    if (!doneExecutionId) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => api.getWorkoutExecution(doneExecutionId))
      .then((execution) => {
        // An execution with no exercise rows (nothing was recorded per
        // exercise) is no source for a count: keep the plain label.
        if (cancelled || execution.exercises.length === 0) return;
        setDoneExecuted(
          // Same rule as the summary screen's "Exercises N of M": an exercise
          // counts once none of its sets is still pending.
          execution.exercises.filter((ex) =>
            ex.sets.every((set) => set.status !== "pending"),
          ).length,
        );
      })
      .catch((err) => {
        reportError("TodayTab.getWorkoutExecution", err);
      });
    return () => {
      cancelled = true;
    };
  }, [api, doneExecutionId, refreshNonce]);
  const restDay =
    planState.status === "loaded" && !loading && bundle !== undefined && !workout;
  useEffect(() => {
    if (!restDay || !isToday) {
      setNextWorkout(null);
      return;
    }
    let cancelled = false;
    api
      .listWorkoutAssignments(relationship.id, {
        fromDate: addDays(selectedDate, 1),
        toDate: addDays(selectedDate, 7),
      })
      .then((res) => {
        if (cancelled) return;
        const upcoming = scheduledAssignments(res.items)
          .filter(
            (item) =>
              item.localDate > today &&
              item.status !== "missed" &&
              item.status !== "completed" &&
              item.status !== "modified" &&
              item.status !== "skipped",
          )
          .sort((a, b) => a.windowStartsAt.localeCompare(b.windowStartsAt));
        setNextWorkout(upcoming[0] ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        reportError("TodayTab.listUpcomingWorkouts", err);
        setNextWorkout(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, relationship.id, restDay, isToday, today, selectedDate, refreshNonce]);

  // Same kcal source as Diet (D-W11-6): the ring's logged kcal is the sum of the
  // logged rows. dayKcalSummary covers meals the server has not counted yet by
  // their own logged value, which is what buildNutritionRings' "extras" did.
  const kcalSummary = useMemo(
    () => dayKcalSummary(meals, dayTotals?.totals ?? null, selectedDate),
    [meals, dayTotals, selectedDate],
  );
  const kcalRowById = useMemo(
    () => new Map(kcalSummary.rows.map((row) => [row.id, row])),
    [kcalSummary],
  );
  const rings = useMemo(
    () =>
      buildNutritionRings(meals, dayTotals?.totals ?? null).map((ring) =>
        ring.key === "kcal" ? { ...ring, logged: kcalSummary.loggedTotal } : ring,
      ),
    [meals, dayTotals, kcalSummary],
  );

  const mealsDone = useMemo(
    () => meals.filter((m) => isMealLoggedForCount(m.status)).length,
    [meals],
  );

  // The frames lead with the workout whenever one is scheduled and not yet
  // finished; otherwise the usual next-up item (meal, check-in).
  const hero = useMemo(() => {
    if (!isToday) return null;
    // Start or Continue only for a workout still to do (workoutHeroState): a
    // done day has View summary on its own card, nothing else.
    const heroKind = workoutHeroState(workout, today).kind;
    if (workout && (heroKind === "not_started" || heroKind === "in_progress")) {
      return { kind: "workout" as const, workout };
    }
    // Done and rest cards lead the day (frames 04 done / rest); the meal
    // is then carried by the Meals list. A due check-in still shows.
    const next = nextUp({ meals, workout, checkin, timeZone });
    const workoutCardLeads = !workout || isWorkoutDone(workout);
    // A done workout never leads as Start / Continue (D-MFX1-4).
    if (next?.kind === "workout" && isWorkoutDone(next.workout)) return null;
    return next && next.kind === "meal" && workoutCardLeads ? null : next;
  }, [checkin, isToday, meals, timeZone, today, workout]);

  // Continue or Start from the one hero state Workout reads too (Z12-44
  // review): a session the list's status has not caught up with (the
  // execution says started) is Continue on both tabs.
  const workoutHeroLabel =
    hero?.kind === "workout" &&
    workoutHeroState(hero.workout, today).action === "continue"
      ? "Continue workout"
      : "Start workout";

  const nextOpenMeal = meals.find(
    (meal) => meal.status === "pending" || meal.status === "overdue",
  );

  const lateLoggableCount = meals.filter((meal) =>
    canShowMealLogActions({
      lockStateKnown,
      selectedDate,
      today,
      meal,
      unresolvedExceptionCount: unresolvedExceptions,
    }),
  ).length;

  async function handleConfirmMeal(meal: MealAssignment) {
    setMealActingId(meal.id);
    setActionError(null);
    try {
      // Returns once the log is on the phone (D-W14-6): the outbox overlay
      // shows it logged at once; the push and the refresh run behind it.
      await confirmMealAssignment(
        api,
        sync,
        relationship.id,
        meal,
        coachName,
      );
    } catch (err) {
      setActionError(
        userFacingMessage(err, {
          fallback: "Couldn't save that meal. Try again when you're online.",
        }),
      );
    } finally {
      setMealActingId(null);
    }
  }

  const workoutSets = (workout?.workoutDay.exercises ?? []).reduce(
    (sum, ex) => sum + ex.setTargets.length,
    0,
  );
  const workoutMins = workout
    ? estimateDurationMinutesFromDay(workout.workoutDay)
    : null;

  const workoutDetail = workout
    ? [
        exerciseCountLabel(workout.workoutDay.exercises.length),
        workoutMins != null ? `about ${workoutMins} min` : null,
        workoutSets > 0 ? `${workoutSets} ${workoutSets === 1 ? "set" : "sets"}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  // The next meal still to log leads the Meals section with its own card.
  const nextMeal =
    isToday &&
    nextOpenMeal &&
    !queued?.mealAssignmentIds.has(nextOpenMeal.id) &&
    canShowMealLogActions({
      lockStateKnown,
      selectedDate,
      today,
      meal: nextOpenMeal,
      unresolvedExceptionCount: unresolvedExceptions,
    })
      ? nextOpenMeal
      : null;
  const listedMeals = nextMeal ? meals.filter((meal) => meal.id !== nextMeal.id) : meals;

  const checkinCard = useTodayCheckinCard({
    relationship,
    onOpen: onOpenCheckin,
    noPlan: planState.status === "none",
    planLoading: planState.status === "loading",
  });

  return (
    <>
      {/* In-app banners wait for Today's first paint (Z14-2). */}
      {isToday && painted && active ? (
        <ReviewedBanner coachName={coachName} onOpenCheckin={onOpenCheckin} />
      ) : null}
    {/* A horizontal swipe anywhere on the screen moves a day (Z12-40): a
        native pan around the whole screen, so the empty space under a short
        day counts too. */}
    <GestureDetector gesture={dayState.swipeGesture}>
    <Screen
      v3
      chrome="app"
      title="Today"
      mast={
        <TodayHeader
          title={firstName ? `Hi, ${firstName}` : "Today"}
          eyebrow={dayEyebrow(selectedDate, dayState.kind)}
          unreadNotifications={unreadNotifications}
          onOpenSync={() => onOpenOverlay({ screen: "sync" })}
          onOpenNotifications={() => onOpenOverlay({ screen: "notifications" })}
        >
          {/* One week load for the strip and the "This week" card, so they
              cannot disagree and one retry covers both (CU23). */}
          <TraineeDateNavigator
            selectedDate={selectedDate}
            onSelectDate={onSelectDate}
            weekState={weekState}
            day={dayTotals ?? stripDay}
            // The future-day banner below says what the "Preview" line did.
            showPreviewBanner={false}
          />
        </TodayHeader>
      }
      refreshing={refreshing}
      onRefresh={() => {
        void onRefresh();
      }}
    >
      <View style={styles.stack} testID="trainee-today">
        {/*
          TR-06g: the refresh failed while the API was reachable. Crit, with
          Retry, above the strip; what shows below is the last answer. A
          failure for lack of network is the neutral offline banner instead
          (D-W14-9).
        */}
        {loadFailed && !offline ? (
          <ErrorBanner
            message={refreshFailedText}
            offline={false}
            onRetry={() => {
              void onRefresh();
            }}
          />
        ) : null}
        {/* TR-06e: offline is neutral, with when the shown day was saved. */}
        {offline ? <OfflineBanner message={offlineText} /> : null}
        {/*
          The count the sync chip reports, in words (frame 104). The day
          below already includes these logs (the outbox overlay), so the two
          never disagree. Not shown when the outbox could not be read.
        */}
        {offline && queued && queued.count > 0 ? (
          <Text variant="caption" style={styles.offlineHint} accessibilityRole="text">
            {queuedLogsLabel(queued.count)}
          </Text>
        ) : null}
        {actionError ? <ErrorBanner message={actionError} /> : null}
        {/*
          The plan was fetched but could not be cached on the device. That is
          a real failure with its own cause, so it is shown rather than
          swallowed or disguised as "no plan" (D-W3-12, D-W3-18).
        */}
        {planCacheError ? <ErrorBanner message={planCacheError} /> : null}

        {loading ? <TodaySkeleton /> : null}
        {/* Nothing below renders before the gate opens (one skeleton, #2). */}
        {!loading ? (
        <>

        {/*
          The plan could not be loaded and nothing was cached (CU24,
          D-W3b-27). Before this state existed that case resolved to `none`,
          so an offline first run told the trainee their coach was preparing a
          plan when the truth was that the app could not ask. The copy is
          static and the retry is the same action as pull-to-refresh.
        */}
        {planState.status === "unavailable" ? (
          <Card accessibilityLabel={PLAN_UNAVAILABLE_MESSAGE} style={styles.message}>
            <Text variant="headline">Couldn&apos;t load your plan</Text>
            <Text variant="body" tone="ink3">
              {PLAN_UNAVAILABLE_MESSAGE}
            </Text>
            <Button
              label="Try again"
              variant="tint"
              onPress={() => {
                void onRefresh();
              }}
            />
          </Card>
        ) : null}

        {/*
          No plan yet (Z12-46; no Today mock, TR-10b's pattern, recorded in the
          PR): a calm card, never a server message. The words "preparing your
          plan" are the established label; the WhatsApp button is a wa.me
          prefill the trainee sends (AGENTS.md: no auto-send).
        */}
        {planState.status === "none" ? (
          <Card
            style={styles.noPlanCard}
            accessibilityLabel="Your coach is preparing your plan"
          >
            <IconTile icon="book" />
            <Text
              variant="headline"
              style={styles.noPlanText}
              accessibilityRole="header"
            >
              Your coach is preparing your plan
            </Text>
            <Text variant="body" tone="ink3" style={styles.noPlanText}>
              {`${coachName} will publish your meals and workouts soon. You'll get a notification when they're ready.`}
            </Text>
            {relationship.trainerWhatsappE164 &&
            relationship.trainerWhatsappE164.replace(/\D/g, "").length >= 10 ? (
              <Button
                label={`Message ${coachName} on WhatsApp`}
                variant="outline"
                icon={
                  <Glyph name="message" color={theme.colors.brandInk} size={20} />
                }
                onPress={() => {
                  void Linking.openURL(
                    whatsappHref({
                      phoneE164: relationship.trainerWhatsappE164,
                      draftText: `Hi ${coachName}, `,
                    }),
                  ).catch((err: unknown) =>
                    reportError("TodayTab.openWhatsApp", err),
                  );
                }}
                style={styles.noPlanButton}
              />
            ) : null}
          </Card>
        ) : null}

        {!isToday && !isFuture && !loading ? (
          <PastDayBanner
            coachName={coachName}
            canStillLog={lateLoggableCount > 0}
          />
        ) : null}

        {/*
          D-W12-7 (Z12-39): a future day shows the plan and nothing to log.
          The hero (Start workout, Eaten as planned) is today-only already;
          this adds the notice and a preview of the day's workout.
        */}
        {isFuture && planState.status === "loaded" && !loading ? (
          <FutureDayBanner
            kind="brand"
            text={todayFutureBannerText(coachName, selectedDate)}
          />
        ) : null}

        {isFuture && planState.status === "loaded" && !loading && workout ? (
          <HeroCard
            testID="future-day-workout"
            // "Mon 16 · 6:30 pm": a workout with no clock time of its own shows
            // the day alone (its window opens at midnight, which is not a time).
            eyebrow={[
              formatCivilDate(selectedDate).split(" ").slice(0, 2).join(" "),
              workoutTimeLabel(workout.windowStartsAt, timeZone),
            ]
              .filter(Boolean)
              .join(" · ")}
            title={workout.workoutDayName}
            detail={workoutDetail}
            accessibilityLabel={`${workout.workoutDayName}, planned for ${formatCivilDate(selectedDate)}`}
          >
            <HeroButton
              label="Preview exercises"
              onPress={() =>
                onOpenOverlay({
                  screen: "workout_overview",
                  assignmentId: workout.id,
                  viewOnly: true,
                })
              }
            />
          </HeroCard>
        ) : null}

        {/*
          Names the plan-loaded region for screen readers and the Maestro
          flows that wait on it (CU22, D-W3b-24: gated on the plan, so a
          plan-less trainee never gets it). Visually hidden: the frames show
          no heading here; the workout itself is in the hero below.
        */}
        {planState.status === "loaded" && isToday ? (
          <Text
            style={styles.srOnly}
            accessibilityRole="header"
            // Always set a label: iOS often omits clipped srOnly text from the
            // a11y tree when accessibilityLabel is undefined (FitBud #485).
            accessibilityLabel={
              restDay ? "Today's workout: rest day" : "Today's workout"
            }
          >
            Today&apos;s workout
          </Text>
        ) : null}

        {checkinCard.due ? checkinCard.node : null}

        {planState.status === "loaded" && !loading ? (
          <Reveal play={waited}>
            <TodaySummaryCard
              // Another day is another card: its bars are simply there, only logging moves them.
              key={selectedDate}
              rings={rings}
              live={selectedDate === today}
              workoutDone={workout && isWorkoutDone(workout) ? 1 : 0}
              workoutTotal={workout ? 1 : 0}
              mealsDone={mealsDone}
              mealsTotal={meals.length}
              steps={
                isToday
                  ? stepsTileState(stepsChip, stepsSync.kind, stepsReadFor === stepsSaved)
                  : isFuture
                    ? { status: "unavailable" }
                    : pastStepsTileState(stepsWeek, selectedDate)
              }
              // A day shown from the phone still knows its workout (TR-06e); only
              // a day with nothing cached does not.
              workoutUnknown={bundle === undefined}
              onOpenSteps={() => onOpenOverlay({ screen: "steps_settings", from: "Today" })}
              onOpenWorkout={onOpenWorkoutTab}
              onOpenMeals={onOpenDiet}
            />
          </Reveal>
        ) : null}

        {planState.status === "loaded" &&
        !loading &&
        workout &&
        workoutShowsDone ? (
          // The card's copy carries the spoken label, not the card itself: a
          // label on the parent hides "View summary" from iOS (FitBud #485).
          <Reveal play={waited} index={1}>
            <HeroCard
              eyebrow={
                workout.execution?.completedAt
                  ? `Done · ${formatClockTime(workout.execution.completedAt, timeZone)}`
                  : "Done"
              }
              title={workout.workoutDayName}
              detail={`${
                doneExecuted != null
                  ? `${doneExecuted} of ${workout.workoutDay.exercises.length} exercises`
                  : exerciseCountLabel(workout.workoutDay.exercises.length)
              }${doneMinutes != null ? ` · ${doneMinutes} min` : ""}`}
              accessibilityLabel={`Workout done: ${workout.workoutDayName}`}
            >
              {workout.execution && onViewSummary ? (
                <HeroButton
                  label="View summary"
                  onPress={() => onViewSummary(workout.execution!.id)}
                />
              ) : null}
            </HeroCard>
          </Reveal>
        ) : null}

        {restDay ? (
          <Reveal play={waited} index={1}>
            <Card
              testID="today-rest-day"
              style={styles.restCard}
              accessibilityLabel="Rest day. Recovery is part of the plan"
            >
              <IconTile icon="rest" />
              <View style={styles.restCopy}>
                <Text variant="label">Rest day</Text>
                <Text variant="headline">Recovery is part of the plan</Text>
                {nextWorkout && isToday ? (
                  <Text variant="caption">
                    {`Next: ${nextWorkout.workoutDayName} · ${formatCivilDate(nextWorkout.localDate)}${
                      workoutTimeLabel(nextWorkout.windowStartsAt, timeZone)
                        ? `, ${workoutTimeLabel(nextWorkout.windowStartsAt, timeZone)}`
                        : ""
                    }`}
                  </Text>
                ) : null}
              </View>
            </Card>
          </Reveal>
        ) : null}

        {planState.status === "loaded" && hero?.kind === "workout" && !loading ? (
          <Reveal play={waited} index={1}>
            <HeroCard
              eyebrow={
                hero.workout.status !== "in_progress" && hero.workout.status !== "paused"
                  ? ["Today", workoutTimeLabel(hero.workout.windowStartsAt, timeZone)]
                      .filter(Boolean)
                      .join(" · ")
                  : nextUpEyebrow(hero, undefined, timeZone)
              }
              title={hero.workout.workoutDayName}
              detail={workoutDetail}
            >
              <HeroButton label={workoutHeroLabel} onPress={onStartWorkout} />
            </HeroCard>
          </Reveal>
        ) : null}

        {isToday ? <RemindersPausedCard /> : null}

        {planState.status === "loaded" && !loading ? (
          <Reveal play={waited} index={2}>
            <SectionTitle
              title="Meals"
              right={
                <LinkButton
                  arrow
                  label={
                    meals.length === 0 ? "Diet" : `${mealsDone} of ${meals.length} logged`
                  }
                  accessibilityLabel="Open diet"
                  onPress={onOpenDiet}
                />
              }
            />
            {rings.some((r) => r.unknown) ? (
              <Text variant="caption" style={styles.footnote}>
                Some foods have no nutrition data. Totals show ≥ when unknown.
              </Text>
            ) : null}
            <Fold open={nextMeal != null}>
              {nextMeal ? (
                <FadeOnChange on={nextMeal.id}>
                <Card style={styles.nextMeal} testID="today-next-meal">
                  <View style={styles.nextMealTop}>
                    <View style={styles.mealMain}>
                      <Text variant="label">
                        {[cleanFoodLabel(nextMeal.mealName), mealTimeLabel(nextMeal)]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                      <Text variant="bodyStrong">
                        {mealItemLine(nextMeal) || cleanFoodLabel(nextMeal.mealName)}
                      </Text>
                      <Text variant="caption">
                        {formatKcal(
                          nutrientsFromMealPrescription(nextMeal).kcal,
                          false,
                        )}
                      </Text>
                    </View>
                    <IconTile icon="meal" />
                  </View>
                  <Button
                    label={`Log ${cleanFoodLabel(nextMeal.mealName).toLowerCase()}`}
                    accessibilityHint="Logs it eaten as planned"
                    loading={mealActingId === nextMeal.id}
                    onPress={() => {
                      void handleConfirmMeal(nextMeal);
                    }}
                  />
                  <LinkButton
                    label="Change or skip"
                    accessibilityLabel={`Change or skip ${cleanFoodLabel(nextMeal.mealName).toLowerCase()}`}
                    style={styles.nextMealLink}
                    onPress={() =>
                      onOpenOverlay({
                        screen: "something_different",
                        assignmentId: nextMeal.id,
                      })
                    }
                  />
                </Card>
                </FadeOnChange>
              ) : null}
            </Fold>
            {meals.length === 0 ? (
              <Card>
                <Text variant="body" tone="ink3">
                  {isFuture ? "No meals planned" : "No meals planned today."}
                </Text>
              </Card>
            ) : listedMeals.length > 0 ? (
              <Card flush style={styles.mealsList}>
                {listedMeals.map((meal, index) => {
                  const chip = mealStatusChip(meal, nextOpenMeal?.id);
                  const kcalRow = kcalRowById.get(meal.id);
                  const kcal =
                    meal.status === "skipped" ? null : (kcalRow?.kcal ?? null);
                  const logged = isMealLoggedForCount(meal.status);
                  // A logged meal is "Logged" whatever the lock says; the lock
                  // only closes meals that were never logged.
                  const lockCopy =
                    lockStateKnown && !logged ? mealLockCopy(meal, coachName) : null;
                  // A log still on the phone reads "Not sent yet · eaten as
                  // planned" (TR-06e) and counts everywhere as logged.
                  const queuedLog = overlay.meals.get(meal.id);
                  const waitingToSend =
                    queuedLog != null && queuedLog.unsent && queuedLog.waiting;
                  const sub = waitingToSend
                    ? `Not sent yet · ${
                        queuedLog.status === "skipped"
                          ? "skipped"
                          : queuedLog.status === "modified"
                            ? "logged differently"
                            : "eaten as planned"
                      }`
                    : [
                        mealItemLine(meal),
                        kcal != null ? formatKcal(kcal, false) : null,
                        lockCopy,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                  const copy = (
                    <View style={styles.mealMain}>
                      <Text variant="bodyStrong">
                        {[cleanFoodLabel(meal.mealName), mealTimeLabel(meal)]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                      {sub ? (
                        <Text variant="caption" numberOfLines={2}>
                          {sub}
                        </Text>
                      ) : null}
                    </View>
                  );
                  if (isFuture) {
                    // D-W12-7: a planned meal on a future day opens the
                    // read-only planned meal; the row has no log action.
                    return (
                      <Pressable
                        key={meal.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${cleanFoodLabel(meal.mealName)}, planned`}
                        accessibilityHint="Shows the planned meal"
                        onPress={() => setPlannedMeal(meal)}
                        style={({ pressed }) => [
                          styles.mealRow,
                          index > 0 && styles.mealRowRule,
                          pressed && styles.mealRowPressed,
                        ]}
                      >
                        {copy}
                        <StatusChip label="Planned" tone="neutral" />
                      </Pressable>
                    );
                  }
                  return (
                    <View
                      key={meal.id}
                      style={[styles.mealRow, index > 0 && styles.mealRowRule]}
                    >
                      {copy}
                      {waitingToSend ||
                      (!lockCopy && !logged && queued?.mealAssignmentIds.has(meal.id)) ? (
                        <WaitingChip />
                      ) : !lockCopy && chip.tone === "info" ? (
                        <UpNextChip label={chip.label} />
                      ) : (
                        <StatusChip
                          label={lockCopy ? "Closed" : chip.label}
                          tone={lockCopy || chip.tone === "info" ? "neutral" : chip.tone}
                        />
                      )}
                    </View>
                  );
                })}
              </Card>
            ) : null}
          </Reveal>
        ) : null}

        {/*
          "This week" renders only from a loaded week read model. On failure
          the trainee gets the honest unavailable card below with a retry
          (CU23, D-W3b-25) — never counts or day states invented locally.
          D-W3b-25's "Weekly view isn't available yet" rehearsal fallback is
          retired by D-W3b-37; this is the real endpoint's failure state.
        */}
        {weekState.status === "loaded" && planState.status === "loaded" ? (
          <WeekCard
            workoutCompleted={weekState.week.workouts.completed}
            workoutAssigned={weekState.week.workouts.assigned}
            mealsLogged={weekState.week.meals.logged}
            mealsAssigned={weekState.week.meals.assigned}
            range={
              weekState.week.days.length > 0
                ? weekRangeLabel(
                    weekState.week.days[0]!.date,
                    weekState.week.days[weekState.week.days.length - 1]!.date,
                  )
                : undefined
            }
          />
        ) : null}

        {weekState.status === "unavailable" ? (
          <Card accessibilityLabel={WEEK_UNAVAILABLE_MESSAGE} style={styles.message}>
            <SectionTitle title="This week" first style={styles.messageTitle} />
            <Text variant="body" tone="ink3">
              {WEEK_UNAVAILABLE_MESSAGE}
            </Text>
            {/* Named apart from the plan card's "Try again": both can show at once. */}
            <Button
              label="Try again"
              accessibilityLabel="Reload this week"
              variant="tint"
              onPress={() => {
                void onRefresh();
              }}
            />
          </Card>
        ) : null}

        {coachNotes.length > 0 ? (
          <Card>
            <SectionTitle
              title="From your coach"
              first
              style={styles.messageTitle}
              right={
                <LinkButton
                  arrow
                  label="Updates"
                  accessibilityLabel="Coach updates"
                  onPress={() => onOpenOverlay({ screen: "notifications" })}
                />
              }
            />
            <View style={styles.coach}>
              <View
                style={styles.coachAvatar}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text variant="bodyStrong" tone="brandInk">
                  {coachInitials(relationship.trainerDisplayName ?? coachName)}
                </Text>
              </View>
              <Text variant="bodyStrong" style={styles.coachName}>
                {relationship.trainerDisplayName?.trim() || coachName}
              </Text>
            </View>
            {coachNotes.map((note, index) => (
              <View
                key={note.id}
                testID={index === 0 ? "coach-note-first" : `coach-note-${index}`}
                style={[styles.note, index === 0 ? null : styles.mealRowRule]}
              >
                <Text variant="body">{note.body}</Text>
                <Text variant="caption">
                  {note.seenAt ? "Read" : "New"} ·{" "}
                  {formatInstant(note.sharedAt ?? note.createdAt, timeZone)}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}

        {checkinCard.due ? null : checkinCard.node}

        {planState.status === "loaded" ? (
          <LinkButton
            arrow
            label="View assigned meal plan"
            accessibilityLabel="View meal plan"
            style={styles.planLink}
            onPress={() => onOpenOverlay({ screen: "meal_plan" })}
          />
        ) : null}
        </>
        ) : null}
      </View>
    </Screen>
    </GestureDetector>
    {plannedMeal && isFuture ? (
      <PlannedMealSheet
        meal={plannedMeal}
        coachName={coachName}
        timeZone={timeZone}
        onClose={() => setPlannedMeal(null)}
      />
    ) : null}
    </>
  );
}

const useStyles = createThemedStyles((t) => ({
  stack: {
    gap: 12,
  },
  offlineHint: {
    fontWeight: "600",
  },
  message: { gap: 10 },
  messageTitle: { marginBottom: 6 },
  coach: { alignItems: "center", flexDirection: "row", gap: 10, marginBottom: 2 },
  coachAvatar: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 20,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  coachName: { flex: 1 },
  footnote: { marginBottom: 10, marginHorizontal: 2 },
  srOnly: {
    height: 1,
    overflow: "hidden",
    position: "absolute",
    width: 1,
  },
  nextMeal: { gap: 12, marginBottom: 12, paddingBottom: 10 },
  nextMealTop: { alignItems: "center", flexDirection: "row", gap: 10 },
  nextMealLink: { alignSelf: "center" },
  mealsList: { paddingHorizontal: 15 },
  mealRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    minHeight: 64,
    paddingVertical: 12,
  },
  mealRowRule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  mealRowPressed: { opacity: 0.6 },
  mealMain: { flex: 1, gap: 3, minWidth: 0 },
  upNextChip: {
    alignItems: "center",
    alignSelf: "center",
    borderRadius: t.radii.tag,
    flexDirection: "row",
    gap: 4,
    minHeight: 26,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  upNextLabel: {
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  restCard: { alignItems: "center", flexDirection: "row", gap: 12 },
  restCopy: { flex: 1, gap: 3 },
  note: { gap: 3, paddingVertical: 10 },
  noPlanCard: { alignItems: "center", gap: 10, paddingVertical: 32 },
  noPlanText: { textAlign: "center" },
  noPlanButton: { alignSelf: "stretch", marginTop: 8 },
  planLink: { alignSelf: "center", paddingVertical: 8 },
}));
