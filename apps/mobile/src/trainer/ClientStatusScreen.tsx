import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  ClientWorkspace,
  MealAssignment,
  ResponsivenessResponse,
  TrainerNote,
  WeekReadModel,
  WorkoutAssignment,
  WorkspaceActivityItem,
} from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatPersonName,
  labelFor,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { BottomSheet } from "../components/BottomSheet";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ErrorBanner } from "../components/ErrorBanner";
import { FactList } from "../components/FactList";
import { Glyph } from "../components/Glyph";
import { HeroButton } from "../components/HeroCard";
import { ListRow } from "../components/ListRow";
import { SectionTitle } from "../components/Mast";
import {
  formatKg,
  latestOfType,
  weightSeriesLast12Weeks,
} from "../components/MeasurementTrend";
import { OfflineNote } from "../components/OfflineNote";
import { StateHero } from "../components/StateHero";
import { Screen } from "../components/Screen";
import { StatusChip } from "../components/StatusChip";
import { Snackbar } from "../components/Snackbar";
import { WhatsAppGlyph } from "../components/m2";
import { createIdempotencyKey } from "../lib/idempotency";
import {
  addDays,
  localDateInTimezone,
  startOfWeekMonday,
  weekDatesFrom,
} from "../lib/dates";
import { isMealLoggedForCount } from "../trainee/nutrition";
import { scheduledAssignments } from "../trainee/scheduledAssignments";
import { reportError } from "../lib/reportError";
import { trainerWebUrl } from "../lib/legalLinks";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  readTrainerCache,
  trainerCacheEpoch,
  writeClientMeta,
  writeTrainerCache,
} from "./cache";
import { UpdatingLine } from "./keptTab";
import { onboardingStatusLabel } from "./clients";
import { ClientLogWorkoutScreen } from "./clientlog/ClientLogWorkoutScreen";
import { ClientLogMealScreen } from "./clientlog/meal/ClientLogMealScreen";
import { ClientLogMeasurementScreen } from "./clientlog/measurement/ClientLogMeasurementScreen";
import { dateStrip } from "./clientlog/model";
import { DietDayReviewScreen } from "./diet/DietDayReviewScreen";
import { formatAttentionAge } from "./attentionCards";
import { clientStatusApi } from "./clientStatus/api";
import { ClientInfoScreen } from "./clientStatus/ClientInfoScreen";
import {
  isOnboardingIncomplete,
  onboardingChipLabel,
  onboardingSteps,
  onboardingWaitingCopy,
} from "./clientStatus/infoModel";
import { weekDayCells } from "./clientStatus/model";
import { CheckinsTab } from "./clientStatus/CheckinsTab";
import { checkinQuote } from "./clientStatus/checkinQuote";
import { ClientHeader, type ClientTab } from "./clientStatus/ClientHeader";
import { GlanceCard, GlanceShape } from "./clientStatus/GlanceCard";
import {
  CoachingCard,
  FoodToday,
  LeadCard,
  RecentCard,
} from "./clientStatus/OverviewTab";
import { PlanTab } from "./clientStatus/PlanTab";
import { IntakeReviewScreen } from "./intake/IntakeReviewScreen";
import { CoachingSetupScreen } from "./setup/CoachingSetupScreen";
import type { PlanEditorTarget } from "./plan/openPlan";
import { ProgressTab } from "./clientStatus/ProgressTab";
import { SectionLoading } from "./clientStatus/SectionState";
import { StepList } from "./StepList";
import { openContextualWhatsApp } from "./whatsapp";
import type { NudgePickItem } from "./sheets/NudgePickSheet";
import { NudgeSheet } from "./sheets/NudgeSheet";
import { exceptionDateLabel } from "./sheets/exceptionSheetContent";
import {
  isNudgeableExceptionType,
  nudgeTargetFromException,
  type NudgeTarget,
} from "./sheets/nudgeContent";
import { createThemedStyles, ThemeScope, useTheme } from "../providers/ThemeProvider";
import { HeaderBack } from "../components/HeaderBack";
import { NutritionShape } from "../components/LoadingShapes";
import { useWaited } from "../motion/Bone";
import { RevealEach } from "../motion/Reveal";
import {
  HIDDEN_FROM_READERS,
  PushedScreen,
  PushedUnder,
  usePushLevels,
} from "../components/PushedScreen";
import { useHardwareBack } from "../lib/useHardwareBack";
import { ActivityFeedScreen } from "./ActivityFeedScreen";
import { NoteSheet, type NoteSaveInput } from "./sheets/NoteSheet";
import { NotesScreen } from "./clientStatus/NotesScreen";
import { noteVisibilityText } from "./clientStatus/NoteRow";
import { limitationBlock } from "./clientStatus/infoModel";
import { layout } from "../components/pagePadding";

type Props = {
  relationshipId: string;
  displayName: string;
  onboardingStatusLabelText?: string;
  /** The section to open on; one this client does not have falls back to Overview. */
  initialTab?: ClientTab;
  /** Short name of the screen below (BK-01), shown beside the iOS back chevron. */
  backLabel?: string;
  /**
   * False while another screen is pushed above this one (an exception or check-in
   * opened from the client page): its hardware-back handlers then stay quiet so
   * back pops the visible screen, not a hidden note form.
   */
  active?: boolean;
  onBack: () => void;
  onOpenException: (exceptionId: string, displayName: string) => void;
  onOpenCheckin: (checkinId: string) => void;
  /** A finished workout in Activity opens its sets; a question opens to answer. */
  onOpenSession?: (executionId: string, displayName: string) => void;
  onOpenAsk?: (askId: string, displayName: string) => void;
  /** Opens the plan editor over this page. */
  onEditPlan?: (target: PlanEditorTarget) => void;
};

/** Overview shows the newest note; the Notes section has the rest. */
const NOTES_ON_OVERVIEW = 1;

const LIVE_TABS: readonly ClientTab[] = [
  "overview",
  "plan",
  "activity",
  "progress",
  "checkins",
  "notes",
];
/** Nothing new is planned or logged once coaching ended. */
const ENDED_TABS: readonly ClientTab[] = ["overview", "progress", "checkins", "notes"];

const NOT_YET = new Set<string>(["assigned", "pending", "scheduled", "due"]);

/** "Missed" or "Skipped": a workout in the list that was not done must say so. */
function recentState(item: WorkspaceActivityItem): string | null {
  if (item.state === "completed" || item.state === "confirmed") return null;
  if (item.type === "workout") return labelFor("workout_assignment_status", item.state);
  if (item.type === "meal") return labelFor("meal_assignment_status", item.state);
  return labelFor("checkin_status", item.state);
}

type Snapshot = {
  workspace: ClientWorkspace;
  workouts: WorkoutAssignment[];
  meals: MealAssignment[];
  notes: TrainerNote[];
  /** Week read model: today's kcal against the plan, same source as web. */
  week?: WeekReadModel | null;
  responsiveness?: ResponsivenessResponse | null;
  responsivenessFailed?: boolean;
  savedAt: string;
};

function coachingWeek(startedAt: string | null | undefined, untilMs = Date.now()): number | null {
  if (!startedAt) return null;
  const elapsed = untilMs - Date.parse(startedAt);
  if (!Number.isFinite(elapsed) || elapsed < 0) return 1;
  return Math.max(1, Math.floor(elapsed / (7 * 24 * 60 * 60 * 1000)) + 1);
}

function isOfflineError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof ApiClientError) return err.status === 0;
  return err instanceof Error && /fetch|network|offline/i.test(err.message);
}

export function ClientStatusScreen({
  relationshipId,
  displayName,
  onboardingStatusLabelText,
  initialTab = "overview",
  backLabel,
  active = true,
  onBack,
  onOpenException,
  onOpenCheckin,
  onOpenSession,
  onOpenAsk,
  onEditPlan,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { api, me } = useAuth();
  const zone = me?.timezone ?? "Asia/Kolkata";
  const today = localDateInTimezone(zone);
  const weekStart = startOfWeekMonday(today);
  const weekEnd = addDays(weekStart, 6);
  // Z14-3: paint the last snapshot of this client at once, refresh underneath.
  const [initialSnapshot] = useState(() =>
    readTrainerCache<Snapshot>(`trainer:client:${relationshipId}`),
  );
  const [data, setData] = useState<Snapshot | null>(initialSnapshot);
  const hasData = useRef(initialSnapshot != null);
  const [updating, setUpdating] = useState(false);
  const [loading, setLoading] = useState(initialSnapshot == null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offlineAt, setOfflineAt] = useState<string | null>(null);
  /** The failed load never reached FitBud, so the connection is what to check. */
  const [unreachable, setUnreachable] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // One sheet for both steps (TM-03j picker, then TM-04b): iOS cannot swap modals.
  const [nudge, setNudge] = useState<
    { target: NudgeTarget | null; items: NudgePickItem[] } | null
  >(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [tab, setTab] = useState<ClientTab>(initialTab);
  // Moves on when the sections' own reads should run again.
  const [refreshKey, setRefreshKey] = useState(0);
  // The kept header fields of this client (from the clients list or an earlier
  // visit): the header and action row paint from them before the first answer.
  const [kept] = useState(() => readClientMeta(relationshipId));
  const [limitation, setLimitation] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [logging, setLogging] = useState<{ date?: string; assignmentId?: string } | null>(null);
  const [loggingOther, setLoggingOther] = useState<"meal" | "measurement" | null>(null);
  const [dietDayOpen, setDietDayOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // Each of these opens over the one before it: info, intake, coaching setup.
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const setupBack = useRef<(() => void) | null>(null);
  // One sheet for the menu and what it leads to: iOS cannot swap two modals.
  /** "Build a plan" on Overview: Plan opens with its picker up. */
  const [startPlan, setStartPlan] = useState(false);
  const [menu, setMenu] = useState<"menu" | "log" | "end" | null>(null);
  const [endError, setEndError] = useState<string | null>(null);
  const [reactivateError, setReactivateError] = useState<string | null>(null);
  const [reactivateOpen, setReactivateOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    // Captured before the fetch: if the trainer changes while it is in
    // flight, the late write is dropped (Z12-33).
    const cacheEpoch = trainerCacheEpoch();
    if (hasData.current) setUpdating(true);
    try {
      // One parallel round. The week and responsiveness reads are live-only,
      // so they run beside the workspace when the client is already known to
      // be coaching (header cache, last snapshot or the row that opened this
      // page), and skip when known ended. Only a client never seen before
      // waits for the workspace to say which.
      const hintStatus =
        readClientMeta(relationshipId)?.status ??
        initialSnapshot?.workspace.header.onboardingStatus ??
        null;
      const knownState: "ended" | "live" | "unknown" =
        hintStatus != null
          ? hintStatus === "ended"
            ? "ended"
            : "live"
          : onboardingStatusLabelText === onboardingStatusLabel("ended")
            ? "ended"
            : onboardingStatusLabelText && onboardingStatusLabelText !== "Unknown"
              ? "live"
              : "unknown";
      let responsivenessFailed = false;
      const readLive = () =>
        Promise.all([
          clientStatusApi(api)
            .getWorkspaceWeek(relationshipId, weekStart)
            .catch((err: unknown) => {
              reportError("client-status.week", err);
              return null;
            }),
          clientStatusApi(api)
            .getResponsiveness(relationshipId)
            .catch((err: unknown) => {
              reportError("client-status.responsiveness", err);
              responsivenessFailed = true;
              return null;
            }),
        ]);
      const [workspace, workoutPage, mealPage, notePage, liveRead] =
        await Promise.all([
          api.getClientWorkspace(relationshipId),
          api.listWorkoutAssignments(relationshipId, {
            fromDate: weekStart,
            toDate: weekEnd,
          }),
          api.listMealAssignments(relationshipId, {
            fromDate: weekStart,
            toDate: weekEnd,
          }),
          api.listTrainerNotes(relationshipId, { limit: NOTES_ON_OVERVIEW }),
          knownState === "live"
            ? readLive()
            : Promise.resolve([null, null] as [WeekReadModel | null, ResponsivenessResponse | null]),
        ]);
      writeClientMeta(
        relationshipId,
        clientMetaFromWorkspaceHeader(workspace.header),
        cacheEpoch,
      );
      const isEnded =
        workspace.header.onboardingStatus === "ended" || Boolean(workspace.header.endedAt);
      let [week, responsiveness] = liveRead;
      if (isEnded) {
        week = null;
        responsiveness = null;
        responsivenessFailed = false;
      } else if (knownState === "unknown") {
        [week, responsiveness] = await readLive();
      }
      hasData.current = true;
      const snapshot: Snapshot = {
        workspace,
        workouts: workoutPage.items,
        meals: mealPage.items,
        notes: notePage.items,
        week,
        responsiveness,
        responsivenessFailed,
        savedAt: new Date().toISOString(),
      };
      setData(snapshot);
      writeTrainerCache(`trainer:client:${relationshipId}`, snapshot, cacheEpoch);
      setOfflineAt(null);
    } catch (err) {
      const cached = readTrainerCache<Snapshot>(`trainer:client:${relationshipId}`);
      if (isOfflineError(err) && cached) {
        setData(cached);
        setOfflineAt(cached.savedAt);
        setError(null);
      } else {
        // A snapshot already on screen stays; the banner says the refresh failed.
        if (!hasData.current) setData(null);
        setUnreachable(isOfflineError(err));
        setError("Couldn't load. Pull to try again.");
      }
    } finally {
      setLoading(false);
      setUpdating(false);
    }
  }, [api, relationshipId, weekStart, weekEnd]);

  useEffect(() => {
    void load();
  }, [load]);

  /** After a pull, or after something was saved: the page and its open section. */
  function reload(): Promise<void> {
    setRefreshKey((n) => n + 1);
    return load();
  }

  const pickTab = (next: ClientTab) => {
    setStartPlan(false);
    setTab(next);
  };

  // Back from a screen opened above this one (the plan editor, a review): it may
  // have changed what is shown here.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) void reload();
    wasActive.current = active;
  }, [active]);

  // TM-03j: the nudge is about one open item. One item goes straight to the
  // sheet; several ask first; none says so.
  async function loadNudgeItems(): Promise<NudgePickItem[]> {
    const page = await api.listExceptions(relationshipId);
    return (
      page.items
        // Only unlogged items can be nudged; logged or skipped ones are settled (ACTIVITY_RESOLVED).
        .filter(
          (item) => item.status !== "resolved" && isNudgeableExceptionType(item.type),
        )
        .sort(
          (a, b) =>
            Number(b.severity === "critical") - Number(a.severity === "critical") ||
            b.detectedAt.localeCompare(a.detectedAt),
        )
        .map((item) => ({
          id: item.id,
          title: item.summary,
          detail:
            [exceptionDateLabel(item), item.severity === "critical" ? "critical" : null]
              .filter(Boolean)
              .join(" · ") || "Open",
          target: nudgeTargetFromException(item),
        }))
    );
  }

  async function startNudge() {
    try {
      const items = await loadNudgeItems();
      if (items.length === 0) {
        setToast("Nothing open to remind about");
      } else if (items.length === 1) {
        setNudge({ target: items[0]!.target, items });
      } else {
        setNudge({ target: null, items });
      }
    } catch (err) {
      reportError("client-status.nudge.items", err);
      setToast("Could not load open items. Try again.");
    }
  }

  // D-DPF-4: the server no longer has the item the sheet offered (the list was
  // stale). Refetch the list that built it: replace it and select the first
  // item, or close the sheet when nothing is open.
  async function refreshNudgeItems() {
    const items = await loadNudgeItems();
    if (items.length === 0) {
      setNudge(null);
      setToast("Nothing open to remind about");
    } else {
      setNudge({ target: items[0]!.target, items });
    }
  }

  const header = data?.workspace.header;
  const name = formatPersonName(header?.traineeDisplayName || displayName);
  const first = name.split(" ")[0] || "there";
  // Until the first answer, what the row or the kept header already says.
  const pending = data == null;
  const waited = useWaited(pending);
  const ended = header
    ? header.onboardingStatus === "ended" || Boolean(header.endedAt)
    : kept?.status === "ended" ||
      Boolean(kept?.endedAt) ||
      onboardingStatusLabelText === onboardingStatusLabel("ended");
  const whatsappE164 = header ? header.clientWhatsappE164 : (kept?.whatsappE164 ?? null);
  const clientTimeZone = header?.traineeTimezone ?? kept?.timeZone ?? null;
  const onboardingIncomplete = isOnboardingIncomplete(header?.onboardingStatus);
  const offline = offlineAt != null;
  const open = data?.workspace.overview.openException ?? null;
  const weekNumber = coachingWeek(header?.startedAt ?? kept?.startedAt);
  const startedAt = header?.startedAt ?? null;
  const endedAt = header?.endedAt ?? null;
  // Ended-path dates are the client's own calendar (web's ended overview does the same).
  const clientZone = header?.traineeTimezone ?? zone;
  const endDate = endedAt ? localDateInTimezone(clientZone, new Date(endedAt)) : null;
  const weeksCoached =
    startedAt && endedAt
      ? coachingWeek(startedAt, Date.parse(endedAt))
      : null;
  const pendingReactivation = header?.pendingReactivation ?? null;
  // TM-03a: "Fat loss · week 6 of 12". Total weeks are not on the workspace yet.
  const weekLabel =
    weekNumber != null
      ? `week ${weekNumber}`
      : null;
  const joinedLabel = startedAt
    ? `Joined ${formatCivilDate(startedAt.slice(0, 10))}`
    : null;
  const metaText = ended
    ? [header?.goalShort, endDate ? `ended ${formatCivilDate(endDate)}` : null]
        .filter(Boolean)
        .join(" · ")
    : onboardingIncomplete
      ? [joinedLabel, "no plan yet"].filter(Boolean).join(" · ")
      : [header ? header.goalShort : kept?.goalShort, weekLabel]
          .filter(Boolean)
          .join(" · ") || (pending ? "" : "No plan assigned yet");
  const metaLine = metaText.charAt(0).toUpperCase() + metaText.slice(1);
  const waiting = onboardingIncomplete
    ? onboardingWaitingCopy({
        firstName: first,
        status: header?.onboardingStatus ?? "onboarding_pending",
        startedAt,
      })
    : null;
  const steps = onboardingIncomplete
    ? onboardingSteps({
        status: header?.onboardingStatus ?? "onboarding_pending",
        hasPlan: Boolean(header?.effectivePlan),
      })
    : [];

  // Rows a newer plan version replaced are history, not this week's work.
  const weekWorkouts = useMemo(() => scheduledAssignments(data?.workouts ?? []), [data?.workouts]);
  const weekMeals = useMemo(() => scheduledAssignments(data?.meals ?? []), [data?.meals]);
  const weekCells = useMemo(
    () => weekDayCells(zone, weekDatesFrom(weekStart), weekWorkouts, weekMeals),
    [zone, weekStart, weekWorkouts, weekMeals],
  );

  // "Profile and safety": the limitation from intake, read once the page has data.
  const hasAnswer = data != null;
  useEffect(() => {
    if (!hasAnswer || ended || onboardingIncomplete) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => api.getOnboardingResponse(relationshipId))
      .then((response) => {
        if (!cancelled) setLimitation(limitationBlock(response.answers ?? null)?.body ?? null);
      })
      .catch((err: unknown) => {
        if (!(err instanceof ApiClientError && err.status === 404)) {
          reportError("client-status.intake", err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, relationshipId, hasAnswer, ended, onboardingIncomplete]);

  const clientToday = localDateInTimezone(clientZone);
  const doneWorkouts = weekWorkouts.filter(
    (item) => item.status === "completed" || item.status === "modified",
  ).length;
  const todayMeals = weekMeals.filter((item) => item.localDate === clientToday);
  const weights = weightSeriesLast12Weeks(
    data?.workspace.overview.progress.measurements ?? [],
    clientZone,
  );
  const lastWeight = latestOfType(
    data?.workspace.overview.progress.measurements ?? [],
    "body_weight_kg",
  );
  const checkin =
    data?.workspace.overview.pendingReviewCheckin ??
    data?.workspace.overview.nextCheckin ??
    null;

  const cadence = data?.workspace.configuration.configuration?.checkin?.cadence;
  const cadenceText = cadence ? labelFor("checkin_cadence", cadence) : "Check-in";

  function checkinLine(): string {
    if (ended) return "No check-ins after coaching ended";
    if (!checkin) return "No check-in scheduled";
    if (checkin.status === "submitted") {
      return `Submitted ${formatCivilDate(checkin.localDate)} · waiting for your review`;
    }
    if (checkin.status === "overdue") {
      return `${cadenceText} · due ${formatCivilDate(checkin.localDate)} · overdue`;
    }
    if (checkin.status === "due") {
      return `${cadenceText} · due ${formatCivilDate(checkin.localDate)} · not started`;
    }
    return `${cadenceText} · ${formatCivilDate(checkin.localDate)}`;
  }

  const nutrition = data?.week?.todayNutrition ?? null;
  // Z14-18: hardware back for the client page's own inner views. A log screen
  // registers its own handler (it is mounted later, so it answers first); sheets
  // are Modals that close themselves. Anything left falls through to the shell.
  useHardwareBack(() => {
    if (intakeOpen) {
      setIntakeOpen(false);
      return true;
    }
    if (dietDayOpen) {
      setDietDayOpen(false);
      void load();
      return true;
    }
    if (infoOpen) {
      setInfoOpen(false);
      return true;
    }
    // The note sheet is a Modal: Android back reaches its own discard guard.
    return false;
  }, active);

  async function copyPlanLink() {
    const url = `${trainerWebUrl()}/clients/${relationshipId}`;
    try {
      const { setStringAsync } = await import("expo-clipboard");
      await setStringAsync(url);
      setToast("Link copied");
    } catch {
      try {
        const clipboard = (
          globalThis as {
            navigator?: { clipboard?: { writeText: (v: string) => Promise<void> } };
          }
        ).navigator?.clipboard;
        await clipboard?.writeText(url);
        setToast("Link copied");
      } catch {
        setToast("Couldn't copy the link");
      }
    }
  }

  async function saveNote(input: NoteSaveInput) {
    if (!input.body.trim() || ended || offline) return;
    setActing(true);
    setNoteError(null);
    try {
      await api.createTrainerNote(
        relationshipId,
        { body: input.body.trim(), visibility: input.visibility },
        createIdempotencyKey(),
      );
      setNoteOpen(false);
      setToast("Note saved");
      await reload();
    } catch (err) {
      // The sheet stays open with what was typed; the line inside says what happened.
      reportError("client-status.note", err);
      setNoteError(
        userFacingMessage(err, { fallback: "Couldn't save the note. Try again." }),
      );
    } finally {
      setActing(false);
    }
  }

  async function endCoaching() {
    if (ended || acting) return;
    setActing(true);
    setEndError(null);
    try {
      await clientStatusApi(api)
        .endRelationship(relationshipId, {}, createIdempotencyKey())
        .catch((err: unknown) => {
          // Ended on the web meanwhile, or by a tap whose answer got lost.
          if (err instanceof ApiClientError && err.code === "RELATIONSHIP_ALREADY_ENDED") return;
          throw err;
        });
      setMenu(null);
      setToast(`Coaching with ${first} has ended`);
      await reload();
    } catch (err) {
      reportError("client-status.end", err);
      setEndError(
        isOfflineError(err)
          ? "You’re offline. Try again when you’re back."
          : userFacingMessage(err, { fallback: "Couldn’t end coaching. Try again." }),
      );
    } finally {
      setActing(false);
    }
  }

  async function sendReactivate() {
    if (!ended || offline || pendingReactivation) return;
    setActing(true);
    setReactivateError(null);
    try {
      await clientStatusApi(api).requestReactivation(
        relationshipId,
        {},
        createIdempotencyKey(),
      );
      setReactivateOpen(false);
      setToast("Rejoin invite sent");
      await load();
      if (header?.clientWhatsappE164) {
        void openContextualWhatsApp({
          phoneE164: header.clientWhatsappE164,
          draftText: `Hi ${first}, I'd like to coach you again on FitBud. Please open the invite when you can.`,
        });
      }
    } catch (err) {
      // In the sheet that is still open, where a toast would sit behind it.
      setReactivateError(
        userFacingMessage(err, {
          fallback: "Couldn't send the invite. Try again.",
        }),
      );
    } finally {
      setActing(false);
    }
  }

  // Z14-18: a sub-screen is a layer over the client page, which stays mounted
  // (and scrolled) beneath it; the iOS edge swipe shows it.
  let subScreen: ReactNode = null;
  const subKey =
    loggingOther ??
    (dietDayOpen
      ? "diet"
      : logging
        ? "log"
        : infoOpen
          ? "info"
          : "none");
  let closeSubScreen: (() => void) | null = null;
  if (loggingOther) {
    const Other = loggingOther === "meal" ? ClientLogMealScreen : ClientLogMeasurementScreen;
    closeSubScreen = () => setLoggingOther(null);
    subScreen = (
      <Other
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        ended={ended}
        clientZone={clientZone}
        onBack={() => setLoggingOther(null)}
        onSaved={(message) => {
          setLoggingOther(null);
          setToast(message);
          void reload();
        }}
      />
    );
  } else if (dietDayOpen) {
    closeSubScreen = () => {
      setDietDayOpen(false);
      void load();
    };
    subScreen = (
      <DietDayReviewScreen
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        clientZone={clientZone}
        whatsappE164={header?.clientWhatsappE164}
        onBack={() => {
          setDietDayOpen(false);
          void load();
        }}
      />
    );
  } else if (logging) {
    closeSubScreen = () => setLogging(null);
    subScreen = (
      <ClientLogWorkoutScreen
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        ended={ended}
        clientZone={clientZone}
        initialDate={logging.date}
        initialAssignmentId={logging.assignmentId}
        onBack={() => setLogging(null)}
        onSaved={(message) => {
          setLogging(null);
          setToast(message);
          void reload();
        }}
      />
    );
  } else if (infoOpen) {
    closeSubScreen = () => setInfoOpen(false);
    subScreen = (
      <ClientInfoScreen
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        workspace={data?.workspace ?? null}
        onOpenIntake={() => setIntakeOpen(true)}
        onBack={() => setInfoOpen(false)}
      />
    );
  }
  const level = usePushLevels();
  const layers: { key: string; onBack: () => void; swipe?: boolean; screen: ReactNode }[] = [];
  if (subScreen && closeSubScreen) {
    layers.push({ key: subKey, onBack: closeSubScreen, screen: subScreen });
  }
  if (intakeOpen) {
    const close = () => setIntakeOpen(false);
    layers.push({
      key: "intake",
      onBack: close,
      screen: (
        <IntakeReviewScreen
          relationshipId={relationshipId}
          displayName={header?.traineeDisplayName || displayName}
          backLabel={infoOpen ? "Goal and intake" : first}
          onBack={close}
          onReviewed={() => void reload()}
          onSetUpCoaching={() => setSetupOpen(true)}
        />
      ),
    });
  }
  if (setupOpen) {
    layers.push({
      key: "setup",
      // It asks before typed input is lost, so the screen decides when to go.
      swipe: false,
      onBack: () => setupBack.current?.(),
      screen: (
        <CoachingSetupScreen
          relationshipId={relationshipId}
          displayName={header?.traineeDisplayName || displayName}
          backLabel={intakeOpen ? "Intake" : first}
          backRef={setupBack}
          onBack={() => setSetupOpen(false)}
          onSaved={() => {
            setIntakeOpen(false);
            setInfoOpen(false);
            void reload();
          }}
          onBuildPlan={() => {
            setSetupOpen(false);
            setToast(`${first} is set up`);
            setStartPlan(true);
            setTab("plan");
          }}
        />
      ),
    });
  }

  const actionsDisabled = ended || offline;
  const loadFailed = !loading && !data && Boolean(error);

  let mainView: ReactNode = null;
  if (loadFailed) {
    const failName = formatPersonName(displayName);
    const failFirst = failName.split(" ")[0] || failName;
    mainView = (
      <Screen v3 title="" showHeader={false} chrome="app">
        <HeaderBack onPress={onBack} label={backLabel} />
        <StateHero
          icon="cloudAlert"
          title={`Couldn’t load ${failFirst}’s page`}
          body={unreachable ? "Check your connection and try again." : "Something went wrong on our side."}
          style={styles.state}
        >
          <Button
            label="Try again"
            variant="tint"
            onPress={() => {
              setLoading(true);
              void load();
            }}
            style={styles.stateBtn}
          />
        </StateHero>
      </Screen>
    );
  }

  const tabs = ended ? ENDED_TABS : LIVE_TABS;
  // A client still onboarding has no plan, logs or check-ins to open.
  const sectioned = pending ? !isOnboardingIncomplete(kept?.status) : !onboardingIncomplete;
  const shownTab: ClientTab = sectioned && tabs.includes(tab) ? tab : "overview";
  const clientHeader = (
    <ClientHeader
      name={name}
      meta={metaLine}
      metaPending={pending}
      time={
        clientTimeZone && clientTimeZone !== zone
          ? `${first}'s time ${formatClockTime(new Date().toISOString(), clientTimeZone)}`
          : null
      }
      chip={pending && !ended ? null : statusChip()}
      backLabel={backLabel}
      onBack={onBack}
      onMore={() => setMenu("menu")}
      note={
        sectioned
          ? {
              disabled: actionsDisabled,
              onPress: () => {
                setNoteError(null);
                setNoteOpen(true);
              },
            }
          : undefined
      }
      tabs={sectioned ? { ids: tabs, value: shownTab, onChange: pickTab } : undefined}
    />
  );

  function statusChip(): ReactNode {
    if (ended) return <StatusChip kind="lifecycle" value="ended" />;
    if (onboardingIncomplete) {
      return (
        <StatusChip
          label={onboardingChipLabel(header?.onboardingStatus ?? "onboarding_pending")}
          tone="info"
        />
      );
    }
    if (header?.adherenceState === "needs_attention" || open) {
      return (
        <StatusChip
          label="Needs attention"
          tone={open?.severity === "critical" ? "critical" : "attention"}
        />
      );
    }
    if (header?.adherenceState === "on_track") {
      return <StatusChip kind="adherence" value="on_track" />;
    }
    return <StatusChip kind="lifecycle" value={header?.onboardingStatus ?? "active"} />;
  }

  function onboardingView(): ReactNode {
    if (!waiting) return null;
    return (
      <View style={styles.onboarding}>
        <Card>
          <Text variant="headline">{waiting.title}</Text>
          <Text variant="body" tone="ink2" style={styles.waitingBody}>
            {waiting.body}
          </Text>
          {header?.onboardingStatus === "onboarding_submitted" ? (
            <Button
              testID="client-review-intake"
              label="Review intake"
              disabled={offline}
              onPress={() => setIntakeOpen(true)}
            />
          ) : (
            <Button
              label="Remind on WhatsApp"
              variant="tint"
              icon={<WhatsAppGlyph size={18} />}
              disabled={offline}
              onPress={() =>
                void openContextualWhatsApp({
                  phoneE164: header?.clientWhatsappE164,
                  draftText: `Hi ${first}, just a reminder to send your FitBud intake when you can.`,
                }).then(() => setToast("Opened WhatsApp"))
              }
            />
          )}
        </Card>
        <SectionTitle title="Steps" style={styles.section} />
        <StepList steps={steps} />
      </View>
    );
  }

  function overviewView(): ReactNode {
    // Only what happened: a session still ahead today is on the week above.
    const recent = (data?.workspace.overview.recentActivity ?? []).filter(
      (item) => !NOT_YET.has(item.state),
    );
    const plan = data?.workspace.plan;
    // Nothing goes on the client's schedule until coaching is set up.
    const toSetUp = !ended && data != null && !data.workspace.configuration.configuration;
    const latestNote = data?.notes[0];
    const mealsDone = todayMeals.filter((item) => isMealLoggedForCount(item.status)).length;
    const submitted = checkin?.status === "submitted" ? checkin : null;
    return (
      <View style={styles.sections}>
        {ended ? (
          <Card style={styles.ended}>
            <View style={styles.endedLine}>
              <Glyph name="lock" size={18} color={colors.ink2} />
              <Text variant="body" tone="ink2" style={styles.flex}>
                {pendingReactivation
                  ? `Waiting for ${first} to confirm. History is read only.`
                  : `Coaching ended${endDate ? ` on ${formatCivilDate(endDate)}` : ""}. History is read only.`}
              </Text>
            </View>
            {pendingReactivation ? null : (
              <Button
                label="Reactivate"
                variant="tint"
                disabled={offline}
                onPress={() => {
                  setReactivateError(null);
                  setReactivateOpen(true);
                }}
              />
            )}
          </Card>
        ) : (
          <View>
            <View style={styles.actions}>
              <Button
                label="WhatsApp"
                variant="tint"
                icon={<WhatsAppGlyph size={18} />}
                disabled={actionsDisabled || !whatsappE164}
                onPress={() =>
                  void openContextualWhatsApp({
                    phoneE164: whatsappE164,
                    draftText: `Hi ${first}, `,
                  }).then(() => setToast("Opened WhatsApp"))
                }
                style={styles.flex}
              />
              <Button
                testID="client-nudge"
                label="Remind…"
                variant="tint"
                icon={<Glyph name="bell" size={18} color={colors.brandInk} />}
                disabled={actionsDisabled || pending}
                onPress={() => void startNudge()}
                style={styles.flex}
              />
            </View>
            {!pending && !whatsappE164 ? (
              <Text variant="caption" style={styles.hint}>
                No WhatsApp number on file
              </Text>
            ) : null}
          </View>
        )}

        {pending || !data ? (
          <View testID="client-skeleton" style={styles.sections}>
            <GlanceShape />
            <NutritionShape label="Today's food, loading" />
            <SectionLoading label="Coaching" lines={4} />
            <SectionLoading label="Recent activity" lines={3} />
          </View>
        ) : (
          <RevealEach play={waited}>
            {open && !ended ? (
              <LeadCard
                eyebrow="Needs attention"
                age={formatAttentionAge(
                  Math.max(0, Math.round((Date.now() - Date.parse(open.detectedAt)) / 60_000)),
                )}
                title={open.summary}
                chip={<StatusChip kind="severity" value={open.severity} />}
              >
                <HeroButton
                  testID="client-review-exception"
                  label="Review"
                  disabled={offline}
                  onPress={() =>
                    onOpenException(open.id, header?.traineeDisplayName || displayName)
                  }
                />
              </LeadCard>
            ) : null}

            {submitted && !ended ? (
              <LeadCard
                eyebrow="Check-in to review"
                age={formatCivilDate(submitted.localDate)}
                title={
                  checkinQuote(submitted)
                    ? `“${checkinQuote(submitted)}”`
                    : `${first} is waiting for your reply`
                }
              >
                <HeroButton
                  label="Review check-in"
                  onPress={() => onOpenCheckin(submitted.id)}
                />
              </LeadCard>
            ) : null}

            {toSetUp ? (
              <LeadCard
                eyebrow="Next step"
                title={
                  plan?.version
                    ? `${first}’s plan isn’t on the schedule yet`
                    : `Set up coaching for ${first}`
                }
              >
                <HeroButton
                  testID="client-set-up"
                  label="Set up coaching"
                  disabled={offline}
                  onPress={() => setSetupOpen(true)}
                />
              </LeadCard>
            ) : null}

            {!ended && !toSetUp && onEditPlan && !plan?.version ? (
              <LeadCard eyebrow="Next step" title={`${first} has no plan yet`}>
                <HeroButton
                  label="Build a plan"
                  disabled={offline}
                  onPress={() => {
                    setStartPlan(true);
                    setTab("plan");
                  }}
                />
              </LeadCard>
            ) : null}

            <GlanceCard
              workouts={ended ? undefined : { done: doneWorkouts, total: weekWorkouts.length }}
              meals={ended ? undefined : { done: mealsDone, total: todayMeals.length }}
              coached={ended ? weeksCoached : null}
              weight={
                lastWeight
                  ? {
                      value: formatKg(lastWeight.value),
                      series: weights.map((point) => point.value),
                    }
                  : null
              }
              cells={ended ? [] : weekCells}
              today={clientToday}
              note={
                ended
                  ? endDate
                    ? `No plan since ${formatCivilDate(endDate)}`
                    : "No plan while coaching is ended"
                  : undefined
              }
              onOpenActivity={ended ? undefined : () => setTab("activity")}
              onOpenProgress={() => setTab("progress")}
            />

            {nutrition && !ended ? (
              <FoodToday
                nutrition={nutrition}
                disabled={false}
                onReview={() => setDietDayOpen(true)}
              />
            ) : null}

            <CoachingCard
              checkin={checkinLine()}
              plan={
                ended
                  ? undefined
                  : plan?.plan && plan.version
                    ? {
                        title: plan.plan.title,
                        line: `Active plan · v${plan.version.versionNumber}`,
                      }
                    : null
              }
              note={
                latestNote
                  ? {
                      body: latestNote.body,
                      line: `${noteVisibilityText(latestNote.visibility, first)} · ${formatCivilDate(localDateInTimezone(zone, new Date(latestNote.createdAt)))}`,
                    }
                  : null
              }
              reminders={
                ended
                  ? null
                  : {
                      data: data.responsiveness ?? null,
                      failed: Boolean(data.responsivenessFailed),
                    }
              }
              limitation={ended ? null : limitation}
              onProfile={() => setInfoOpen(true)}
              onCheckins={() => setTab("checkins")}
              onPlan={() => setTab("plan")}
              onNotes={() => setTab("notes")}
            />

            {ended ? null : (
              <RecentCard
                items={recent.slice(0, 3)}
                when={(item) =>
                  [
                    recentState(item),
                    item.localDate === clientToday
                      ? formatClockTime(item.occurredAt, clientZone)
                      : formatCivilDate(item.localDate),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                }
                canEdit={(item) =>
                  item.type === "workout" &&
                  (item.state === "completed" || item.state === "modified") &&
                  !offline &&
                  dateStrip(clientToday).includes(item.localDate)
                }
                onEdit={(item) => setLogging({ date: item.localDate, assignmentId: item.id })}
                onSeeAll={() => setTab("activity")}
              />
            )}
          </RevealEach>
        )}
      </View>
    );
  }

  function sectionView(): ReactNode {
    if (!sectioned) return pending ? <SectionLoading label="Client" /> : onboardingView();
    if (shownTab === "overview") return overviewView();
    if (!data) return <SectionLoading label="Section" lines={5} />;
    switch (shownTab) {
      case "plan":
        return (
          <PlanTab
            relationshipId={relationshipId}
            plan={data.workspace.plan}
            startOpen={startPlan}
            name={name}
            ended={ended}
            offline={offline}
            zone={clientZone}
            refreshKey={refreshKey}
            onEditPlan={onEditPlan}
            onSaved={setToast}
          />
        );
      case "progress":
        return (
          <ProgressTab
            relationshipId={relationshipId}
            progress={data.workspace.overview.progress}
            first={first}
            zone={clientZone}
            startedAt={startedAt}
            refreshKey={refreshKey}
          />
        );
      default:
        return (
          <CheckinsTab
            relationshipId={relationshipId}
            workspace={data.workspace}
            first={first}
            ended={ended}
            refreshKey={refreshKey}
            onOpenCheckin={onOpenCheckin}
          />
        );
    }
  }

  if (!loadFailed && shownTab === "activity") {
    mainView = (
      <ActivityFeedScreen
        relationshipId={relationshipId}
        clientName={name}
        header={<View testID="client-status">{clientHeader}</View>}
        onOpenSession={
          onOpenSession
            ? (executionId) =>
                onOpenSession(executionId, header?.traineeDisplayName || displayName)
            : undefined
        }
        onOpenAsk={
          onOpenAsk
            ? (askId) => onOpenAsk(askId, header?.traineeDisplayName || displayName)
            : undefined
        }
        onEditPlan={onEditPlan}
      />
    );
  } else if (!loadFailed && shownTab === "notes") {
    mainView = (
      <NotesScreen
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        header={<View testID="client-status">{clientHeader}</View>}
        refreshKey={refreshKey}
      />
    );
  } else if (!loadFailed) {
    mainView = (
      <Screen
        // Each section opens at its top.
        key={shownTab}
        v3
        title=""
        showHeader={false}
        chrome="app"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void reload().finally(() => setRefreshing(false));
        }}
      >
        <View testID="client-status">
          {clientHeader}
          {offline ? (
            <OfflineNote
              text={`You're offline. Showing the last update from ${formatClockTime(offlineAt!, zone)}.`}
            />
          ) : null}
          {error && data ? <ErrorBanner message={error} /> : null}
          <UpdatingLine visible={updating && !refreshing && !offline} />
          {sectionView()}
        </View>
      </Screen>
    );
  }

  // Over whichever section is open: each one draws its own list.
  const sheets = (
    <>
      <NudgeSheet
        visible={nudge != null}
        target={nudge?.target ?? null}
        pickItems={nudge?.items}
        traineeDisplayName={name}
        clientTimeZone={header?.traineeTimezone ?? null}
        trainerDisplayName={me?.trainerProfile?.displayName ?? null}
        api={clientStatusApi(api)}
        onDismiss={() => setNudge(null)}
        onStale={refreshNudgeItems}
        onSent={(line) => {
          setNudge(null);
          setToast(line);
        }}
      />

      <BottomSheet
        visible={menu != null}
        title={
          menu === "log"
            ? `Log for ${first}`
            : menu === "end"
              ? `End coaching with ${name}?`
              : name
        }
        subtitle={
          menu === "log"
            ? `Saved as ${first}'s coach`
            : menu === "end"
              ? `${first} keeps the account and history. You’ll both have read-only access. Plans and reminders stop today. You can reactivate later.`
              : undefined
        }
        onDismiss={() => {
          if (!acting) setMenu(null);
        }}
        footer={
          menu === "end" ? (
            <>
              {endError ? (
                <Text variant="subhead" tone="crit" accessibilityRole="alert">
                  {endError}
                </Text>
              ) : null}
              <Button
                testID="client-end-confirm"
                label="End coaching"
                variant="danger"
                loading={acting}
                onPress={() => void endCoaching()}
              />
              <Button
                label="Cancel"
                variant="text"
                disabled={acting}
                onPress={() => setMenu(null)}
              />
            </>
          ) : undefined
        }
      >
        {menu === "end" ? null : menu === "log" ? (
          <View>
            <ListRow
              flush
              icon={(color) => <Glyph name="lift" size={18} color={color} />}
              title="Log workout"
              onPress={() => {
                setMenu(null);
                setLogging({});
              }}
            />
            <ListRow
              flush
              divider
              icon={(color) => <Glyph name="meal" size={18} color={color} />}
              title="Log meal"
              onPress={() => {
                setMenu(null);
                setLoggingOther("meal");
              }}
            />
            <ListRow
              flush
              divider
              icon={(color) => <Glyph name="chart" size={18} color={color} />}
              title="Log measurement"
              onPress={() => {
                setMenu(null);
                setLoggingOther("measurement");
              }}
            />
          </View>
        ) : (
          <View>
            <ListRow
              flush
              icon={(color) => <Glyph name="target" size={18} color={color} />}
              title="Goal, intake and limitations"
              onPress={() => {
                setMenu(null);
                setInfoOpen(true);
              }}
            />
            <ListRow
              flush
              divider
              icon={(color) => <Glyph name="edit" size={18} color={color} />}
              title={`Log in person for ${first}`}
              subtitle={`Workout or meal, as ${first}'s coach`}
              onPress={() => setMenu("log")}
              disabled={ended || offline}
            />
            <ListRow
              flush
              divider
              chevron={false}
              icon={(color) => <Glyph name="share" size={18} color={color} />}
              title="Copy FitBud web link"
              subtitle={`Open ${first}’s page on a computer`}
              onPress={() => {
                setMenu(null);
                void copyPlanLink();
              }}
            />
            {ended ? null : (
              <ListRow
                flush
                divider
                danger
                chevron={false}
                testID="client-end-coaching"
                icon={(color) => <Glyph name="lock" size={18} color={color} />}
                title="End coaching"
                subtitle={`Plans and reminders stop. ${first} keeps the history`}
                onPress={() => {
                  setEndError(null);
                  setMenu("end");
                }}
                disabled={pending || offline}
              />
            )}
          </View>
        )}
      </BottomSheet>

      <BottomSheet
        visible={reactivateOpen}
        title={`Reactivate ${first}?`}
        subtitle={`${first} gets a WhatsApp invite to rejoin. Their old plan isn’t restarted, so build a new one once they’re back.`}
        onDismiss={() => setReactivateOpen(false)}
      >
        <FactList
          items={[
            {
              title: "History",
              caption:
                weeksCoached != null
                  ? `Kept · ${weeksCoached} ${weeksCoached === 1 ? "week" : "weeks"} of logs`
                  : "Kept · logs stay on file",
            },
            { title: "Plan", caption: "None until you publish one" },
          ]}
        />
        {reactivateError ? (
          <Text variant="subhead" tone="crit" accessibilityRole="alert">
            {reactivateError}
          </Text>
        ) : null}
        <Button
          label="Send invite to rejoin"
          loading={acting}
          disabled={offline}
          onPress={() => void sendReactivate()}
        />
      </BottomSheet>

      <NoteSheet
        visible={noteOpen && !ended}
        traineeDisplayName={name}
        acting={acting}
        active={active}
        errorMessage={noteError}
        onDismiss={() => setNoteOpen(false)}
        onSave={(input) => {
          void saveNote(input);
        }}
      />

    </>
  );

  return (
    <View style={styles.stack}>
      <PushedUnder
        by={level(0)}
        style={styles.stack}
        {...(layers.length > 0 ? HIDDEN_FROM_READERS : {})}
      >
        {mainView}
        {sheets}
        {toast ? (
          <ThemeScope scheme="system" drivesSystemBars={false}>
            <Snackbar message={toast} onDismiss={() => setToast(null)} />
          </ThemeScope>
        ) : null}
      </PushedUnder>
      {layers.map(({ key, onBack: close, swipe, screen }, index) => (
        <PushedUnder
          key={key}
          by={level(index + 1)}
          style={StyleSheet.absoluteFill}
          {...(index === layers.length - 1 ? {} : HIDDEN_FROM_READERS)}
        >
          <PushedScreen level={level(index)} onBack={close} swipe={swipe}>
            {screen}
          </PushedScreen>
        </PushedUnder>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles(() => ({
  stack: { flex: 1 },
  flex: { flex: 1 },
  sections: { gap: layout.block },
  section: { marginTop: layout.section },
  onboarding: { marginTop: 14 },
  ended: { gap: 12 },
  endedLine: { flexDirection: "row", gap: 10 },
  waitingBody: { marginBottom: 14, marginTop: 5 },
  actions: { flexDirection: "row", gap: 9 },
  hint: { marginTop: 7 },
  state: { paddingTop: 56 },
  stateBtn: { alignSelf: "stretch", marginTop: 18 },
}));
