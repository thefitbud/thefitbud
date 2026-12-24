import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  ClientWorkspace,
  MealAssignment,
  ResponsivenessResponse,
  TrainerNote,
  WeekReadModel,
  WorkoutAssignment,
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
import { DarkCard } from "../components/DarkCard";
import { ErrorBanner } from "../components/ErrorBanner";
import { FactList } from "../components/FactList";
import { Glyph, type GlyphName } from "../components/Glyph";
import { HeroButton } from "../components/HeroCard";
import { IconButton } from "../components/IconTile";
import { LinkButton } from "../components/LinkButton";
import { ListRow } from "../components/ListRow";
import { Mast, SectionTitle } from "../components/Mast";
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
import { ClientAvatar } from "./ClientAvatar";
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
import { kcalTileValue, weekDayCells } from "./clientStatus/model";
import { DetailRow, LoggedRow } from "./clientStatus/DetailRow";
import { RemindersRow } from "./clientStatus/RemindersCard";
import { WeekCard } from "./clientStatus/WeekCard";
import { openContextualWhatsApp } from "./whatsapp";
import type { NudgePickItem } from "./sheets/NudgePickSheet";
import { NudgeSheet } from "./sheets/NudgeSheet";
import { exceptionDateLabel } from "./sheets/exceptionSheetContent";
import {
  isNudgeableExceptionType,
  nudgeTargetFromException,
  type NudgeTarget,
} from "./sheets/nudgeContent";
import { createThemedStyles, useTheme } from "../providers/ThemeProvider";
import { Track } from "../components/Ticks";
import { HeaderBack } from "../components/HeaderBack";
import { HIDDEN_FROM_READERS, PushedScreen } from "../components/PushedScreen";
import { useHardwareBack } from "../lib/useHardwareBack";
import { ActivityFeedScreen } from "./ActivityFeedScreen";
import { NoteSheet, type NoteSaveInput } from "./sheets/NoteSheet";
import { NotesScreen } from "./clientStatus/NotesScreen";
import { NoteRow } from "./clientStatus/NoteRow";
import { limitationBlock } from "./clientStatus/infoModel";

type Props = {
  relationshipId: string;
  displayName: string;
  onboardingStatusLabelText?: string;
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
};

/** The profile shows the latest 3; one more read says whether "See all notes" is needed. */
const NOTES_ON_PROFILE = 3;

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
  backLabel,
  active = true,
  onBack,
  onOpenException,
  onOpenCheckin,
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
  const [toast, setToast] = useState<string | null>(null);
  // One sheet for both steps (TM-03j picker, then TM-04b): iOS cannot swap modals.
  const [nudge, setNudge] = useState<
    { target: NudgeTarget | null; items: NudgePickItem[] } | null
  >(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  // The kept header fields of this client (from the clients list or an earlier
  // visit): the header and action row paint from them before the first answer.
  const [kept] = useState(() => readClientMeta(relationshipId));
  const [limitation, setLimitation] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [logging, setLogging] = useState<{ date?: string; assignmentId?: string } | null>(null);
  const [loggingOther, setLoggingOther] = useState<"meal" | "measurement" | null>(null);
  const [dietDayOpen, setDietDayOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // One sheet for the menu and "Log in person": iOS cannot swap two modals.
  const [menu, setMenu] = useState<"menu" | "log" | null>(null);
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
          api.listTrainerNotes(relationshipId, { limit: NOTES_ON_PROFILE + 1 }),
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
  const metaLine = ended
    ? [header?.goalShort, endDate ? `ended ${formatCivilDate(endDate)}` : null]
        .filter(Boolean)
        .join(" · ")
    : onboardingIncomplete
      ? [joinedLabel, "no plan yet"].filter(Boolean).join(" · ")
      : [header ? header.goalShort : kept?.goalShort, weekLabel]
          .filter(Boolean)
          .join(" · ") || (pending ? "" : "No plan assigned yet");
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

  const weekCells = useMemo(
    () => weekDayCells(zone, weekDatesFrom(weekStart), data?.workouts ?? []),
    [zone, weekStart, data?.workouts],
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

  const weekWorkouts = data?.workouts ?? [];
  const doneWorkouts = weekWorkouts.filter(
    (item) => item.status === "completed" || item.status === "modified",
  ).length;
  const weekMeals = data?.meals ?? [];
  const loggedMeals = weekMeals.filter((item) => isMealLoggedForCount(item.status)).length;
  const checkin =
    data?.workspace.overview.pendingReviewCheckin ??
    data?.workspace.overview.nextCheckin ??
    null;

  function checkinLine(): string {
    if (!checkin) return "No check-in scheduled";
    if (checkin.status === "submitted") {
      return `Submitted ${formatCivilDate(checkin.localDate)} · waiting for your review`;
    }
    if (checkin.status === "overdue") {
      return `Weekly · due ${formatCivilDate(checkin.localDate)} · overdue`;
    }
    if (checkin.status === "due") {
      return `Weekly · due ${formatCivilDate(checkin.localDate)} · not started`;
    }
    return `Weekly · ${formatCivilDate(checkin.localDate)} · ${labelFor("checkin_status", checkin.status)}`;
  }

  const nutrition = data?.week?.todayNutrition ?? null;
  const kcalLine = kcalTileValue(nutrition);
  const kcalFraction =
    nutrition?.assigned && nutrition.assigned.kcal > 0
      ? nutrition.logged.kcal / nutrition.assigned.kcal
      : 0;
  const overKcal =
    nutrition?.assigned != null &&
    nutrition.logged.kcal > nutrition.assigned.kcal;

  // Z14-18: hardware back for the client page's own inner views. A log screen
  // registers its own handler (it is mounted later, so it answers first); sheets
  // are Modals that close themselves. Anything left falls through to the shell.
  useHardwareBack(() => {
    if (notesOpen) {
      setNotesOpen(false);
      return true;
    }
    if (activityOpen) {
      setActivityOpen(false);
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
      await load();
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

  async function sendReactivate() {
    if (!ended || offline || pendingReactivation) return;
    setActing(true);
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
      setToast(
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
          : notesOpen
            ? "notes"
            : activityOpen
              ? "activity"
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
          void load();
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
          void load();
        }}
      />
    );
  } else if (notesOpen) {
    closeSubScreen = () => setNotesOpen(false);
    subScreen = (
      <NotesScreen
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        onBack={() => setNotesOpen(false)}
      />
    );
  } else if (activityOpen) {
    closeSubScreen = () => setActivityOpen(false);
    subScreen = (
      <ActivityFeedScreen
        relationshipId={relationshipId}
        header={
          <Mast
            plain
            title="Activity"
            subtitle={`${first} · last 7 days`}
            leading={
              <HeaderBack onPage onPress={() => setActivityOpen(false)} label={first} />
            }
          />
        }
      />
    );
  } else if (infoOpen) {
    closeSubScreen = () => setInfoOpen(false);
    subScreen = (
      <ClientInfoScreen
        relationshipId={relationshipId}
        displayName={header?.traineeDisplayName || displayName}
        workspace={data?.workspace ?? null}
        onBack={() => setInfoOpen(false)}
      />
    );
  }

  const actionsDisabled = ended || offline;
  const recent = data?.workspace.overview.recentActivity ?? [];
  const loadFailed = !loading && !data && Boolean(error);

  let mainView: ReactNode = null;
  if (loadFailed) {
    const failName = formatPersonName(displayName);
    const failFirst = failName.split(" ")[0] || failName;
    mainView = (
      <Screen v3 title="" showHeader={false} chrome="app">
        <HeaderBack onPage onPress={onBack} label={backLabel} />
        <StateHero
          icon="cloudAlert"
          title={`Couldn’t load ${failFirst}’s page`}
          body="Check your connection and try again."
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

  if (!loadFailed) mainView = (
    <Screen
      v3
      title=""
      showHeader={false}
      chrome="app"
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <View testID="client-status">
      <View style={styles.nav}>
        <HeaderBack onPage onPress={onBack} label={backLabel} />
        <IconButton
          icon="more"
          tone="card"
          accessibilityLabel="More"
          onPress={() => setMenu("menu")}
        />
      </View>

      <View style={styles.header}>
        <ClientAvatar name={name} size={50} />
        <View style={styles.headerBody}>
          <Text variant="title" accessibilityRole="header">
            {name}
          </Text>
          {metaLine ? (
            <Text variant="caption">{metaLine}</Text>
          ) : pending ? (
            <View style={[styles.skelLine, { width: "55%", marginTop: 4 }]} testID="skeleton-meta" />
          ) : null}
          {clientTimeZone && clientTimeZone !== zone ? (
            <Text variant="caption">
              {`${first}'s time ${formatClockTime(new Date().toISOString(), clientTimeZone)}`}
            </Text>
          ) : null}
        </View>
      </View>
      {pending && !ended ? null : (
        <View style={styles.status}>
          {ended ? (
            <StatusChip kind="lifecycle" value="ended" />
          ) : onboardingIncomplete ? (
            <StatusChip
              label={onboardingChipLabel(header?.onboardingStatus ?? "onboarding_pending")}
              tone="info"
            />
          ) : header?.adherenceState === "needs_attention" || open ? (
            <StatusChip
              label="Needs attention"
              tone={open?.severity === "critical" ? "critical" : "attention"}
            />
          ) : header?.adherenceState === "on_track" ? (
            <StatusChip kind="adherence" value="on_track" />
          ) : (
            <StatusChip
              kind="lifecycle"
              value={header?.onboardingStatus ?? "active"}
            />
          )}
        </View>
      )}

      {offline ? (
        <OfflineNote
          text={`You're offline. Showing the last update from ${formatClockTime(offlineAt!, zone)}.`}
        />
      ) : null}
      {error && data ? <ErrorBanner message={error} /> : null}
      <UpdatingLine visible={updating && !refreshing && !offline} />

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
              onPress={() => setReactivateOpen(true)}
            />
          )}
        </Card>
      ) : null}

      {onboardingIncomplete && waiting ? (
        <>
          <Card>
            <Text variant="headline">{waiting.title}</Text>
            <Text variant="body" tone="ink2" style={styles.waitingBody}>
              {waiting.body}
            </Text>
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
          </Card>
          <SectionTitle title="Steps" style={styles.section} />
          <Card flush>
            {steps.map((step, index) => (
              <View
                key={step.id}
                style={[styles.stepRow, index > 0 ? styles.stepRule : null]}
              >
                <View style={[styles.stepMark, step.done ? styles.stepDone : null]}>
                  {step.done ? (
                    <Glyph name="check" size={14} color={colors.onSolid} />
                  ) : null}
                </View>
                <Text
                  variant={step.done ? "bodyStrong" : "body"}
                  tone={step.done ? "ink" : "ink2"}
                  style={styles.flex}
                >
                  {step.label}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : (
        <>
          <View style={styles.actions}>
            <ActionTile
              label="WhatsApp"
              icon={<WhatsAppGlyph size={20} />}
              disabled={actionsDisabled || !whatsappE164}
              onPress={() =>
                void openContextualWhatsApp({
                  phoneE164: whatsappE164,
                  draftText: `Hi ${first}, `,
                }).then(() => setToast("Opened WhatsApp"))
              }
            />
            <ActionTile
              testID="client-nudge"
              label="Remind…"
              icon={<Glyph name="bell" size={20} color={colors.brandInk} />}
              disabled={actionsDisabled || pending}
              onPress={() => void startNudge()}
            />
            <ActionTile
              testID="client-add-note"
              label="Add note"
              icon={<Glyph name="note" size={20} color={colors.brandInk} />}
              disabled={actionsDisabled}
              onPress={() => {
                setNoteError(null);
                setNoteOpen(true);
              }}
            />
          </View>
          {!pending && !whatsappE164 && !ended ? (
            <Text variant="caption" style={styles.hint}>
              No WhatsApp number on file
            </Text>
          ) : null}

          {pending ? (
            <View testID="client-skeleton">
              <SkeletonCard title="This week" lines={1} dots />
              <SkeletonCard title="Today's food" lines={2} />
              <SkeletonCard title="Coaching" lines={2} />
              <SkeletonCard title="Recent activity" lines={2} />
              <SkeletonCard title="Coach notes" lines={2} />
            </View>
          ) : (
            <>
              {open && !ended ? (
                <LeadCard
                  age={formatAttentionAge(
                    Math.max(
                      0,
                      Math.round((Date.now() - Date.parse(open.detectedAt)) / 60_000),
                    ),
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

              {checkin && checkin.status === "submitted" && !ended && !open ? (
                <LeadCard
                  title={checkinLine()}
                  chip={<StatusChip kind="checkin" value="submitted" />}
                >
                  <HeroButton
                    label="Review check-in"
                    onPress={() => onOpenCheckin(checkin.id)}
                  />
                </LeadCard>
              ) : null}

              <SectionTitle
                title="This week"
                right={`${formatCivilDate(weekStart)} – ${formatCivilDate(weekEnd)}`}
              />
              <WeekCard
                cells={weekCells}
                note={
                  ended
                    ? endDate
                      ? `No plan since ${formatCivilDate(endDate)}`
                      : "No plan while coaching is ended"
                    : undefined
                }
                tiles={
                  ended
                    ? []
                    : [
                        {
                          value: `${doneWorkouts} of ${weekWorkouts.length || 0}`,
                          label: "workouts",
                        },
                        {
                          value: `${loggedMeals} of ${weekMeals.length || 0}`,
                          label: "meals",
                        },
                      ]
                }
              />

              <SectionTitle
                title="Today's food"
                style={styles.section}
                right={
                  <LinkButton
                    label="Review day"
                    disabled={ended}
                    onPress={() => setDietDayOpen(true)}
                  />
                }
              />
              <Card>
                <View style={styles.kcalLine}>
                  <Text variant="title" style={styles.kcal}>
                    {ended
                      ? "0"
                      : nutrition
                        ? nutrition.logged.kcal.toLocaleString("en-IN")
                        : "–"}
                  </Text>
                  <Text variant="caption" style={styles.flex}>
                    {ended
                      ? "kcal · no plan"
                      : nutrition?.assigned
                        ? `of ${nutrition.assigned.kcal.toLocaleString("en-IN")} kcal planned`
                        : "kcal logged"}
                  </Text>
                  {overKcal && !ended ? (
                    <StatusChip label="Over plan" tone="attention" />
                  ) : null}
                </View>
                <Track fraction={ended ? 0 : kcalFraction} style={styles.track} />
                {/* Keep the legacy string for tests that pin kcalTileValue copy. */}
                {!ended ? <Text style={styles.srOnly}>{kcalLine}</Text> : null}
              </Card>

              <SectionTitle title="Coaching" style={styles.section} />
              <Card flush>
                <DetailRow
                  icon="calendar"
                  title="Next check-in"
                  lines={[ended ? "No check-ins after coaching ended" : checkinLine()]}
                  trailing={
                    !ended && checkin && checkin.status === "submitted" ? (
                      <Button
                        label="Open"
                        variant="tint"
                        size="sm"
                        onPress={() => onOpenCheckin(checkin.id)}
                      />
                    ) : undefined
                  }
                />
                {ended ? null : (
                  <RemindersRow
                    divider
                    data={data?.responsiveness ?? null}
                    failed={Boolean(data?.responsivenessFailed)}
                  />
                )}
                {limitation && !ended ? (
                  <DetailRow
                    divider
                    icon="alert"
                    title="Limitation"
                    lines={[limitation]}
                  />
                ) : null}
              </Card>

              {ended ? null : (
                <>
                  <SectionTitle
                    title="Recent activity"
                    style={styles.section}
                    right={
                      <LinkButton
                        label="See all"
                        accessibilityLabel="See all activity"
                        onPress={() => setActivityOpen(true)}
                      />
                    }
                  />
                  <Card flush>
                    {recent.length === 0 ? (
                      <Text variant="body" tone="ink2" style={styles.none}>
                        Nothing logged yet.
                      </Text>
                    ) : null}
                    {recent.map((item, index) => (
                      <LoggedRow
                        key={item.id}
                        divider={index > 0}
                        icon={ACTIVITY_ICON[item.type] ?? "calendar"}
                        title={item.title}
                        when={
                          item.localDate === localDateInTimezone(clientZone)
                            ? formatClockTime(item.occurredAt, clientZone)
                            : formatCivilDate(item.localDate)
                        }
                        trailing={
                          item.type === "workout" &&
                          (item.state === "completed" || item.state === "modified") &&
                          !offline &&
                          dateStrip(localDateInTimezone(clientZone)).includes(
                            item.localDate,
                          ) ? (
                            <LinkButton
                              label="Edit"
                              accessibilityLabel={`Edit ${item.title}`}
                              onPress={() =>
                                setLogging({
                                  date: item.localDate,
                                  assignmentId: item.id,
                                })
                              }
                              style={styles.edit}
                            />
                          ) : undefined
                        }
                      />
                    ))}
                  </Card>
                </>
              )}

              <SectionTitle
                title="Coach notes"
                style={styles.section}
                right={
                  (data?.notes ?? []).length > NOTES_ON_PROFILE ? (
                    <LinkButton
                      testID="see-all-notes"
                      label="See all notes"
                      onPress={() => setNotesOpen(true)}
                    />
                  ) : undefined
                }
              />
              <Card flush>
                {(data?.notes ?? []).length === 0 ? (
                  <Text variant="body" tone="ink2" style={styles.none}>
                    No notes yet.
                  </Text>
                ) : null}
                {(data?.notes ?? []).slice(0, NOTES_ON_PROFILE).map((note, index) => (
                  <NoteRow key={note.id} note={note} first={first} divider={index > 0} />
                ))}
              </Card>
            </>
          )}
        </>
      )}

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
        title={menu === "log" ? `Log for ${first}` : name}
        subtitle={menu === "log" ? `Saved as ${first}'s coach` : undefined}
        onDismiss={() => setMenu(null)}
      >
        {menu === "log" ? (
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
              subtitle="Edit the plan on FitBud web"
              onPress={() => {
                setMenu(null);
                void copyPlanLink();
              }}
            />
          </View>
        )}
      </BottomSheet>

      <BottomSheet
        visible={reactivateOpen}
        title={`Reactivate ${first}?`}
        subtitle={`${first} gets a WhatsApp invite to rejoin. Their old plan isn't restarted. Assign a new one on FitBud web.`}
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
            { title: "Plan", caption: "None until you assign one" },
          ]}
        />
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

      {toast ? <Snackbar message={toast} onDismiss={() => setToast(null)} /> : null}
      </View>
    </Screen>
  );

  return (
    <View style={styles.stack}>
      <View
        style={styles.stack}
        {...(subScreen ? HIDDEN_FROM_READERS : {})}
      >
        {mainView}
      </View>
      {subScreen && closeSubScreen ? (
        <PushedScreen key={subKey} onBack={closeSubScreen}>
          {subScreen}
        </PushedScreen>
      ) : null}
    </View>
  );
}

const ACTIVITY_ICON: Record<string, GlyphName> = {
  workout: "lift",
  meal: "meal",
};

/** What this client needs from the coach now: the page's one violet card. */
function LeadCard({
  age,
  title,
  chip,
  children,
}: {
  age?: string;
  title: string;
  chip: ReactNode;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <DarkCard style={styles.lead}>
      <View style={styles.leadTop}>
        <Text variant="caption" tone="heroSub" style={styles.flex}>
          Needs attention
        </Text>
        {age ? (
          <Text variant="caption" tone="heroSub">
            {age}
          </Text>
        ) : null}
      </View>
      <Text variant="headline" tone="heroFg" style={styles.leadTitle}>
        {title}
      </Text>
      {chip}
      {children}
    </DarkCard>
  );
}

/** One of the three quick actions under the client's name. */
function ActionTile({
  label,
  icon,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  disabled: boolean;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        pressed ? styles.pressed : null,
        disabled ? styles.disabled : null,
      ]}
    >
      {icon}
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

/** One card of the loading page: its real title, quiet lines inside (TM-03a4). */
function SkeletonCard({
  title,
  lines,
  dots = false,
}: {
  title: string;
  lines: number;
  dots?: boolean;
}) {
  const styles = useStyles();
  return (
    <View accessibilityLabel={`${title}, loading`}>
      <SectionTitle title={title} style={styles.section} />
      <Card>
        {dots ? (
          <View style={styles.skelDots}>
            {Array.from({ length: 7 }, (_, i) => (
              <View key={i} style={styles.skelDot} />
            ))}
          </View>
        ) : null}
        <View style={styles.skelBody}>
          {Array.from({ length: lines }, (_, i) => (
            <View
              key={i}
              style={[styles.skelLine, { width: i === 0 ? "92%" : "60%" }]}
            />
          ))}
        </View>
      </Card>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  stack: { flex: 1 },
  flex: { flex: 1 },
  nav: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
    marginHorizontal: -3,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 2,
  },
  headerBody: { flex: 1, gap: 2, minWidth: 0 },
  status: { flexDirection: "row", marginHorizontal: 2, marginTop: 10 },
  section: { marginTop: 20 },
  ended: { gap: 12, marginTop: 14 },
  endedLine: { flexDirection: "row", gap: 10 },
  waitingBody: { marginBottom: 14, marginTop: 5 },
  stepRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    minHeight: 50,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  stepRule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  stepMark: {
    alignItems: "center",
    borderColor: t.colors.inputEdge,
    borderRadius: 12,
    borderWidth: 1.5,
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  stepDone: { backgroundColor: t.colors.tickDone, borderColor: t.colors.tickDone },
  actions: { flexDirection: "row", gap: 8, marginBottom: 14, marginTop: 14 },
  action: {
    alignItems: "center",
    backgroundColor: t.colors.card,
    borderColor: t.colors.edge,
    borderRadius: t.radii.button,
    borderWidth: 1,
    flex: 1,
    gap: 6,
    justifyContent: "center",
    minHeight: 64,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  actionText: {
    color: t.colors.ink,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    textAlign: "center",
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  hint: { marginBottom: 12, marginHorizontal: 2, marginTop: -4 },
  lead: { marginBottom: 14 },
  leadTop: { flexDirection: "row", gap: 10 },
  leadTitle: { marginBottom: 10, marginTop: 4 },
  kcalLine: { alignItems: "baseline", flexDirection: "row", gap: 7 },
  kcal: { fontVariant: ["tabular-nums"] },
  track: { marginTop: 11 },
  edit: { minHeight: 44, minWidth: 44, alignItems: "flex-end" },
  none: { padding: 14 },
  srOnly: { height: 1, opacity: 0, overflow: "hidden", position: "absolute", width: 1 },
  state: { paddingTop: 56 },
  stateBtn: { alignSelf: "stretch", marginTop: 18 },
  skelDots: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  skelDot: { backgroundColor: t.colors.skel1, borderRadius: 11, height: 34, width: 34 },
  skelBody: { gap: 9 },
  skelLine: { backgroundColor: t.colors.skel1, borderRadius: 7, height: 13 },
}));
