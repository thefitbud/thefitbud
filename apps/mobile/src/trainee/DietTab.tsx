import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mealTimeLabel } from "./today/mealTime";
import { ActivityIndicator, Image, Platform, Pressable, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { Text } from "../components/Text";
import { isNetworkFailure, userFacingMessage } from "@fitbud/api-client";
import type { CoachingRelationship, MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { ErrorBanner } from "../components/ErrorBanner";
import { BellButton } from "../components/BellButton";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Glyph, type GlyphName } from "../components/Glyph";
import { IconButton, IconTile } from "../components/IconTile";
import { LinkButton } from "../components/LinkButton";
import { HeadingShape, NutritionShape } from "../components/LoadingShapes";
import { Mast, SectionTitle } from "../components/Mast";
import { SegmentedControl } from "../components/SegmentedControl";
import { StatusChip } from "../components/StatusChip";
import { MealPlanContent } from "./AssignedMealPlanScreen";
import { NutritionPanel } from "./today/TodaySummaryCard";
import { EFFECTIVE_PLAN_LOADING, type EffectivePlanState } from "./TodayTab";
import { OfflineBanner } from "../components/OfflineBanner";
import { Screen } from "../components/Screen";
import { Snackbar } from "../components/Snackbar";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import { reportError } from "../lib/reportError";
import { FutureDayBanner } from "./FutureDayBanner";
import { PlannedMealSheet } from "./PlannedMealSheet";
import { dietFutureBannerText } from "./futureDay";
import { plannedSummaryLine } from "../lib/plannedMealItems";
import { stage1Api } from "../lib/stage1Api";
import type { TraineeOverlayOpener } from "../navigation/TraineeOverlay";
import { useSyncEngine } from "../sync/SyncProvider";
import { useApiReachable, useSyncView } from "../sync/useSyncStatus";
import {
  overlayMeals,
  useDeviceOffline,
  useOutboxOverlay,
} from "./today/queuedLogs";
import {
  MealPhotoError,
  confirmMealAssignment,
  hasQueuedMealEdit,
  pruneSentEdits,
  isMealPhotoUnfinished,
  mealEditState,
  mealEditUntilLabel,
  type MealEditState,
  overlayMealEdits,
  pendingMealLogIds,
  pickMealPhoto,
  prepareMealPhoto,
  type MealPhotoSource,
} from "./mealActions";
import {
  canShowMealLogActions,
  cleanFoodLabel,
  mealLockCopy,
} from "./mealHelpers";
import {
  cacheKey,
  dayViewKey,
  getCached,
  invalidateRelationshipDayData,
} from "./dataCache";
import { dayEyebrow, useDayState } from "./useDayState";
import {
  sharedRead,
  useTraineeDayCache,
  useTraineeWeek,
} from "./useTraineeDayCache";
import { mealDueStatusLabel, nextUp } from "./nextUp";
import {
  buildNutritionRings,
  dayKcalSummary,
  mealsForDay,
  isMealLoggedForCount,
  nutrientsFromMealPrescription,
} from "./nutrition";
import { scheduledAssignments, sortMealsByTime } from "./scheduledAssignments";
import {
  TraineeDateNavigator,
  WEEK_UNAVAILABLE_MESSAGE,
} from "./TraineeDateNavigator";
import { CoachLogBadge } from "./coach-log/CoachLogBadge";
import { deviationLabel, LoggedMealSheet } from "./food/LoggedMealSheet";
import { formatAmount } from "./food/logLines";
import { MealEditScreen, RemoveLogConfirm } from "./food/MealEditScreen";
import { MealPhotoSheet } from "./food/MealPhotoSheet";
import { serverEntryId } from "./food/mealPhotoJobs";
import { useMealPhotoJobs } from "./food/useMealPhotoJobs";
import {
  takeMealSaved,
  useMealSavedNotice,
  type MealSavedNotice,
} from "./food/mealSavedNotice";
import { Bone, useWaited } from "../motion/Bone";
import { Fold } from "../motion/Fold";
import { Reveal, RevealEach } from "../motion/Reveal";

/** A centred card state: icon tile, title, body and buttons (TR-07c, TR-07i). */
function StateCard({
  icon,
  title,
  body,
  primary,
  secondary,
  testID,
}: {
  icon: GlyphName;
  title: string;
  body?: string;
  primary?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  testID: string;
}) {
  const styles = useStyles();
  return (
    <Card style={styles.stateCard} testID={testID}>
      <IconTile icon={icon} />
      <Text variant="headline" style={styles.center} accessibilityRole="header">
        {title}
      </Text>
      {body ? (
        <Text variant="body" tone="ink3" style={styles.center}>
          {body}
        </Text>
      ) : null}
      {primary ? (
        <Button
          label={primary.label}
          variant="tint"
          onPress={primary.onPress}
          style={styles.stateBtn}
        />
      ) : null}
      {secondary ? (
        <LinkButton
          label={secondary.label}
          onPress={secondary.onPress}
          style={styles.stateLink}
        />
      ) : null}
    </Card>
  );
}

/** The day's cards while the meals load; the words are for screen readers. */
function DietSkeleton() {
  const styles = useStyles();
  return (
    <View style={styles.stack}>
      <Text style={styles.srOnly}>Loading meals…</Text>
      <NutritionShape />
      <Bone style={[styles.bone, styles.boneSegment]} />
      <View>
        <HeadingShape />
        <Card flush style={styles.list}>
          {[0, 1, 2, 3].map((key) => (
            <View key={key} style={[styles.row, key > 0 ? styles.rule : null]}>
              <View style={styles.boneLines}>
                <Bone style={[styles.bone, styles.boneTitle]} />
                <Bone style={[styles.bone, styles.boneLine]} />
              </View>
              <Bone style={[styles.bone, styles.boneChip]} />
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}

type MeDay = Awaited<ReturnType<ReturnType<typeof stage1Api>["getMeDay"]>>;

type EditRowLike = {
  mutationId: string;
  status: string;
  operation: string;
  recordId: string;
  payloadJson: string;
};

const EMPTY_EDIT_ROWS: readonly EditRowLike[] = [];

const NO_EDIT_STATE: MealEditState = {
  ready: false,
  canEdit: false,
  canRemove: false,
  locked: false,
  until: null,
};

/** One day of Diet as cached per relationship and civil date (Z12-40). */
type DietDayBundle = {
  meals: MealAssignment[];
  day: MeDay | null;
};

/** The meal's window has opened (or passed): only then does it offer a log. */
function windowOpened(meal: MealAssignment, now: Date): boolean {
  return (
    meal.status === "overdue" ||
    now.getTime() >= new Date(meal.windowStartsAt).getTime()
  );
}

/** The meal's window has closed with nothing logged. */
function windowClosed(meal: MealAssignment, now: Date): boolean {
  return (
    meal.status === "overdue" ||
    now.getTime() > new Date(meal.windowEndsAt).getTime()
  );
}

/**
 * Meals whose log still waits in the outbox: eaten as planned, skipped, or
 * logged another way (`meal.deviate`, TR-08 and TR-26).
 */
function pendingDietLogIds(
  outbox: ReadonlyArray<{ status: string; operation: string; recordId: string }>,
): Set<string> {
  const ids = pendingMealLogIds(outbox);
  for (const row of outbox) {
    if (
      (row.status === "pending" || row.status === "in_flight") &&
      row.operation === "meal.deviate"
    ) {
      ids.add(row.recordId);
    }
  }
  return ids;
}

/** Lowercase a later item's first letter ("Roti × 2, ragi dosa"), not an acronym's. */
function laterItemName(name: string): string {
  if (name.length > 1 && name[1] === name[1]!.toUpperCase() && /[A-Z]/.test(name[1]!)) {
    return name;
  }
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/**
 * What a changed meal's row reads after its label (TR-26f, TR-07e): the foods
 * the trainee logged, or an ate-out meal's kcal. Null keeps the plan's line.
 */
function changedMealSummary(meal: MealAssignment): string | null {
  const compliance = meal.compliance;
  if (!compliance) return null;
  if (compliance.deviationKind === "logged_foods") {
    const names = (compliance.loggedItems ?? []).map((item, index) => {
      const name = cleanFoodLabel(item.name);
      const shown = index === 0 ? name : laterItemName(name);
      return item.quantity != null && item.quantity !== 1
        ? `${shown} × ${formatAmount(item.quantity)}`
        : shown;
    });
    return names.length > 0 ? names.join(", ") : null;
  }
  if (compliance.deviationKind === "restaurant") {
    const kcal = compliance.loggedTotals?.energyKcal;
    if (kcal != null) return `${formatNumber(Math.round(kcal))} kcal`;
    return compliance.notes?.trim() || null;
  }
  return null;
}

type DietTabProps = {
  relationship: CoachingRelationship;
  selectedDate: string;
  onSelectDate: (localDate: string) => void;
  onOpenOverlay: TraineeOverlayOpener;
  unreadNotifications?: number;
  /** The published plan, for the "Assigned plan" view. */
  planState?: EffectivePlanState;
  onRefreshPlan?: () => void;
  /**
   * False while Diet is a kept tab off screen (Z14-2); shown again, it
   * refreshes a day older than 30 s underneath what it shows.
   */
  active?: boolean;
};

/**
 * Diet day, v3 (Z12-42). The scope makes this body follow the system light or
 * dark setting; the screen below opts in with `<Screen v3>`.
 */
export function DietTab(props: DietTabProps) {
  return (
    <ThemeScope scheme="system" drivesSystemBars={false}>
      <DietTabBody {...props} />
    </ThemeScope>
  );
}

function DietTabBody({
  relationship,
  selectedDate,
  onSelectDate,
  onOpenOverlay,
  unreadNotifications = 0,
  planState = EFFECTIVE_PLAN_LOADING,
  onRefreshPlan,
  active: onScreen = true,
}: DietTabProps) {
  const styles = useStyles();
  const theme = useTheme();
  const { api, me } = useAuth();
  const s1 = stage1Api(api);
  const sync = useSyncEngine();
  const timeZone = me?.timezone ?? "UTC";
  // One day state for Today, Diet and Workout (Z12-40); kept current across
  // local midnight and app foregrounding (Z12-39).
  const dayState = useDayState({ selectedDate, onSelectDate, timeZone });
  const { today } = dayState;
  /** D-W12-7: a future day shows the plan with no way to log it. */
  const { isFuture, isToday } = dayState;
  const [view, setView] = useState<"day" | "plan">("day");
  /** A planned meal opened read-only on a future day (TR-07j without actions). */
  const [plannedMeal, setPlannedMeal] = useState<MealAssignment | null>(null);

  /**
   * One day of Diet, cached per relationship and date (Z12-40). The meals and
   * the week are reads Today shares, so a day seen on either tab is not
   * fetched twice.
   */
  const fetchDay = useCallback(
    async (
      date: string,
      { force }: { force: boolean },
    ): Promise<DietDayBundle> => {
      const [listed, day] = await Promise.all([
        sharedRead(
          cacheKey("meals", relationship.id, date, date),
          () =>
            api.listMealAssignments(relationship.id, {
              fromDate: date,
              toDate: date,
            }),
          { force },
        ),
        // As on Today (Z14-2): with a cached day a failed `GET /me/day` fails
        // the refresh, so meals and totals stay from one moment.
        s1.getMeDay(date).catch((err: unknown) => {
          if (getCached(dayViewKey("diet", relationship.id, date)) !== undefined) {
            throw err;
          }
          return null;
        }),
      ]);
      return {
        meals: sortMealsByTime(
          mealsForDay(scheduledAssignments(listed.items), date),
        ),
        day,
      };
    },
    [api, relationship.id, s1],
  );
  const dayCache = useTraineeDayCache({
    screen: "diet",
    relationshipId: relationship.id,
    date: selectedDate,
    fetchDay,
    active: onScreen,
  });
  const bundle = dayCache.data;
  /** The skeleton case only: a first visit to a day with nothing cached. */
  const loading = dayCache.firstLoad;
  const waited = useWaited(loading);
  const loadError = dayCache.error;
  const loadFailedOffline = loadError != null && isNetworkFailure(loadError);
  const lockStateKnown = bundle !== undefined && loadError == null;
  // A failed load is reported once per error (AGENTS.md: client error handling).
  useEffect(() => {
    if (loadError != null) reportError("DietTab.load", loadError);
  }, [loadError]);
  const dayTotals = bundle?.day ?? null;
  // Four-state, never a nullable model: see `WeekModelState` (CU23,
  // D-W3b-25). Cached per week and shared with Today (Z12-40).
  const { weekState, refresh: refreshWeek } = useTraineeWeek({
    relationshipId: relationship.id,
    selectedDate,
    getMeWeek: (start) => s1.getMeWeek(start),
    where: "DietTab.getMeWeek",
    active: onScreen,
  });
  // The strip keeps the last `GET /me/day` answer while the next day loads;
  // `navigatorDaysFor` applies it only to the date it names (Z5-8).
  const [stripDay, setStripDay] = useState<MeDay | null>(null);
  useEffect(() => {
    if (bundle?.day) setStripDay(bundle.day);
  }, [bundle]);

  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const deviceOffline = useDeviceOffline();
  const apiReachable = useApiReachable();
  // Offline is neutral (D-W14-9): a load that got no answer, an API last seen
  // unreachable, or a device with no network.
  const showOffline =
    loadFailedOffline || apiReachable === false || deviceOffline;
  // The phone's logs on top of the cached day (D-W14-6), wherever they were
  // made (here, Today, a sheet): the same overlay Today reads.
  const { overlay } = useOutboxOverlay({
    relationshipId: relationship.id,
    offline: showOffline,
  });
  /** Meals whose log is held up on the phone ("not sent yet", TR-07d). */
  const pendingSendIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, entry] of overlay.meals) {
      if (entry.unsent && entry.waiting) ids.add(id);
    }
    return ids;
  }, [overlay]);
  // Queued edits and removals of logged entries (Z14-13b): painted over the
  // day at once, so the card, totals and ring change before the server answers.
  const syncView = useSyncView();
  const outboxRows = syncView?.rows ?? EMPTY_EDIT_ROWS;
  // An edit or removal the server has just taken leaves the outbox before the
  // day's refreshed copy arrives: it stays applied until that copy carries it.
  const previousEditRows = useRef(new Map<string, EditRowLike>());
  const [sentEdits, setSentEdits] = useState<EditRowLike[]>([]);
  useEffect(() => {
    const current = new Map<string, EditRowLike>();
    for (const row of outboxRows) {
      if (row.operation === "meal.edit" || row.operation === "meal.remove") {
        current.set(row.mutationId, row);
      }
    }
    const left: EditRowLike[] = [];
    for (const [id, row] of previousEditRows.current) {
      if ((row.status === "pending" || row.status === "in_flight") && !current.has(id)) {
        left.push({ ...row, status: "sent" });
      }
    }
    previousEditRows.current = current;
    if (left.length > 0) setSentEdits((list) => [...list, ...left].slice(-20));
  }, [outboxRows]);
  // Drop a "sent" row once the refreshed day carries its result.
  useEffect(() => {
    if (!bundle?.meals || sentEdits.length === 0) return;
    const kept = pruneSentEdits(sentEdits, bundle.meals);
    if (kept.length !== sentEdits.length) setSentEdits(kept);
  }, [bundle, sentEdits]);
  const editRows = useMemo(() => [...outboxRows, ...sentEdits], [outboxRows, sentEdits]);
  const [actingId, setActingId] = useState<string | null>(null);
  const unresolvedExceptions = 1;
  /**
   * Statuses this phone applied before the server has them (a log saved in
   * the outbox). Shown over the cached day until the server's copy is logged
   * or the outbox no longer holds the log.
   */
  const optimisticStatus = useRef(new Map<string, MealAssignment["status"]>());
  const [optimisticVersion, setOptimisticVersion] = useState(0);
  /**
   * The photo choice sheet (TR-07m). `coachAsks` is true when it opened by
   * itself after a log because the plan asks for a photo of this meal
   * (D-W14-19); it is false when the trainee opened it from Add photo.
   */
  const [photoSheet, setPhotoSheet] = useState<{
    id: string;
    coachAsks: boolean;
  } | null>(null);
  /**
   * Picked photos on their way to the server (TR-07m2 / TR-07m3): durable
   * jobs in the device store that outlive this screen and a restart, and
   * attach once the log has a server entry id (`mealPhotoJobs.ts`).
   */
  const { jobs: photoJobs, runner: photoRunner } = useMealPhotoJobs();
  const coachName =
    relationship.trainerDisplayName?.split(/\s+/)[0] ?? "Your coach";

  // Z11b-1: every count, ring and row reads the selected day's meals only.
  const assignments = useMemo(() => {
    void optimisticVersion;
    const withEdits = overlayMealEdits(
      overlayMeals(mealsForDay(bundle?.meals ?? [], selectedDate), overlay),
      editRows,
    );
    return withEdits.map((meal) => {
      const next = optimisticStatus.current.get(meal.id);
      if (!next || isMealLoggedForCount(meal.status)) return meal;
      return meal.status === "pending" || meal.status === "overdue"
        ? { ...meal, status: next }
        : meal;
    });
  }, [bundle, selectedDate, optimisticVersion, overlay, editRows]);

  // The server's per-meal kcal of an entry being edited is out of date until
  // the edit lands: the edited figure counts instead.
  const totalsForDay = useMemo(() => {
    const totals = dayTotals?.totals ?? null;
    if (!totals) return null;
    const edited = new Set<string>();
    for (const row of editRows) {
      if (
        (row.status === "pending" || row.status === "in_flight" || row.status === "sent") &&
        (row.operation === "meal.edit" || row.operation === "meal.remove")
      ) {
        for (const meal of bundle?.meals ?? []) {
          if (meal.compliance?.id === row.recordId) edited.add(meal.prescription.id);
        }
      }
    }
    if (edited.size === 0) return totals;
    return {
      ...totals,
      perMeal: totals.perMeal.filter((row) => !edited.has(row.slotKey)),
    };
  }, [dayTotals, editRows, bundle]);

  /** Meals whose log the server has not answered yet (pending or in flight). */
  const unsentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, entry] of overlay.meals) {
      if (entry.unsent) ids.add(id);
    }
    return ids;
  }, [overlay]);

  // The photo runner looks here first for a meal's entry id, and tries again
  // whenever the day or the outbox changes (a log that just reached the server).
  useEffect(() => {
    if (!photoRunner) return;
    photoRunner.setHints(assignments);
    void photoRunner.kick();
  }, [photoRunner, assignments, showOffline]);

  // A photo that is on the server's copy of the log needs no job any more.
  useEffect(() => {
    if (!photoRunner) return;
    for (const meal of assignments) {
      if (meal.compliance?.mediaAssetId && photoJobs[meal.id]?.state === "done") {
        photoRunner.forget(meal.id);
      }
    }
  }, [photoRunner, assignments, photoJobs]);

  // After each load of the day: read which logs still wait in the outbox,
  // and drop optimistic statuses the server now has (or the outbox lost).
  useEffect(() => {
    if (!bundle) return;
    let active = true;
    void (async () => {
      let pendingIds: Set<string>;
      try {
        pendingIds = pendingDietLogIds(await sync.store.listOutbox());
      } catch (err) {
        // Unreadable outbox: keep what this phone applied as waiting rather
        // than claiming it was sent.
        reportError("DietTab.listOutbox", err);
        pendingIds = new Set(optimisticStatus.current.keys());
      }
      if (!active) return;
      let changed = false;
      for (const meal of bundle.meals) {
        if (!optimisticStatus.current.has(meal.id)) continue;
        const stillWaiting =
          pendingIds.has(meal.id) &&
          (meal.status === "pending" || meal.status === "overdue");
        if (isMealLoggedForCount(meal.status) || !stillWaiting) {
          optimisticStatus.current.delete(meal.id);
          changed = true;
        }
      }
      if (changed) setOptimisticVersion((n) => n + 1);
    })();
    return () => {
      active = false;
    };
  }, [bundle, sync]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setActionError(null);
    await Promise.all([dayCache.refresh(), refreshWeek()]);
    setRefreshing(false);
  }, [dayCache, refreshWeek]);

  const nutritionRings = useMemo(
    () => buildNutritionRings(assignments, totalsForDay),
    [assignments, totalsForDay],
  );
  // One kcal source for the ring and the meal rows (D-W11-6); each day sum is
  // rounded once (Z12-42).
  const kcalSummary = useMemo(
    () => dayKcalSummary(assignments, totalsForDay, selectedDate),
    [assignments, totalsForDay, selectedDate],
  );
  const kcalRowById = useMemo(
    () => new Map(kcalSummary.rows.map((row) => [row.id, row])),
    [kcalSummary],
  );
  const rings = nutritionRings.map((ring) =>
    ring.key === "kcal"
      ? {
          ...ring,
          logged: kcalSummary.loggedTotal,
          assigned: kcalSummary.plannedTotal,
        }
      : ring,
  );
  const now = new Date();

  const focusMealId = useMemo(() => {
    // A future day has no "due now" meal: every meal is a planned row.
    if (isFuture) return null;
    const hero = nextUp({
      meals: assignments,
      workout: null,
      checkin: null,
      timeZone,
    });
    // A meal whose window has not opened yet offers no log (Z12-41 hand-off):
    // it stays a planned row until it opens.
    if (hero?.kind === "meal" && windowOpened(hero.meal, new Date())) {
      return hero.meal.id;
    }
    return null;
  }, [assignments, isFuture, timeZone]);

  function applyOptimistic(id: string, status: MealAssignment["status"]) {
    optimisticStatus.current.set(id, status);
    setOptimisticVersion((n) => n + 1);
  }

  /**
   * TR-26f: a meal saved on another screen (food search, Something
   * different) comes back here as a toast. Taken once, so the toast shows on
   * this visit only. A log still in the outbox reads as changed and waiting.
   */
  const savedNotice = useMealSavedNotice(relationship.id);
  const [savedToast, setSavedToast] = useState<MealSavedNotice | null>(null);
  const [viewMealId, setViewMealId] = useState<string | null>(null);
  /** Change this log (Z14-13b): the edit flow, the remove confirm and the toast. */
  const [editMealId, setEditMealId] = useState<string | null>(null);
  const [removeMealId, setRemoveMealId] = useState<string | null>(null);
  const [editToast, setEditToast] = useState<{ id: number; message: string } | null>(null);
  const afterSheet = useRef<(() => void) | null>(null);
  const afterSheetFallback = useRef<ReturnType<typeof setTimeout> | null>(null);
  function runAfterSheet() {
    if (afterSheetFallback.current) clearTimeout(afterSheetFallback.current);
    afterSheetFallback.current = null;
    const next = afterSheet.current;
    afterSheet.current = null;
    next?.();
  }
  useEffect(
    () => () => {
      if (afterSheetFallback.current) clearTimeout(afterSheetFallback.current);
    },
    [],
  );
  /**
   * D-DPF-1: every meal card is an accordion. Only the trainee's own taps are
   * stored here; a card with no entry follows the default (the next unlogged
   * meal whose window has opened is open, everything else closed). The state
   * lasts while Diet stays mounted.
   */
  const [openById, setOpenById] = useState<Record<string, boolean>>({});
  const isOpenCard = (id: string, byDefault: boolean) => openById[id] ?? byDefault;
  const toggleCard = (id: string, byDefault: boolean) =>
    setOpenById((prev) => ({ ...prev, [id]: !(prev[id] ?? byDefault) }));
  // Logging a meal closes it and opens the next unlogged one: drop the taps
  // for the card that just left focus and the one that took its place.
  // Meals logged since they were on screen unlogged: their chip fades in once.
  const unlogged = useRef(new Set<string>());
  const justLogged = useRef(new Set<string>());
  justLogged.current = new Set(
    assignments
      .filter((meal) => isMealLoggedForCount(meal.status) && unlogged.current.has(meal.id))
      .map((meal) => meal.id),
  );
  useEffect(() => {
    unlogged.current = new Set(
      assignments
        .filter((meal) => !isMealLoggedForCount(meal.status))
        .map((meal) => meal.id),
    );
  }, [assignments]);
  const lastFocusRef = useRef<string | null>(focusMealId);
  useEffect(() => {
    const previous = lastFocusRef.current;
    lastFocusRef.current = focusMealId;
    if (previous === focusMealId) return;
    setOpenById((prev) => {
      const next = { ...prev };
      if (previous) delete next[previous];
      if (focusMealId) delete next[focusMealId];
      return next;
    });
  }, [focusMealId]);
  useEffect(() => {
    if (onScreen) return;
    setViewMealId(null);
  }, [onScreen]);
  const toastSeq = useRef(0);

  // The server's edit window is the only 24 h rule (D-W14-22): this only
  // wakes the screen when it passes, so Edit and Remove go away on an open screen.
  const nextEditClose = useMemo(() => {
    const instants = assignments
      .map((meal) => meal.compliance?.editableUntil)
      .filter((until): until is string => until != null)
      .map((until) => Date.parse(until))
      .filter((at) => at > Date.now());
    return instants.length > 0 ? Math.min(...instants) : null;
  }, [assignments]);
  const [, setEditTick] = useState(0);
  useEffect(() => {
    if (nextEditClose == null) return undefined;
    const wait = Math.min(nextEditClose - Date.now() + 250, 2 ** 31 - 1);
    if (wait <= 0) return undefined;
    const handle = setTimeout(() => setEditTick((n) => n + 1), wait);
    return () => clearTimeout(handle);
  }, [nextEditClose]);

  /**
   * Closes the logged sheet, then runs `next`. On iOS a sheet opened in the
   * same tick as another leaves never shows, so it waits for `onClosed`.
   */
  function closeViewThen(next: () => void) {
    setViewMealId(null);
    if (Platform.OS === "ios") {
      afterSheet.current = next;
      // MFX-5: if `onClosed` never fires (the sheet unmounts with the meal),
      // the action still runs, once, after the close animation.
      if (afterSheetFallback.current) clearTimeout(afterSheetFallback.current);
      afterSheetFallback.current = setTimeout(runAfterSheet, 450);
    } else {
      setTimeout(next, 0);
    }
  }
  useEffect(() => {
    if (!savedNotice) return;
    // A log still in the outbox already reads as changed and waiting through
    // the outbox overlay; the notice only brings the toast.
    takeMealSaved(savedNotice.id);
    setSavedToast(savedNotice);
    // D-W14-19: a changed portion, ate out or log-it-myself save asks for the
    // photo too when the plan wants one (unless a photo is already on its way).
    const saved = bundle?.meals.find((m) => m.id === savedNotice.assignmentId);
    if (saved?.photoRequired && !photoRunner?.snapshot()[saved.id]) {
      setPhotoSheet({ id: saved.id, coachAsks: true });
    }
  }, [savedNotice]);

  async function confirmMeal(assignment: MealAssignment) {
    setActingId(assignment.id);
    setActionError(null);
    applyOptimistic(assignment.id, "confirmed");
    try {
      await confirmMealAssignment(
        api,
        sync,
        relationship.id,
        assignment,
        coachName,
      );
      // The log is on the phone and shows as logged now (D-W14-6); the push
      // and the day's refresh run behind it. D-W14-19: when the plan asks for
      // a photo, the sheet opens now, online or not; the photo waits on the
      // phone for the log's server entry id.
      if (assignment.photoRequired) {
        setPhotoSheet({ id: assignment.id, coachAsks: true });
      }
      invalidateRelationshipDayData(relationship.id);
    } catch (err) {
      // `MealSyncError` carries the app's own static text; anything else is
      // shown as fixed copy, never the raw error (AGENTS.md client errors).
      reportError("DietTab.confirmMeal", err);
      setActionError(
        userFacingMessage(err, {
          fallback: "Couldn't save that meal. Try again.",
        }),
      );
      optimisticStatus.current.delete(assignment.id);
      setOptimisticVersion((n) => n + 1);
    } finally {
      setActingId(null);
    }
  }

  /** Camera or gallery, then resize to 1600 px JPEG; the job sends itself. */
  async function choosePhoto(source: MealPhotoSource) {
    const sheet = photoSheet;
    setPhotoSheet(null);
    if (!sheet || !photoRunner) return;
    const meal = assignments.find((m) => m.id === sheet.id);
    if (!meal) return;
    let picked;
    try {
      picked = await pickMealPhoto(source);
    } catch (err) {
      reportError("DietTab.pickPhoto", err);
      setActionError(
        err instanceof MealPhotoError
          ? err.message
          : "Couldn't open the photo. Try again.",
      );
      return;
    }
    if (!picked) return;
    const chosen = picked;
    await photoRunner.addPicked(
      {
        assignmentId: meal.id,
        relationshipId: relationship.id,
        localDate: meal.localDate,
        uri: chosen.uri,
      },
      () => prepareMealPhoto(chosen),
    );
  }

  /**
   * The server's entry id for a logged meal; null while the log is only on
   * the phone (a `local-` id) or still in the outbox. Add photo waits for it.
   */
  function entryIdOf(meal: MealAssignment): string | null {
    return serverEntryId(meal, unsentIds);
  }

  // The overlay opens at once with the meal's name and plan kcal (TR-08a2).
  const openSomethingDifferent = (meal: MealAssignment) =>
    onOpenOverlay({
      screen: "something_different",
      assignmentId: meal.id,
      mealName: cleanFoodLabel(meal.mealName),
      planKcal: nutrientsFromMealPrescription(meal).kcal,
    });

  /**
   * D-W12-7 (TR-07k): on a future day a meal is a planned row. Tapping it
   * opens the read-only planned meal; there is no log action anywhere on it.
   */
  function renderPlannedRow(meal: MealAssignment, index: number) {
    const planKcal = nutrientsFromMealPrescription(meal).kcal;
    const name = cleanFoodLabel(meal.mealName);
    return (
      <Pressable
        key={meal.id}
        accessibilityRole="button"
        accessibilityLabel={`${name}, planned`}
        accessibilityHint="Shows the planned meal"
        onPress={() => setPlannedMeal(meal)}
        style={({ pressed }) => [
          styles.row,
          index > 0 ? styles.rule : null,
          pressed ? styles.pressed : null,
        ]}
      >
        <View style={styles.rowText}>
          <Text variant="bodyStrong">{mealHeading(meal)}</Text>
          <Text variant="caption" numberOfLines={2}>
            {[planKcal > 0 ? `${formatNumber(planKcal)} kcal` : null, plannedSummaryLine(meal)]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <StatusChip label="Planned" tone="neutral" />
      </Pressable>
    );
  }

  /**
   * TR-07m2 / TR-07m3 / TR-07m4: the photo part of a logged card. Uploading,
   * failed (with Try again and Remove photo), waiting for a connection, a
   * photo that is on the log, or a small Add photo while the entry can still
   * be edited (`editableUntil`, Z14-11). Never silent.
   */
  function renderPhotoArea(
    meal: MealAssignment,
    ctx: {
      isLogged: boolean;
      isSkipped: boolean;
      isLocked: boolean;
      waiting: boolean;
      name: string;
    },
  ) {
    const job = photoJobs[meal.id];
    // A photo on its way shows even while the log itself waits to send: the
    // photo is kept on the phone and attaches once the log has reached the
    // server (`mealPhotoJobs.ts`).
    if (job && job.state !== "done" && !ctx.isSkipped) {
      const failed = job.state === "failed";
      const entryReady = entryIdOf(meal) != null;
      const offline = showOffline || job.offline;
      const queued =
        job.state === "waiting" && (offline || !entryReady || ctx.waiting);
      const text = failed
        ? (job.message ?? "Photo didn't upload. Your meal is still logged.")
        : queued
          ? offline
            ? "You're offline. The photo is saved on your phone and sends when you're back."
            : "The photo sends as soon as your meal is saved."
          : job.state === "preparing"
            ? "Getting the photo ready\u2026"
            : "Uploading photo\u2026";
      return (
        <View style={styles.photoArea} testID="meal-photo-status">
          <View style={styles.photoStatus}>
            <Image
              source={{ uri: job.uri }}
              style={styles.photoThumb}
              accessibilityLabel={`Photo of ${ctx.name}`}
            />
            <View style={styles.photoStatusText}>
              <Text variant="caption" tone={failed ? "crit" : "ink3"}>
                {text}
              </Text>
            </View>
            {!failed && !queued ? (
              <ActivityIndicator color={theme.colors.brand} />
            ) : null}
          </View>
          {failed ? (
            <View style={styles.photoButtons}>
              <Button
                size="sm"
                variant="tint"
                label="Try again"
                onPress={() => photoRunner?.retry(meal.id)}
                style={styles.flexBtn}
                testID="meal-photo-retry"
              />
              <Button
                size="sm"
                variant="tint"
                label="Remove photo"
                onPress={() => void photoRunner?.remove(meal.id)}
                style={styles.flexBtn}
                testID="meal-photo-remove"
              />
            </View>
          ) : null}
        </View>
      );
    }
    if (!ctx.isLogged || ctx.isSkipped || ctx.waiting) return null;
    if (job?.state === "done" || meal.compliance?.mediaAssetId) {
      return (
        <View style={styles.photoArea} testID="meal-photo-added">
          <View style={styles.photoStatus}>
            {job?.uri ? (
              <Image
                source={{ uri: job.uri }}
                style={styles.photoThumb}
                accessibilityLabel={`Photo of ${ctx.name}`}
              />
            ) : (
              <Glyph name="check" size={20} color={theme.colors.done} />
            )}
            <View style={styles.photoStatusText}>
              <Text variant="caption">Photo added for {coachName}</Text>
            </View>
          </View>
        </View>
      );
    }
    return null;
  }

  /** The sheet's wording for a closed window, inline on an open logged card. */
  function renderLockActions(meal: MealAssignment) {
    const coachFirst = coachName.split(" ")[0] ?? coachName;
    return (
      <View style={styles.photoArea} testID="meal-lock-actions">
        <Text variant="caption">Logged entries can be changed for 24 hours.</Text>
        <Button
          size="sm"
          variant="tint"
          label={`Ask ${coachFirst} to fix it`}
          onPress={() => askCoachAbout(meal)}
          testID="meal-ask-coach"
        />
      </View>
    );
  }

  function askCoachAbout(meal: MealAssignment) {
    onOpenOverlay({
      screen: "ask_coach",
      itemType: "meal_assignment",
      itemId: meal.id,
      itemLabel: `${cleanFoodLabel(meal.mealName)} log`,
      dateLabel: formatCivilDate(meal.localDate),
      topic: "Other",
    });
  }

  /**
   * TR-07m4: small Add photo and Edit on an open logged card (D-DPF-1), with
   * "Editable until …" under them. Shown only while the server says the entry
   * can still be edited (`editableUntil`); a closed window shows the lock line
   * instead (`renderLockActions`).
   */
  function renderEditActions(meal: MealAssignment, state: MealEditState) {
    if (!state.canEdit || !state.until) return null;
    const job = photoJobs[meal.id];
    const photoOnLog = Boolean(job || meal.compliance?.mediaAssetId);
    // A photo on its way bumps the entry's version, and a queued edit would
    // then be refused: each waits for the other (Z14-13b fix round 1).
    const photoBusy = isMealPhotoUnfinished(job);
    const editQueued = hasQueuedMealEdit(outboxRows, meal.compliance?.id);
    return (
      <View style={styles.photoArea} testID="meal-edit-actions">
        <View style={styles.photoButtons}>
          {photoOnLog || editQueued ? null : (
            <Button
              size="sm"
              variant="tint"
              label="Add photo"
              icon={<Glyph name="camera" size={16} color={theme.colors.brandInk} />}
              onPress={() => setPhotoSheet({ id: meal.id, coachAsks: false })}
              style={styles.flexBtn}
              testID="meal-add-photo"
            />
          )}
          {photoBusy ? null : (
            <Button
              size="sm"
              variant="tint"
              label="Edit"
              icon={<Glyph name="edit" size={16} color={theme.colors.brandInk} />}
              onPress={() => setEditMealId(meal.id)}
              style={styles.flexBtn}
              testID="meal-edit"
            />
          )}
        </View>
        <Text variant="caption">
          Editable until {mealEditUntilLabel(state.until, timeZone, now)}
        </Text>
      </View>
    );
  }

  function renderRow(meal: MealAssignment, index: number) {
    if (isFuture) return renderPlannedRow(meal, index);
    const lockCopy = lockStateKnown ? mealLockCopy(meal, coachName) : null;
    const isLocked = Boolean(lockCopy);
    const isLogged = isMealLoggedForCount(meal.status);
    const isSkipped = meal.status === "skipped";
    const waiting = pendingSendIds.has(meal.id) && isLogged && !isSkipped;
    const kcalRow = kcalRowById.get(meal.id);
    const planKcal = nutrientsFromMealPrescription(meal).kcal;
    const shownKcal = isLogged
      ? isSkipped
        ? null
        : (kcalRow?.kcal ?? null)
      : planKcal;
    const missed = !isLogged && !isLocked && windowClosed(meal, now);
    const name = cleanFoodLabel(meal.mealName);
    const canLogNow =
      !isLogged &&
      canShowMealLogActions({
        lockStateKnown,
        selectedDate,
        today,
        meal,
        unresolvedExceptionCount: unresolvedExceptions,
      }) &&
      windowOpened(meal, now);
    // Edit, Remove and Add photo come from the server's `editableUntil` and
    // `canRemove` (Z14-13b, D-W14-22); nothing here works out the 24 h rule.
    const editState = mealEditState(meal, {
      unsentIds: unsentIds,
      lockStateKnown,
      now: now.getTime(),
    });
    const opensLogged = isLogged && !isSkipped;
    const cardOpen = opensLogged && isOpenCard(meal.id, false);
    const summary = plannedSummaryLine(meal);

    const statusLine = isLocked
      ? lockCopy
      : waiting
        ? meal.status === "modified"
          ? `${deviationLabel(meal.compliance?.deviationKind)} · not sent yet`
          : "Eaten as planned · not sent yet"
        : null;
    // What was eaten or planned, with its kcal, on one or two lines.
    const kcalText = shownKcal != null ? `${formatNumber(shownKcal)} kcal` : null;
    const what = (meal.status === "modified" ? changedMealSummary(meal) : null) ?? summary;
    const detail = isSkipped
      ? null
      : // An ate-out meal is known by its kcal alone: said once.
        [kcalText, what === kcalText ? null : what].filter(Boolean).join(" · ");

    // An unlogged, unlocked row opens its planned meal (TR-07j).
    const opensDetail = !isLogged && !isLocked;
    return (
      <View key={meal.id} style={index > 0 ? styles.rule : null}>
        <View style={styles.row}>
          <Pressable
            disabled={!opensDetail && !opensLogged}
            accessibilityRole="button"
            accessibilityLabel={
              opensLogged ? `${name}, logged` : opensDetail ? `${name}, planned` : undefined
            }
            accessibilityHint={
              opensLogged
                ? cardOpen
                  ? "Hides the meal's actions"
                  : "Shows what you logged and how to change it"
                : opensDetail
                  ? "Shows the planned meal"
                  : undefined
            }
            accessibilityState={opensLogged ? { expanded: cardOpen } : undefined}
            aria-expanded={opensLogged ? cardOpen : undefined}
            onPress={() =>
              opensLogged ? toggleCard(meal.id, false) : setPlannedMeal(meal)
            }
            style={styles.rowMain}
          >
            <View style={styles.rowText}>
              <Text variant="bodyStrong" tone={isLocked ? "ink3" : "ink"}>
                {mealHeading(meal)}
              </Text>
              {statusLine ? <Text variant="caption">{statusLine}</Text> : null}
              {!isLocked && detail ? (
                <Text variant="caption" numberOfLines={2}>
                  {meal.status === "modified" && !waiting ? (
                    <Text variant="caption" tone="warn" style={styles.strong}>
                      {`${deviationLabel(meal.compliance?.deviationKind)} · `}
                    </Text>
                  ) : missed ? (
                    <Text variant="caption" tone="crit" style={styles.strong}>
                      {"Not logged yet · "}
                    </Text>
                  ) : null}
                  {detail}
                </Text>
              ) : null}
              {isLogged && !isSkipped && meal.compliance?.lastEditedByRole === "trainee" ? (
                <Text
                  variant="caption"
                  tone="brandInk"
                  style={styles.strong}
                  testID="meal-edited-tag"
                >
                  Edited
                </Text>
              ) : null}
              {isLogged ? (
                <CoachLogBadge
                  loggedByRole={meal.compliance?.loggedByRole}
                  lastEditedByRole={meal.compliance?.lastEditedByRole}
                  editedAt={meal.compliance?.updatedAt}
                  timeZone={timeZone}
                />
              ) : null}
            </View>
            {waiting ? (
              <View>
                <StatusChip label="Not sent yet" tone="neutral" />
              </View>
            ) : isSkipped ? (
              <View>
                <StatusChip label="Skipped" tone="neutral" />
              </View>
            ) : isLogged ? (
              <Reveal play={justLogged.current.has(meal.id)}>
                <StatusChip label="✓ Logged" tone="positive" />
              </Reveal>
            ) : isLocked ? (
              <View>
                <StatusChip label="Closed" tone="neutral" />
              </View>
            ) : null}
            {opensLogged || (opensDetail && !(missed && canLogNow)) ? (
              <View style={cardOpen ? styles.turned : null}>
                <Glyph
                  name={opensLogged ? "down" : "next"}
                  size={18}
                  color={theme.colors.ink3}
                />
              </View>
            ) : null}
          </Pressable>
          {missed && canLogNow ? (
            <Button
              size="sm"
              variant="tint"
              label="Log"
              accessibilityLabel={`Log ${name}`}
              onPress={() => openSomethingDifferent(meal)}
            />
          ) : null}
        </View>
        {renderPhotoArea(meal, {
          isLogged,
          isSkipped,
          isLocked,
          waiting,
          name,
        })}
        <Fold key="actions" open={cardOpen}>
          {!waiting && editState.ready
            ? editState.canEdit
              ? renderEditActions(meal, editState)
              : renderLockActions(meal)
            : null}
          <LinkButton
            arrow
            label="See what you logged"
            accessibilityLabel={`See what you logged for ${name}`}
            onPress={() => setViewMealId(meal.id)}
            style={styles.detailsLink}
            testID="meal-details"
          />
        </Fold>
      </View>
    );
  }

  function renderFocusMeal(meal: MealAssignment, index: number) {
    const canLog = canShowMealLogActions({
      lockStateKnown,
      selectedDate,
      today,
      meal,
      unresolvedExceptionCount: unresolvedExceptions,
    });
    const kcal = kcalRowById.get(meal.id)?.kcal ?? null;
    const name = cleanFoodLabel(meal.mealName);
    const due = mealDueStatusLabel(meal, timeZone, now);
    const overdue = due === "Overdue";
    const cardOpen = isOpenCard(meal.id, true);

    return (
      <View
        key={meal.id}
        style={index > 0 ? styles.rule : null}
        testID="diet-focus-meal"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, planned`}
          accessibilityState={{ expanded: cardOpen }}
          aria-expanded={cardOpen}
          onPress={() => toggleCard(meal.id, true)}
          style={styles.row}
        >
          <View style={styles.rowText}>
            <Text variant="bodyStrong">{mealHeading(meal)}</Text>
            <Text variant="caption" numberOfLines={2}>
              {[kcal != null ? `${formatNumber(kcal)} kcal` : null, plannedSummaryLine(meal)]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          <View>
            <StatusChip
              label={overdue ? "Overdue" : due === "due now" ? "Due now" : due}
              tone={overdue ? "critical" : "info"}
            />
          </View>
          <View style={cardOpen ? styles.turned : null}>
            <Glyph name="down" size={18} color={theme.colors.ink3} />
          </View>
        </Pressable>
        <Fold key="actions" open={cardOpen && canLog}>
          <View style={styles.actions}>
            <Button
              label="Eaten as planned"
              loading={actingId === meal.id}
              onPress={() => void confirmMeal(meal)}
            />
            <Button
              testID="diet-something-different"
              label="Something different"
              variant="tint"
              onPress={() => openSomethingDifferent(meal)}
            />
          </View>
        </Fold>
      </View>
    );
  }

  const loggedCount = assignments.filter((m) =>
    isMealLoggedForCount(m.status),
  ).length;
  // The centred error state: nothing to show for the day and the load failed
  // (TR-07i). With a cached day the content stays and a short banner says so.
  const showLoadError = loadError != null && bundle === undefined;
  // The connection copy only when the failure was a connection one; an API
  // error shows its own curated message, anything else (a ZodError included)
  // stays neutral (AGENTS.md: no misleading catch).
  const loadErrorBody = loadFailedOffline
    ? "Check your connection. Anything you logged is saved on your phone."
    : userFacingMessage(loadError, { fallback: "Something went wrong. Try again." });
  const staleError =
    loadError != null && bundle !== undefined && !loadFailedOffline;
  const sentCount = pendingSendIds.size;
  const viewMeal = viewMealId
    ? (assignments.find((meal) => meal.id === viewMealId) ?? null)
    : null;
  const viewEditState = viewMeal
    ? mealEditState(viewMeal, { unsentIds, lockStateKnown, now: now.getTime() })
    : NO_EDIT_STATE;
  const viewPhotoBusy = viewMeal
    ? isMealPhotoUnfinished(photoJobs[viewMeal.id])
    : false;
  const viewEditQueued = viewMeal
    ? hasQueuedMealEdit(outboxRows, viewMeal.compliance?.id)
    : false;
  const editMeal = editMealId
    ? (assignments.find((meal) => meal.id === editMealId) ?? null)
    : null;
  const removeMeal = removeMealId
    ? (assignments.find((meal) => meal.id === removeMealId) ?? null)
    : null;
  function showEditToast(message: string) {
    toastSeq.current += 1;
    setEditToast({ id: toastSeq.current, message });
  }
  const savedToastMessage = savedToast
    ? savedToast.kcal != null
      ? `${savedToast.mealName} saved · ${formatNumber(savedToast.kcal)} kcal`
      : `${savedToast.mealName} saved`
    : null;
  const offlineNote =
    sentCount > 0
      ? `Offline. ${sentCount === 1 ? "1 meal is" : `${sentCount} meals are`} saved on your phone and will send when you’re back.`
      : `Offline. Your logs are saved on your phone and will send when you’re back.`;

  return (
    // A horizontal swipe anywhere on the screen moves a day (Z12-40): a
    // native pan around the whole screen, so the empty space under a short
    // day counts too.
    <GestureDetector gesture={dayState.swipeGesture}>
      <Screen
        v3
        chrome="app"
        title="Diet"
        mast={
          <Mast
            title="Diet"
            subtitle={dayEyebrow(selectedDate, dayState.kind, `${coachName}’s plan`)}
            subtitleTestID="day-eyebrow"
            actions={
              <>
                <IconButton
                  icon="book"
                  accessibilityLabel="Meal plan"
                  onPress={() => onOpenOverlay({ screen: "meal_plan" })}
                />
                <BellButton
                  unread={unreadNotifications}
                  onPress={() => onOpenOverlay({ screen: "notifications" })}
                  testID="diet-bell"
                />
              </>
            }
          >
            {/*
              The shared v3 strip (Z12-40): the same control, day states and
              moves as Today and Workout. Its states come from `GET /me/week`
              and the day's own `GET /me/day` (Z5-8), so the tabs never disagree.
            */}
            <TraineeDateNavigator
              selectedDate={selectedDate}
              onSelectDate={onSelectDate}
              weekState={weekState}
              day={dayTotals ?? stripDay}
              showPreviewBanner={false}
            />
          </Mast>
        }
        refreshing={refreshing}
        onRefresh={() => void onRefresh()}
        footerVariant="toast"
        footer={
          editToast ? (
            <Snackbar
              key={editToast.id}
              leadingCheck
              message={editToast.message}
              onDismiss={() => setEditToast(null)}
            />
          ) : savedToast && savedToastMessage ? (
            <Snackbar
              key={savedToast.id}
              leadingCheck
              message={savedToastMessage}
              actionLabel="View"
              onAction={() => {
                if (savedToast.localDate !== selectedDate) {
                  onSelectDate(savedToast.localDate);
                }
                setViewMealId(savedToast.assignmentId);
              }}
            />
          ) : undefined
        }
      >
        <View style={styles.swipeBody}>
          {!showOffline && sentCount > 0 ? (
            <Text
              variant="caption"
              style={styles.strong}
              accessibilityLabel={`Waiting to send ${sentCount}`}
            >
              Waiting to send {sentCount}
            </Text>
          ) : null}
          {actionError ? <ErrorBanner message={actionError} /> : null}
          {staleError ? (
            <ErrorBanner message="Couldn’t refresh your meals. Pull down to try again." />
          ) : null}
          {/*
            The week strip's states come from `GET /me/week`. When that call
            fails the dots carry no state and the trainee is told so (CU23,
            D-W3b-25): they are never filled in from the date alone.
          */}
          {weekState.status === "unavailable" ? (
            <ErrorBanner message={WEEK_UNAVAILABLE_MESSAGE} />
          ) : null}
          {isFuture ? (
            <FutureDayBanner
              kind="neutral"
              text={dietFutureBannerText(coachName, selectedDate)}
            />
          ) : null}
          {/* TR-07d: offline is neutral, never an alert (D-W14-9). */}
          {showOffline && !showLoadError ? (
            <OfflineBanner message={offlineNote} testID="diet-offline-banner" />
          ) : null}

          {showLoadError ? (
            <StateCard
              testID="diet-load-error"
              icon="cloudAlert"
              title="Couldn’t load your meals"
              body={loadErrorBody}
              primary={{
                label: "Try again",
                onPress: () => void onRefresh(),
              }}
            />
          ) : loading ? (
            <DietSkeleton />
          ) : assignments.length === 0 ? (
            isFuture ? (
              <StateCard
                testID="diet-no-meals"
                icon="meal"
                title="No meals planned"
              />
            ) : (
              <StateCard
                testID="diet-no-meals"
                icon="meal"
                title="No meals planned today"
                body={`${coachName} hasn’t set meals for today.`}
                secondary={{
                  label: `Ask ${coachName} on WhatsApp`,
                  onPress: () =>
                    onOpenOverlay({
                      screen: "ask_coach",
                      itemType: "plan_version",
                      itemId: "plan",
                      itemLabel: "Meal plan",
                      dateLabel: formatCivilDate(selectedDate),
                    }),
                }}
              />
            )
          ) : (
            <RevealEach play={waited}>
              <NutritionPanel rings={rings} testID="diet-summary" />
              <SegmentedControl
                options={[
                  { id: "day", label: isToday ? "Today" : "This day" },
                  { id: "plan", label: "Assigned plan" },
                ]}
                value={view}
                onChange={setView}
              />
              {view === "plan" ? (
                <MealPlanContent
                  planState={planState}
                  coachName={coachName}
                  onRetryPlan={onRefreshPlan}
                />
              ) : (
                <View>
                  <SectionTitle
                    title={isToday ? "Today’s meals" : "Meals"}
                    right={
                      isFuture ? null : (
                        <View style={styles.countTag}>
                          <Text
                            variant="caption"
                            tone="brandInk"
                            style={styles.strong}
                            testID="meals-logged"
                          >
                            {loggedCount} of {assignments.length} logged
                          </Text>
                        </View>
                      )
                    }
                  />
                  <Card flush style={styles.list}>
                    {assignments.map((meal, index) =>
                      meal.id === focusMealId
                        ? renderFocusMeal(meal, index)
                        : renderRow(meal, index),
                    )}
                  </Card>
                  <Text variant="caption" style={styles.hint}>
                    {isFuture
                      ? "Tap a meal to see what’s planned."
                      : "Tap a meal to see it, change it or add a photo."}
                  </Text>
                </View>
              )}
            </RevealEach>
          )}

          {viewMeal ? (
            <LoggedMealSheet
              meal={viewMeal}
              coachName={coachName}
              timeZone={timeZone}
              waitingToSend={pendingSendIds.has(viewMeal.id)}
              onClose={() => setViewMealId(null)}
              onClosed={runAfterSheet}
              edit={viewEditState}
              onEdit={
                viewPhotoBusy
                  ? undefined
                  : () => closeViewThen(() => setEditMealId(viewMeal.id))
              }
              onAddPhoto={
                viewEditState.canEdit &&
                !viewEditQueued &&
                !viewMeal.compliance?.mediaAssetId &&
                !photoJobs[viewMeal.id]
                  ? () =>
                      closeViewThen(() =>
                        setPhotoSheet({ id: viewMeal.id, coachAsks: false }),
                      )
                  : undefined
              }
              onRemove={
                viewPhotoBusy
                  ? undefined
                  : () => closeViewThen(() => setRemoveMealId(viewMeal.id))
              }
              onAskCoach={() => closeViewThen(() => askCoachAbout(viewMeal))}
            />
          ) : null}
          {editMeal ? (
            <MealEditScreen
              meal={editMeal}
              relationshipId={relationship.id}
              coachName={coachName}
              canRemove={
                mealEditState(editMeal, {
                  unsentIds,
                  lockStateKnown,
                  now: now.getTime(),
                }).canRemove && !isMealPhotoUnfinished(photoJobs[editMeal.id])
              }
              onClose={() => setEditMealId(null)}
              onEdited={() => {
                setEditMealId(null);
                showEditToast(`${cleanFoodLabel(editMeal.mealName)} updated · ${coachName} sees the change`);
              }}
              onRemoved={() => {
                setEditMealId(null);
                showEditToast(`${cleanFoodLabel(editMeal.mealName)} log removed · ${coachName} sees the change`);
              }}
            />
          ) : null}
          {removeMeal ? (
            <RemoveLogConfirm
              meal={removeMeal}
              relationshipId={relationship.id}
              coachName={coachName}
              onCancel={() => setRemoveMealId(null)}
              onRemoved={() => {
                setRemoveMealId(null);
                showEditToast(`${cleanFoodLabel(removeMeal.mealName)} log removed · ${coachName} sees the change`);
              }}
            />
          ) : null}
          {plannedMeal ? (
            <PlannedMealSheet
              meal={plannedMeal}
              coachName={coachName}
              timeZone={timeZone}
              onClose={() => setPlannedMeal(null)}
              actions={
                !isFuture &&
                canShowMealLogActions({
                  lockStateKnown,
                  selectedDate,
                  today,
                  meal: plannedMeal,
                  unresolvedExceptionCount: unresolvedExceptions,
                }) &&
                windowOpened(plannedMeal, now)
                  ? {
                      onEaten: () => {
                        const meal = plannedMeal;
                        setPlannedMeal(null);
                        void confirmMeal(meal);
                      },
                      onDifferent: () => {
                        const meal = plannedMeal;
                        setPlannedMeal(null);
                        openSomethingDifferent(meal);
                      },
                    }
                  : undefined
              }
            />
          ) : null}
          {photoSheet ? (
            <MealPhotoSheet
              visible
              mealName={cleanFoodLabel(
                assignments.find((m) => m.id === photoSheet.id)?.mealName ?? "Meal",
              )}
              coachAsks={photoSheet.coachAsks ? coachName : null}
              onTakePhoto={() => void choosePhoto("camera")}
              onChooseFromGallery={() => void choosePhoto("gallery")}
              onNotNow={() => setPhotoSheet(null)}
            />
          ) : null}
        </View>
      </Screen>
    </GestureDetector>
  );
}

/** "Breakfast · 8:00 am" */
function mealHeading(meal: MealAssignment): string {
  return [cleanFoodLabel(meal.mealName), mealTimeLabel(meal)]
    .filter(Boolean)
    .join(" · ");
}

const useStyles = createThemedStyles((t) => ({
  swipeBody: { flexGrow: 1, gap: t.layout.block },
  stack: { gap: t.layout.block },
  center: { textAlign: "center" },
  strong: { fontWeight: "600" },
  countTag: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tag,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  list: { paddingHorizontal: t.layout.tileInset },
  rule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    minHeight: 66,
    paddingVertical: 12,
  },
  rowMain: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 44,
    minWidth: 0,
  },
  rowText: { flex: 1, gap: 3, minWidth: 0 },
  pressed: { opacity: 0.6 },
  turned: { transform: [{ rotate: "180deg" }] },
  hint: { marginTop: 10 },
  detailsLink: { alignSelf: "center", marginBottom: 12, minHeight: 32 },
  actions: { gap: 8, paddingBottom: 14 },
  photoArea: { gap: 8, paddingBottom: 14 },
  photoStatus: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: 14,
    flexDirection: "row",
    gap: 12,
    padding: 10,
  },
  photoThumb: { borderRadius: 10, height: 52, width: 52 },
  photoStatusText: { flex: 1, minWidth: 0 },
  photoButtons: { flexDirection: "row", gap: 8 },
  flexBtn: { flex: 1 },
  stateCard: { alignItems: "center", gap: 10, paddingVertical: 32 },
  stateBtn: { alignSelf: "stretch", marginTop: 8 },
  stateLink: { marginTop: 4, minHeight: 44 },
  srOnly: { height: 1, overflow: "hidden", position: "absolute", width: 1 },
  bone: { backgroundColor: t.colors.skel1, borderRadius: 6 },
  boneSegment: { borderRadius: t.radii.segment, height: 44 },
  boneChip: { borderRadius: t.radii.tag, height: 24, width: 58 },
  boneLines: { flex: 1, gap: 12 },
  boneTitle: { height: 14, width: 130 },
  boneLine: { height: 11, width: "72%" },
}));
