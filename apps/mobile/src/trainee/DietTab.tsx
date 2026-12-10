import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mealTimeLabel } from "./today/mealTime";
import { ActivityIndicator, Image, Platform, Pressable, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle } from "react-native-svg";
import {
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Cookie,
  Coffee,
  Clock,
  Ellipsis,
  Lock,
  MessageCircle,
  Pencil,
  Pizza,
  RefreshCw,
  Soup,
  Sunrise,
  Utensils,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import { Text } from "../components/Text";
import { isNetworkFailure, userFacingMessage } from "@fitbud/api-client";
import type { CoachingRelationship, MealAssignment } from "@fitbud/contracts";
import { formatCivilDate, formatNumber } from "@fitbud/core";
import { ErrorBanner } from "../components/ErrorBanner";
import { BellButton } from "../components/BellButton";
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

/** Meal-type glyph by the meal's name (TR-07a): the plan carries no meal type. */
function mealGlyph(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (/early|morning|wake|pre.?workout/.test(n)) return Sunrise;
  if (/breakfast/.test(n)) return Coffee;
  if (/lunch/.test(n)) return Soup;
  if (/snack|tea|evening/.test(n)) return Cookie;
  if (/dinner|supper/.test(n)) return Pizza;
  return Utensils;
}

type MacroRowProps = {
  label: string;
  logged: number;
  assigned: number;
  color: string;
};

/**
 * One macro: label, then "104 / 102 g" on one line, then a bar (TR-07a).
 * Over the goal the logged number turns critical and the bar stays full;
 * the figure is never the only signal, the "/ goal" reads next to it.
 */
function MacroRow({ label, logged, assigned, color }: MacroRowProps) {
  const styles = useStyles();
  const over = assigned > 0 && logged > assigned;
  const pct = assigned > 0 ? Math.min(100, (logged / assigned) * 100) : 0;
  return (
    <View style={styles.macroRow} testID={`macro-${label.toLowerCase()}`}>
      <View style={styles.macroHead}>
        <Text variant="body">{label}</Text>
        <Text
          variant="body"
          style={styles.macroNums}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={1.2}
        >
          <Text variant="bodyStrong" tone={over ? "crit" : "ink"}>
            {formatNumber(logged)}
          </Text>
          <Text variant="body" tone="ink3">
            {` / ${formatNumber(assigned)} g`}
          </Text>
        </Text>
      </View>
      <View style={styles.macroTrack}>
        <View
          style={[
            styles.macroFill,
            { width: `${pct}%`, backgroundColor: color },
          ]}
        />
      </View>
    </View>
  );
}

/**
 * How the ring number is fitted: one line, shrinking to the ring's inner slot,
 * and never scaled past 1.2 by the system font size. Native only; Expo web
 * ignores `adjustsFontSizeToFit`, so a test reads these props from here.
 */
export const RING_NUMBER_FIT = {
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
  minimumFontScale: 0.5,
  maxFontSizeMultiplier: 1.2,
} as const;

/**
 * The kcal ring (TR-07a, TR-07e). The number sits in a fixed-width slot and
 * shrinks to fit on one line, so 12,345 and large system fonts never spill
 * across the ring (`maxFontSizeMultiplier` 1.2). Over the goal the ring stays
 * full and the overshoot shows as a critical arc.
 */
export function KcalRing({
  logged,
  assigned,
}: {
  logged: number;
  assigned: number;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const size = 120;
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = assigned > 0 ? Math.min(logged / assigned, 1) : 0;
  const overshoot =
    assigned > 0 && logged > assigned
      ? Math.min((logged - assigned) / assigned, 1)
      : 0;
  const mid = size / 2;
  const slot = size - stroke * 2 - 6;
  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityLabel={`${formatNumber(logged)} kcal eaten${
        assigned > 0 ? ` of ${formatNumber(assigned)}` : ""
      }`}
      testID="kcal-ring"
    >
      <Svg width={size} height={size}>
        <Circle
          cx={mid}
          cy={mid}
          r={radius}
          stroke={theme.colors.fill}
          strokeWidth={stroke}
          fill="none"
        />
        {progress > 0 ? (
          <Circle
            cx={mid}
            cy={mid}
            r={radius}
            stroke={theme.colors.brand}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${circumference * progress} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${mid} ${mid})`}
          />
        ) : null}
        {overshoot > 0 ? (
          <Circle
            cx={mid}
            cy={mid}
            r={radius}
            stroke={theme.colors.crit}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${circumference * overshoot} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${mid} ${mid})`}
          />
        ) : null}
      </Svg>
      <View style={styles.ringCenter} pointerEvents="none">
        <View style={{ width: slot, alignItems: "center" }}>
          <Text
            variant="numberXl"
            style={styles.ringNumber}
            {...RING_NUMBER_FIT}
            testID="kcal-ring-number"
          >
            {formatNumber(logged)}
          </Text>
        </View>
        <Text variant="subhead" maxFontSizeMultiplier={1.2}>
          kcal eaten
        </Text>
      </View>
    </View>
  );
}

/** The ring card: ring, "left" or "over", the goal, and the three macros (TR-07a/e). */
function DaySummaryCard({
  logged,
  planned,
  protein,
  carbs,
  fat,
}: {
  logged: number;
  planned: number;
  protein: { logged: number; assigned: number };
  carbs: { logged: number; assigned: number };
  fat: { logged: number; assigned: number };
}) {
  const styles = useStyles();
  const theme = useTheme();
  const over = planned > 0 && logged > planned;
  const diff = Math.abs(planned - logged);
  return (
    <View style={styles.summary} testID="diet-summary">
      <KcalRing logged={logged} assigned={planned} />
      <View style={styles.summaryBody}>
        {planned > 0 ? (
          <View style={styles.leftRow}>
            <View style={styles.leftNums}>
              <Text
                variant="numberLg"
                tone={over ? "crit" : "ink"}
                maxFontSizeMultiplier={1.2}
              >
                {formatNumber(diff)}
              </Text>
              <Text
                variant="subhead"
                tone={over ? "crit" : "ink"}
                maxFontSizeMultiplier={1.2}
              >
                {over ? "kcal over" : "kcal left"}
              </Text>
            </View>
            <Text variant="caption" maxFontSizeMultiplier={1.2}>
              Goal {formatNumber(planned)}
            </Text>
          </View>
        ) : null}
        <View style={styles.macros}>
          <MacroRow label="Protein" {...protein} color={theme.colors.protein} />
          <MacroRow label="Carbs" {...carbs} color={theme.colors.carbs} />
          <MacroRow label="Fat" {...fat} color={theme.colors.fat} />
        </View>
      </View>
    </View>
  );
}

/** A centred card state: icon tile, title, body and buttons (TR-07c, TR-07i). */
function StateCard({
  icon: Icon,
  title,
  body,
  primary,
  secondary,
  testID,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  primary?: { label: string; icon?: LucideIcon; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  testID: string;
}) {
  const styles = useStyles();
  const theme = useTheme();
  const PrimaryIcon = primary?.icon;
  return (
    <View style={styles.stateCard} testID={testID}>
      <View style={styles.stateTile}>
        <Icon size={30} strokeWidth={2} color={theme.colors.ink} />
      </View>
      <Text
        variant="title"
        style={styles.stateTitle}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {body ? (
        <Text variant="body" tone="ink2" style={styles.stateBody}>
          {body}
        </Text>
      ) : null}
      {primary ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={primary.label}
          onPress={primary.onPress}
          style={styles.stateBtn}
        >
          {PrimaryIcon ? (
            <PrimaryIcon size={20} strokeWidth={2.2} color={theme.colors.ink} />
          ) : null}
          <Text variant="bodyStrong">{primary.label}</Text>
        </Pressable>
      ) : null}
      {secondary ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={secondary.label}
          onPress={secondary.onPress}
          style={styles.stateLink}
        >
          <Text variant="bodyStrong">{secondary.label}</Text>
        </Pressable>
      ) : null}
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
  const isFuture = dayState.isFuture;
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
  const ringOf = (key: "protein" | "carbs" | "fat") => {
    const ring = nutritionRings.find((r) => r.key === key);
    return { logged: ring?.logged ?? 0, assigned: ring?.assigned ?? 0 };
  };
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
  function renderPlannedRow(meal: MealAssignment) {
    const planKcal = nutrientsFromMealPrescription(meal).kcal;
    const timeLabel = mealTimeLabel(meal);
    const name = cleanFoodLabel(meal.mealName);
    const Glyph = mealGlyph(name);
    return (
      <Pressable
        key={meal.id}
        accessibilityRole="button"
        accessibilityLabel={`${name}, planned`}
        accessibilityHint="Shows the planned meal"
        onPress={() => setPlannedMeal(meal)}
        style={styles.row}
      >
        <View style={[styles.tile, styles.tileNeutral]}>
          <Glyph size={22} strokeWidth={1.9} color={theme.colors.ink2} />
        </View>
        <View style={styles.rowText}>
          <Text variant="headline" numberOfLines={1}>
            {name}
            {timeLabel ? <Text variant="caption"> {timeLabel}</Text> : null}
          </Text>
          <Text variant="subhead" numberOfLines={1}>
            {plannedSummaryLine(meal)}
          </Text>
        </View>
        {planKcal > 0 ? (
          <View style={styles.kcalCol}>
            <Text variant="numberMd">{formatNumber(planKcal)}</Text>
            <Text variant="caption">planned</Text>
          </View>
        ) : null}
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
              <Text
                variant="subhead"
                tone={failed ? "crit" : "ink2"}
              >
                {text}
              </Text>
            </View>
            {!failed && !queued ? (
              <ActivityIndicator color={theme.colors.brand} />
            ) : null}
          </View>
          {failed ? (
            <View style={styles.photoButtons}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try again"
                onPress={() => photoRunner?.retry(meal.id)}
                style={styles.photoBtn}
                testID="meal-photo-retry"
              >
                <RefreshCw size={18} strokeWidth={2} color={theme.colors.ink} />
                <Text variant="bodyStrong">Try again</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
                onPress={() => void photoRunner?.remove(meal.id)}
                style={styles.photoBtn}
                testID="meal-photo-remove"
              >
                <Text variant="bodyStrong">Remove photo</Text>
              </Pressable>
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
              <Check size={20} strokeWidth={2.4} color={theme.colors.done} />
            )}
            <View style={styles.photoStatusText}>
              <Text variant="subhead">Photo added for {coachName}</Text>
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
        <View style={styles.editHint}>
          <Lock size={16} strokeWidth={1.9} color={theme.colors.ink3} />
          <Text variant="subhead">Logged entries can be changed for 24 hours.</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ask ${coachFirst} to fix it`}
          onPress={() => askCoachAbout(meal)}
          style={styles.photoBtn}
          testID="meal-ask-coach"
        >
          <MessageCircle size={18} strokeWidth={2} color={theme.colors.ink} />
          <Text variant="bodyStrong">Ask {coachFirst} to fix it</Text>
        </Pressable>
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add photo"
              onPress={() => setPhotoSheet({ id: meal.id, coachAsks: false })}
              style={styles.photoBtn}
              testID="meal-add-photo"
            >
              <Camera size={18} strokeWidth={2} color={theme.colors.ink} />
              <Text variant="bodyStrong">Add photo</Text>
            </Pressable>
          )}
          {photoBusy ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit"
              onPress={() => setEditMealId(meal.id)}
              style={styles.photoBtn}
              testID="meal-edit"
            >
              <Pencil size={18} strokeWidth={2} color={theme.colors.ink} />
              <Text variant="bodyStrong">Edit</Text>
            </Pressable>
          )}
        </View>
        <View style={styles.editHint}>
          <Clock size={16} strokeWidth={2} color={theme.colors.ink3} />
          <Text variant="subhead">
            Editable until {mealEditUntilLabel(state.until, timeZone, now)}
          </Text>
        </View>
      </View>
    );
  }

  function renderRow(meal: MealAssignment) {
    if (isFuture) return renderPlannedRow(meal);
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
    const timeLabel = mealTimeLabel(meal);
    const Glyph = mealGlyph(name);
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

    const tileStyle = waiting
      ? styles.tileWarn
      : isLogged
        ? styles.tileDone
        : isLocked
          ? styles.tileNeutral
          : missed
            ? styles.tileCrit
            : styles.tileNeutral;
    const iconColor = waiting
      ? theme.colors.warn
      : isLogged
        ? theme.colors.done
        : isLocked
          ? theme.colors.ink3
          : missed
            ? theme.colors.crit
            : theme.colors.ink2;

    // An unlogged, unlocked row opens its planned meal (TR-07j).
    const opensDetail = !isLogged && !isLocked;
    return (
      <View key={meal.id} style={styles.rowCard}>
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
            <View style={[styles.tile, tileStyle]}>
              <Glyph size={22} strokeWidth={1.9} color={iconColor} />
            </View>
            <View style={styles.rowText}>
              <Text
                variant="headline"
                numberOfLines={1}
                style={isLocked ? styles.muted : null}
              >
                {name}
                {timeLabel ? <Text variant="caption"> {timeLabel}</Text> : null}
              </Text>
              {isLocked ? (
                <Text variant="subhead" numberOfLines={1}>
                  {lockCopy}
                </Text>
              ) : waiting ? (
                <Text variant="subhead" numberOfLines={1}>
                  {meal.status === "modified"
                    ? `${deviationLabel(meal.compliance?.deviationKind)} · not sent yet`
                    : "Eaten as planned · not sent yet"}
                </Text>
              ) : isSkipped ? (
                <Text variant="subhead" numberOfLines={1}>
                  Skipped
                </Text>
              ) : (
                <Text variant="subhead" numberOfLines={1}>
                  {meal.status === "modified" ? (
                    <Text variant="subhead" tone="warn" style={styles.strong}>
                      {deviationLabel(meal.compliance?.deviationKind)}
                    </Text>
                  ) : missed ? (
                    <Text variant="subhead" tone="crit" style={styles.strong}>
                      Not logged yet
                    </Text>
                  ) : null}
                  {meal.status === "modified" || missed ? " · " : ""}
                  {(meal.status === "modified" ? changedMealSummary(meal) : null) ??
                    summary}
                </Text>
              )}
              {isLogged && !isSkipped && meal.compliance?.lastEditedByRole === "trainee" ? (
                <View style={styles.editedTag} testID="meal-edited-tag">
                  <Text variant="caption" tone="ink2" style={styles.strong}>
                    Edited
                  </Text>
                </View>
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
            {shownKcal != null && !isSkipped ? (
              <View style={styles.kcalCol}>
                <Text variant="numberMd">{formatNumber(shownKcal)}</Text>
                <Text variant="caption">{isLogged ? "kcal" : "planned"}</Text>
              </View>
            ) : null}
            {opensLogged ? (
              cardOpen ? (
                <ChevronUp size={20} strokeWidth={2} color={theme.colors.ink3} />
              ) : (
                <ChevronDown size={20} strokeWidth={2} color={theme.colors.ink3} />
              )
            ) : null}
          </Pressable>
          {waiting ? (
            <View
              style={[styles.badge, styles.tileWarn]}
              accessibilityLabel="Not sent yet"
            >
              <CloudOff size={18} strokeWidth={2} color={theme.colors.warn} />
            </View>
          ) : isLogged && !isSkipped ? (
            <View
              style={[styles.badge, styles.badgeDone]}
              accessibilityLabel="Logged"
            >
              <Check size={18} strokeWidth={2.6} color={theme.colors.onBrand} />
            </View>
          ) : isLocked ? (
            <View style={styles.badge} accessibilityLabel="Closed">
              <Lock size={20} strokeWidth={1.9} color={theme.colors.ink3} />
            </View>
          ) : missed && canLogNow ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Log ${name}`}
              onPress={() => openSomethingDifferent(meal)}
              style={[styles.badge, styles.badgeTap]}
            >
              <Ellipsis size={22} color={theme.colors.ink2} />
            </Pressable>
          ) : null}
        </View>
        {renderPhotoArea(meal, {
          isLogged,
          isSkipped,
          isLocked,
          waiting,
          name,
        })}
        {cardOpen && !waiting && editState.ready
          ? editState.canEdit
            ? renderEditActions(meal, editState)
            : renderLockActions(meal)
          : null}
        {cardOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`See what you logged for ${name}`}
            onPress={() => setViewMealId(meal.id)}
            style={styles.detailsLink}
            testID="meal-details"
          >
            <Text variant="bodyStrong" tone="ink2">
              See what you logged
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  function renderFocusMeal(meal: MealAssignment) {
    const canLog = canShowMealLogActions({
      lockStateKnown,
      selectedDate,
      today,
      meal,
      unresolvedExceptionCount: unresolvedExceptions,
    });
    const kcal = kcalRowById.get(meal.id)?.kcal ?? null;
    const dueNow = canLog;
    const name = cleanFoodLabel(meal.mealName);
    const Glyph = mealGlyph(name);
    const due = mealDueStatusLabel(meal, timeZone, now);
    const overdue = due === "Overdue";
    const cardOpen = isOpenCard(meal.id, true);

    return (
      <View
        key={meal.id}
        style={[styles.rowCard, dueNow && styles.focusCard]}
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
          <View
            style={[
              styles.tile,
              styles.tileBrand,
            ]}
          >
            <Glyph size={22} strokeWidth={1.9} color={theme.colors.brandInk} />
          </View>
          <View style={styles.rowText}>
            <Text variant="headline" numberOfLines={1}>
              {name}
              <Text variant="caption">
                {mealTimeLabel(meal) ? ` ${mealTimeLabel(meal)}` : ""}
              </Text>
              <Text
                variant="caption"
                tone={overdue ? "crit" : "coralInk"}
                style={styles.strong}
              >
                {"  "}
                {overdue ? "Overdue" : due === "due now" ? "Due now" : due}
              </Text>
            </Text>
            <Text variant="subhead" numberOfLines={1}>
              {plannedSummaryLine(meal)}
            </Text>
          </View>
          {kcal != null ? (
            <View style={styles.kcalCol}>
              <Text variant="numberMd">{formatNumber(kcal)}</Text>
              <Text variant="caption">kcal</Text>
            </View>
          ) : null}
          {cardOpen ? (
            <ChevronUp size={20} strokeWidth={2} color={theme.colors.ink3} />
          ) : (
            <ChevronDown size={20} strokeWidth={2} color={theme.colors.ink3} />
          )}
        </Pressable>
        {cardOpen && canLog ? (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Eaten as planned"
              disabled={actingId === meal.id}
              onPress={() => void confirmMeal(meal)}
              style={[
                styles.primaryBtn,
                actingId === meal.id && styles.btnDisabled,
              ]}
            >
              {actingId === meal.id ? (
                <ActivityIndicator color={theme.colors.onBrand} />
              ) : (
                <>
                  <Check
                    size={18}
                    color={theme.colors.onBrand}
                    strokeWidth={2.2}
                  />
                  <Text variant="bodyStrong" tone="onBrand" style={styles.btnLabel}>
                    Eaten as planned
                  </Text>
                </>
              )}
            </Pressable>
            <Pressable
              testID="diet-something-different"
              accessibilityRole="button"
              accessibilityLabel="Something different"
              onPress={() => openSomethingDifferent(meal)}
              style={styles.secondaryBtn}
            >
              <Text variant="bodyStrong" style={styles.btnLabel}>
                Something different
              </Text>
            </Pressable>
          </View>
        ) : null}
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
        showHeader={false}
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
          <View style={styles.ttlrow}>
            <View style={styles.titles}>
              <Text variant="subhead" testID="day-eyebrow">
                {dayEyebrow(selectedDate, dayState.kind, `${coachName}’s plan`)}
              </Text>
              <Text variant="largeTitle" accessibilityRole="header">
                Diet
              </Text>
            </View>
            <View style={styles.headerActions}>
              {!showOffline && sentCount > 0 ? (
                <View
                  style={styles.chip}
                  accessibilityLabel={`Waiting to send ${sentCount}`}
                >
                  <CloudOff
                    size={16}
                    strokeWidth={2}
                    color={theme.colors.warn}
                  />
                  <Text variant="bodyStrong" tone="ink2">
                    Waiting to send {sentCount}
                  </Text>
                </View>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Meal plan"
                onPress={() => onOpenOverlay({ screen: "meal_plan" })}
                style={styles.iconBtn}
              >
                <BookOpen
                  size={22}
                  color={theme.colors.ink2}
                  strokeWidth={1.9}
                />
              </Pressable>
              <BellButton
                unread={unreadNotifications}
                onPress={() => onOpenOverlay({ screen: "notifications" })}
                testID="diet-bell"
              />
            </View>
          </View>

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
            <View style={styles.gap}>
              <FutureDayBanner
                kind="neutral"
                text={dietFutureBannerText(coachName, selectedDate)}
              />
            </View>
          ) : null}
          {/* TR-07d: offline is neutral, never an alert (D-W14-9). */}
          {showOffline && !showLoadError ? (
            <OfflineBanner message={offlineNote} testID="diet-offline-banner" />
          ) : null}

          {showLoadError ? (
            <StateCard
              testID="diet-load-error"
              icon={CloudOff}
              title="Couldn’t load your meals"
              body={loadErrorBody}
              primary={{
                label: "Try again",
                icon: RefreshCw,
                onPress: () => void onRefresh(),
              }}
            />
          ) : loading ? (
            <Text variant="subhead" style={styles.loadingText}>
              Loading meals…
            </Text>
          ) : assignments.length === 0 ? (
            isFuture ? (
              <StateCard
                testID="diet-no-meals"
                icon={Utensils}
                title="No meals planned"
              />
            ) : (
              <StateCard
                testID="diet-no-meals"
                icon={UtensilsCrossed}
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
            <>
              <DaySummaryCard
                logged={kcalSummary.loggedTotal}
                planned={kcalSummary.plannedTotal}
                protein={ringOf("protein")}
                carbs={ringOf("carbs")}
                fat={ringOf("fat")}
              />
              <View style={styles.sectionHead}>
                <Text variant="title" accessibilityRole="header">
                  Meals
                </Text>
                {isFuture ? null : (
                  <Text variant="subhead" testID="meals-logged">
                    {loggedCount} of {assignments.length} logged
                  </Text>
                )}
              </View>
              <View style={styles.list}>
                {assignments.map((meal) =>
                  meal.id === focusMealId
                    ? renderFocusMeal(meal)
                    : renderRow(meal),
                )}
              </View>
            </>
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

const useStyles = createThemedStyles((t) => ({
  swipeBody: { flexGrow: 1 },
  ttlrow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  titles: { flex: 1 },
  headerActions: { alignItems: "center", flexDirection: "row", gap: 4 },
  iconBtn: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    position: "relative",
    width: 44,
  },
  chip: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
  },
  gap: { marginBottom: 12 },
  loadingText: { paddingVertical: 24, textAlign: "center" },
  summary: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line,
    borderRadius: t.radii.card + 4,
    borderWidth: 1,
    flexDirection: "row",
    gap: 14,
    marginTop: 4,
    padding: 14,
  },
  summaryBody: { flex: 1, minWidth: 0 },
  leftRow: {
    alignItems: "baseline",
    borderBottomColor: t.colors.line,
    borderBottomWidth: 1,
    columnGap: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    paddingBottom: 8,
  },
  leftNums: {
    alignItems: "baseline",
    columnGap: 4,
    flexDirection: "row",
    flexShrink: 0,
  },
  macros: { gap: 8, paddingTop: 8 },
  macroRow: { gap: 4 },
  macroHead: {
    alignItems: "baseline",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  macroNums: { flexShrink: 1, textAlign: "right" },
  macroTrack: {
    backgroundColor: t.colors.fill,
    borderRadius: 4,
    height: 8,
    overflow: "hidden",
  },
  macroFill: { borderRadius: 4, height: 8 },
  ringCenter: {
    alignItems: "center",
    bottom: 0,
    justifyContent: "center",
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  ringNumber: { fontSize: 28, lineHeight: 32, textAlign: "center" },
  sectionHead: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
    marginTop: 22,
    paddingHorizontal: 4,
  },
  list: { gap: 10 },
  rowCard: {
    backgroundColor: t.colors.card,
    borderColor: t.colors.line,
    borderRadius: t.radii.meal,
    borderWidth: 1,
    overflow: "hidden",
  },
  focusCard: { borderColor: t.colors.coral, borderWidth: 2 },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 72,
    padding: 12,
  },
  rowMain: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 12,
    minWidth: 0,
  },
  rowText: { flex: 1, gap: 2, minWidth: 0 },
  muted: { color: t.colors.ink3 },
  strong: { fontWeight: "700" },
  tile: {
    alignItems: "center",
    borderRadius: 14,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  tileNeutral: { backgroundColor: t.colors.fill },
  tileBrand: { backgroundColor: t.colors.brandTint },
  tileDone: { backgroundColor: t.colors.doneTint },
  tileWarn: { backgroundColor: t.colors.warnTint },
  tileCrit: { backgroundColor: t.colors.critTint },
  kcalCol: { alignItems: "flex-end", minWidth: 44 },
  badge: {
    alignItems: "center",
    borderRadius: 18,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  /** 44 pt touch target for the "Log {meal}" ellipsis (AGENTS.md). */
  badgeTap: { borderRadius: 22, height: 44, width: 44 },
  badgeDone: { backgroundColor: t.colors.done },
  detailsLink: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingBottom: 4,
  },
  editHint: { alignItems: "center", flexDirection: "row", gap: 8, paddingHorizontal: 4 },
  editedTag: {
    alignSelf: "flex-start",
    backgroundColor: t.colors.fill,
    borderRadius: 8,
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  actions: {
    flexDirection: "column",
    gap: 8,
    paddingBottom: 12,
    paddingHorizontal: 12,
  },
  btnLabel: { flexShrink: 1, textAlign: "center" },
  primaryBtn: {
    alignItems: "center",
    backgroundColor: t.colors.brand,
    borderRadius: t.radii.button,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  secondaryBtn: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line2,
    borderRadius: t.radii.button,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  photoArea: { gap: 8, paddingBottom: 12, paddingHorizontal: 12 },
  photoStatus: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: t.radii.card,
    flexDirection: "row",
    gap: 12,
    padding: 10,
  },
  photoThumb: { borderRadius: 10, height: 52, width: 52 },
  photoStatusText: { flex: 1, minWidth: 0 },
  photoButtons: { flexDirection: "row", gap: 8 },
  photoBtn: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: t.radii.button,
    flex: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 12,
  },
  btnDisabled: { opacity: 0.6 },
  stateCard: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.line,
    borderRadius: t.radii.card + 4,
    borderWidth: 1,
    marginTop: 4,
    paddingBottom: 24,
    paddingHorizontal: 24,
    paddingTop: 28,
  },
  stateTile: {
    alignItems: "center",
    backgroundColor: t.colors.brandTint,
    borderRadius: 24,
    height: 80,
    justifyContent: "center",
    width: 80,
  },
  stateTitle: { marginTop: 16, textAlign: "center" },
  stateBody: { marginTop: 8, textAlign: "center" },
  stateBtn: {
    alignItems: "center",
    alignSelf: "stretch",
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.button,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 20,
    minHeight: 52,
  },
  stateLink: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    minHeight: 48,
  },
}));
