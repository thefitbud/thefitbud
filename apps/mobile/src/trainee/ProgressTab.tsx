import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { TextInput, View } from "react-native";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  Checkin,
  CoachingRelationship,
  MeasurementType,
  ProgressSummary,
  StepsDaysResponse,
  StrengthReadModel,
  WorkoutAssignment,
} from "@fitbud/contracts";
import { formatCivilDate, formatClockTime } from "@fitbud/core";
import { weekRangeLabel } from "@fitbud/ui-mobile";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import { inputSelectionProps } from "../components/Field";
import { BellButton } from "../components/BellButton";
import { BottomSheet } from "../components/BottomSheet";
import { ErrorBanner } from "../components/ErrorBanner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Glyph } from "../components/Glyph";
import { IconTile } from "../components/IconTile";
import { LinkButton } from "../components/LinkButton";
import { ListRow } from "../components/ListRow";
import { Mast, SectionTitle } from "../components/Mast";
import { ConsistencyCard } from "../components/progress/ConsistencyCard";
import { ExerciseProgressSheet } from "../components/progress/ExerciseProgressSheet";
import { StepsChartCard } from "../components/progress/StepsChartCard";
import { STEPS_CHART_DAYS } from "../components/progress/stepsChartModel";
import { exercisesLoggedText, hasConsistency } from "../components/progress/strengthModel";
import { WeekCard } from "./today/WeekCard";
import { scheduledAssignments } from "./scheduledAssignments";
import { useTraineeWeek } from "./useTraineeDayCache";
import { isWorkoutDone } from "./workoutHeroState";
import { stage1Api } from "../lib/stage1Api";
import { Screen } from "../components/Screen";
import { createIdempotencyKey } from "../lib/idempotency";
import { addDays, localDateInTimezone, startOfWeekMonday } from "../lib/dates";
import type { TraineeOverlayOpener } from "../navigation/TraineeOverlay";
import { enqueueAndPush } from "../sync/actions";
import { useSyncEngine } from "../sync/SyncProvider";
import { outcomeCopy, } from "./CheckinScreen";
import { cleanMeasureInput } from "./checkin/MeasureRow";
import { useStepsSyncStatus } from "../lib/health";
import { reportError } from "../lib/reportError";
import { isNetworkFailure } from "./checkinAnswers";
import {
  cacheGeneration,
  cacheKey as dataCacheKey,
  getCached,
  messageFromSyncResults,
  setCached,
  subscribe,
} from "./dataCache";
import { CoachLogBadge } from "./coach-log/CoachLogBadge";
import {
  MeasurementTrendCard,
  civilFromObservedAt,
  formatKg,
  latestOfType,
  measurementLabel,
} from "../components/MeasurementTrend";
import { Bone, useWaited } from "../motion/Bone";
import { Reveal } from "../motion/Reveal";

export {
  clampMarkerLeft,
  formatChartTick,
  weightChartBox,
  weightSeriesLast12Weeks,
} from "../components/MeasurementTrend";

const PROGRESS_CACHE_PREFIX = "progress";
const CHECKINS_CACHE_PREFIX = "progress-checkins";

function progressCacheKey(relationshipId: string): string {
  return `${PROGRESS_CACHE_PREFIX}:${relationshipId}`;
}

function checkinsCacheKey(relationshipId: string): string {
  return `${CHECKINS_CACHE_PREFIX}:${relationshipId}`;
}

function coachFirstName(relationship: CoachingRelationship): string {
  const raw = relationship.trainerDisplayName?.trim();
  if (!raw) return "your coach";
  return raw.split(/\s+/)[0] ?? raw;
}

export type MeasurementCheck =
  | { kind: "ok" }
  | { kind: "reject"; reason: string }
  | { kind: "confirm" };

const HARD_BOUNDS: Record<"kg" | "cm", { min: number; max: number }> = {
  kg: { min: 20, max: 300 },
  cm: { min: 10, max: 250 },
};

/**
 * D-MFX1-7. Hard bounds match `packages/core/src/checkin-keys.ts` (weight
 * 20-300 kg, measurements 10-250 cm) and are never storable. Inside them, a
 * value more than 10 or 15% (the larger) away from the last value of that type
 * needs a second Save; a first weigh-in outside 30-250 kg does too.
 */
export function checkMeasurementValue(
  type: MeasurementType,
  value: number,
  last: number | null,
): MeasurementCheck {
  const unit = type === "body_weight_kg" ? "kg" : "cm";
  const { min, max } = HARD_BOUNDS[unit];
  if (!Number.isFinite(value) || value <= 0) {
    return { kind: "reject", reason: "Enter a valid measurement." };
  }
  if (value < min || value > max) {
    return {
      kind: "reject",
      reason: `Enter a value between ${min} and ${max} ${unit}.`,
    };
  }
  if (last != null) {
    if (Math.abs(value - last) > Math.max(10, last * 0.15)) {
      return { kind: "confirm" };
    }
  } else if (type === "body_weight_kg" && (value < 30 || value > 250)) {
    return { kind: "confirm" };
  }
  return { kind: "ok" };
}

export function ProgressTab(props: ComponentProps<typeof ProgressTabInner>) {
  return (
    <ThemeScope scheme="system">
      <ProgressTabInner {...props} />
    </ThemeScope>
  );
}

function ProgressTabInner({
  relationship,
  unreadNotifications = 0,
  onOpenOverlay,
  onOpenCheckin,
  onOpenWorkoutDay,
  active,
}: {
  relationship: CoachingRelationship;
  unreadNotifications?: number;
  onOpenOverlay?: TraineeOverlayOpener;
  onOpenCheckin?: (checkin: Checkin) => void;
  /** Opens a day on the Workout tab, from the training log. */
  onOpenWorkoutDay?: (localDate: string) => void;
  /** False while Progress is a kept tab off screen (Z14-2). */
  active?: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const { api, me, refreshSession } = useAuth();
  const timeZone = me?.timezone ?? "UTC";
  const sync = useSyncEngine();
  const cacheKey = progressCacheKey(relationship.id);
  const checkinsKey = checkinsCacheKey(relationship.id);
  const coach = coachFirstName(relationship);

  const today = localDateInTimezone(timeZone);
  const s1 = stage1Api(api);
  const { weekState, refresh: refreshWeek } = useTraineeWeek({
    relationshipId: relationship.id,
    selectedDate: today,
    getMeWeek: (start) => s1.getMeWeek(start),
    where: "ProgressTab.getMeWeek",
    active,
  });
  const training = useWeekTraining(relationship.id, today);
  /** Ended coaching is read-only: history stays, nothing new is logged. */
  const ended = relationship.status === "ended";
  const strength = useKeptRead<StrengthReadModel>({
    cacheKey: dataCacheKey("day", "strength", relationship.id),
    enabled: true,
    again: today,
    where: "ProgressTab.strength",
    read: () => api.getStrength(relationship.id, { range: "12w" }),
  });
  const { syncedAt } = useStepsSyncStatus();
  const stepsFrom = addDays(today, 1 - STEPS_CHART_DAYS);
  const steps = useKeptRead<StepsDaysResponse>({
    cacheKey: dataCacheKey("day", "steps", relationship.id),
    enabled: !ended && active !== false,
    // Also after each phone sync, which may have saved some of these days.
    again: `${today} ${syncedAt ?? ""}`,
    where: "ProgressTab.stepsDays",
    read: () => api.getStepsDays(stepsFrom, today),
  });
  const weeks = strength.data?.workoutsPerWeek ?? [];
  const lifts = strength.data?.exercises ?? [];
  const [liftsOpen, setLiftsOpen] = useState(false);
  const stepsRead = ended ? null : steps.data;
  const savedSteps = (stepsRead?.days ?? []).filter(
    (day) => day.localDate >= stepsFrom && day.localDate <= today,
  );
  const openSteps = onOpenOverlay
    ? () => onOpenOverlay({ screen: "steps_settings", from: "Progress" })
    : undefined;
  /** The measurement on the chart. */
  const [metric, setMetric] = useState<MeasurementType>("body_weight_kg");

  const [summary, setSummary] = useState<ProgressSummary | null>(
    () => getCached<ProgressSummary>(cacheKey) ?? null,
  );
  const [checkins, setCheckins] = useState<Checkin[]>(
    () => getCached<Checkin[]>(checkinsKey) ?? [],
  );
  const [loading, setLoading] = useState(!summary);
  const [refreshing, setRefreshing] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  /** The check-in list was never answered, so it can't claim there are none. */
  const [checkinsFailed, setCheckinsFailed] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [logType, setLogType] = useState<MeasurementType>("body_weight_kg");
  /** What the trainee has typed on the keypad (TR-13c). */
  const [logText, setLogText] = useState("");
  const [confirmOdd, setConfirmOdd] = useState<number | null>(null);
  const [logProblem, setLogProblem] = useState<string | null>(null);

  /**
   * D-MFX1-6: a server payload that does not yet hold a logged-but-unsent
   * measurement must not drop it. Rows still in the outbox are merged in.
   */
  const withUnsentMeasurements = useCallback(
    async (fetched: ProgressSummary): Promise<ProgressSummary> => {
      try {
        const outbox = await sync.store.listOutbox();
        const unsent = new Set(
          outbox
            .filter((e) => e.operation === "measurement.create")
            .map((e) => e.recordId),
        );
        if (unsent.size === 0) return fetched;
        const have = new Set(fetched.measurements.map((m) => m.id));
        const local = await sync.store.listLocal("measurement");
        const extra = local
          .filter(
            (row) =>
              !row.tombstone &&
              row.payloadJson &&
              unsent.has(row.recordId) &&
              !have.has(row.recordId),
          )
          .map(
            (row) =>
              JSON.parse(row.payloadJson!) as ProgressSummary["measurements"][number],
          );
        if (extra.length === 0) return fetched;
        return { ...fetched, measurements: [...extra, ...fetched.measurements] };
      } catch (err) {
        reportError("ProgressTab.withUnsentMeasurements", err);
        return fetched;
      }
    },
    [sync],
  );

  const load = useCallback(
    async (opts?: { soft?: boolean }) => {
      if (!opts?.soft) setLoading(true);
      setError(null);
      try {
        const fetched = await api.getProgressSummary(relationship.id);
        const result = await withUnsentMeasurements(fetched);
        setSummary(result);
        setCached(cacheKey, result);
        setOffline(false);
      } catch (err) {
        reportError("ProgressTab.load", err);
        // Offline is only claimed for a request that never got an answer.
        setOffline(err instanceof ApiClientError ? false : isNetworkFailure(err));
        const cached = getCached<ProgressSummary>(cacheKey);
        if (cached) {
          setSummary(cached);
        } else {
          const local = await sync.store.listLocal("measurement");
          if (local.length > 0) {
            const measurements = local
              .filter((row) => !row.tombstone && row.payloadJson)
              .map(
                (row) =>
                  JSON.parse(row.payloadJson!) as ProgressSummary["measurements"][number],
              );
            const fallback: ProgressSummary = {
              measurements,
              entries: [],
              media: [],
            };
            setSummary(fallback);
            setCached(cacheKey, fallback);
          } else {
            setError(
              userFacingMessage(err, {
                fallback: "Couldn't load your progress. Try again.",
              }),
            );
          }
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [api, cacheKey, relationship.id, sync, withUnsentMeasurements],
  );

  const loadCheckins = useCallback(async () => {
    try {
      const listed = await api.listCheckins(relationship.id);
      const rows = listed.items
        .filter((c) => c.status === "submitted" || c.status === "reviewed")
        .sort((a, b) => b.localDate.localeCompare(a.localDate))
        .slice(0, 5);
      setCheckins(rows);
      setCheckinsFailed(false);
      setCached(checkinsKey, rows);
    } catch (err) {
      reportError("ProgressTab.loadCheckins", err);
      const cached = getCached<Checkin[]>(checkinsKey);
      if (cached) setCheckins(cached);
      else setCheckinsFailed(true);
    }
  }, [api, checkinsKey, relationship.id]);

  useEffect(() => {
    void load();
    void loadCheckins();
  }, [load, loadCheckins]);

  useEffect(() => {
    return subscribe(cacheKey, () => {
      // Adopt what another writer stored. `load` itself calls `setCached`,
      // and `setCached` notifies this key, so calling `load` here made every
      // successful fetch start the next one (the loop CU24 removed on the
      // workout tab; BT15, D-W4-16).
      const next = getCached<ProgressSummary>(cacheKey);
      if (next) setSummary(next);
    });
  }, [cacheKey]);

  const measurements = summary?.measurements ?? [];
  const media = summary?.media ?? [];
  const latestWeight = latestOfType(measurements, "body_weight_kg");
  /** Nothing to show because the load failed, which is not the same as no data. */
  const failed = !loading && !summary;
  const empty =
    !loading &&
    measurements.length === 0 &&
    (summary?.entries.length ?? 0) === 0 &&
    media.length === 0;

  const lastWeighIn = latestWeight
    ? `Last weigh-in ${formatCivilDate(civilFromObservedAt(latestWeight.observedAt, timeZone), { includeWeekday: true })}`
    : "Weight, measurements and check-ins";

  function openLog(type: MeasurementType) {
    const last = latestOfType(measurements, type);
    const fallback =
      type === "body_weight_kg"
        ? (latestWeight?.value ?? 70)
        : (last?.value ?? 80);
    setLogType(type);
    setLogText(String(Math.round(fallback * 10) / 10));
    setConfirmOdd(null);
    setLogProblem(null);
    setLogOpen(true);
  }

  async function saveMeasurement(value: number) {
    const check = checkMeasurementValue(
      logType,
      value,
      latestOfType(measurements, logType)?.value ?? null,
    );
    if (check.kind === "reject") {
      setConfirmOdd(null);
      setLogProblem(check.reason);
      return;
    }
    setLogProblem(null);
    if (check.kind === "confirm" && confirmOdd !== value) {
      setConfirmOdd(value);
      return;
    }
    setActing(true);
    setError(null);
    setConfirmOdd(null);
    const measurementId = createIdempotencyKey();
    const unit = logType === "body_weight_kg" ? "kg" : "cm";
    const observedAt = new Date().toISOString();
    const row: ProgressSummary["measurements"][number] = {
      id: measurementId,
      coachingRelationshipId: relationship.id,
      traineeUserId: me?.userId ?? relationship.traineeUserId,
      type: logType,
      value,
      unit,
      observedAt,
      source: "trainee_entry",
      checkinId: null,
      mediaAssetId: null,
      recordVersion: 0,
      createdAt: observedAt,
      updatedAt: observedAt,
    };
    // D-MFX1-6: paint the new point and close the sheet before any I/O.
    const optimistic: ProgressSummary = {
      measurements: [row, ...(summary?.measurements ?? [])],
      entries: summary?.entries ?? [],
      media: summary?.media ?? [],
    };
    setSummary(optimistic);
    setCached(cacheKey, optimistic);
    setLogOpen(false);
    try {
      const { results } = await enqueueAndPush(sync, {
        mutationId: measurementId,
        idempotencyKey: measurementId,
        recordId: measurementId,
        operation: "measurement.create",
        payload: {
          coachingRelationshipId: relationship.id,
          id: measurementId,
          body: {
            id: measurementId,
            type: logType,
            value,
            unit,
            observedAt,
          },
        },
        localPayload: row,
      });
      const syncMsg = messageFromSyncResults(results);
      if (syncMsg) {
        setError(syncMsg);
      }
      await load({ soft: true });
      await sync.pullAndApply().catch(() => undefined);
    } catch (err) {
      reportError("ProgressTab.saveMeasurement", err);
      // The enqueue failed before anything was stored: take the point back off.
      const rolledBack: ProgressSummary = {
        ...optimistic,
        measurements: optimistic.measurements.filter((m) => m.id !== measurementId),
      };
      setSummary(rolledBack);
      setCached(cacheKey, rolledBack);
      if (err instanceof ApiClientError) {
        setError(userFacingMessage(err));
      } else if (isNetworkFailure(err)) {
        setOffline(true);
        setError("Saved on phone · will sync when online.");
      } else {
        setError("Couldn't save that. Try again.");
      }
      setLogOpen(false);
    } finally {
      setActing(false);
    }
  }

  /** The second button logs the measurement on the chart, or waist. */
  const otherMetric: MeasurementType = metric === "body_weight_kg" ? "waist_cm" : metric;

  const logUnit = logType === "body_weight_kg" ? "kg" : "cm";
  const lastLogged = (() => {
    const last = latestOfType(measurements, logType);
    return last
      ? {
          value: last.value,
          when: formatCivilDate(civilFromObservedAt(last.observedAt, timeZone), {
            includeWeekday: true,
          }),
        }
      : null;
  })();
  // The entry is stamped now (observedAt), so the date row is read-only.
  const logWhen = `Today, ${formatClockTime(new Date().toISOString(), timeZone)}`;
  const logTitle =
    logType === "body_weight_kg"
      ? "Log weight"
      : logType === "waist_cm"
        ? "Log waist"
        : logType === "hip_cm"
          ? "Log hip"
          : logType === "chest_cm"
            ? "Log chest"
            : "Log measurement";

  // Logging works offline, so it stays when the history can't be read.
  const waited = useWaited(loading && !summary);
  const weekWaited = useWaited(weekState.status === "loading");
  const logButtons = ended ? null : (
    <View style={styles.pair}>
      <Button
        variant="tint"
        label="Log weight"
        onPress={() => openLog("body_weight_kg")}
        style={styles.flex}
      />
      <Button
        variant="tint"
        label={`Log ${measurementLabel(otherMetric).toLowerCase()}`}
        onPress={() => openLog(otherMetric)}
        style={styles.flex}
      />
    </View>
  );

  return (
    <Screen
      v3
      chrome="app"
      title="Progress"
      mast={
        <Mast
          title="Progress"
          subtitle={lastWeighIn}
          actions={
            onOpenOverlay ? (
              <BellButton
                unread={unreadNotifications}
                onPress={() => onOpenOverlay({ screen: "notifications" })}
              />
            ) : null
          }
        />
      }
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void refreshSession?.();
        void load({ soft: true });
        void loadCheckins();
        void refreshWeek();
        void training.refresh();
        void strength.refresh();
        void steps.refresh();
      }}
    >
      <View style={styles.stack}>
        {error ? <ErrorBanner message={error} /> : null}
        {offline ? (
          <Text variant="caption">Saved on phone · showing last sync</Text>
        ) : null}

        {loading && !summary ? (
          <>
            <Card style={styles.chartCard}>
              <Text style={styles.srOnly} accessibilityLabel="Loading progress">
                Loading progress…
              </Text>
              <Bone style={[styles.bone, styles.boneSeg]} />
              <View style={styles.boneTop}>
                <Bone style={[styles.bone, styles.boneValue]} />
                <Bone style={[styles.bone, styles.boneRange]} />
              </View>
              <Bone style={[styles.bone, styles.boneChart]} />
              <Bone style={[styles.bone, styles.boneFoot]} />
            </Card>
            <View style={styles.pair}>
              <Bone style={[styles.bone, styles.boneButton]} />
              <Bone style={[styles.bone, styles.boneButton]} />
            </View>
          </>
        ) : failed ? (
          <>
            <Card style={styles.emptyCard}>
              <IconTile icon="chart" />
              <Text variant="headline" style={styles.center} accessibilityRole="header">
                Couldn&apos;t load your progress
              </Text>
              <Button
                label="Try again"
                variant="tint"
                onPress={() => {
                  void load();
                  void loadCheckins();
                }}
                style={styles.emptyBtn}
              />
            </Card>
            {logButtons}
          </>
        ) : empty ? (
          <Card style={styles.emptyCard}>
            <IconTile icon="chart" />
            <Text variant="headline" style={styles.center} accessibilityRole="header">
              {ended
                ? "No measurements were logged."
                : "Your progress will show here. Start with your weight today."}
            </Text>
            {ended ? null : (
              <Button
                label="Log weight"
                onPress={() => openLog("body_weight_kg")}
                style={styles.emptyBtn}
              />
            )}
          </Card>
        ) : (
          <Reveal play={waited} style={styles.stack}>
            <MeasurementTrendCard
              measurements={measurements}
              metric={metric}
              onMetricChange={setMetric}
              timeZone={timeZone}
              today={today}
              started={{ at: relationship.startedAt, label: `Started with ${coach}` }}
              badge={(entry) => (
                <CoachLogBadge
                  loggedByRole={entry.loggedByRole}
                  lastEditedByRole={entry.lastEditedByRole}
                  editedAt={entry.updatedAt}
                  timeZone={timeZone}
                />
              )}
            />
            {logButtons}
          </Reveal>
        )}

        {weekState.status === "loading" ? (
          <Card style={styles.boneWeek}>
            <Bone style={[styles.bone, styles.boneFoot]} />
            <Bone style={[styles.bone, styles.boneBar]} />
            <Bone style={[styles.bone, styles.boneBar]} />
          </Card>
        ) : null}
        {weekState.status === "loaded" ? (
          <Reveal play={weekWaited} index={1}>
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
          </Reveal>
        ) : null}

        {hasConsistency(weeks) ? (
          <ConsistencyCard weeks={weeks} today={today} showThisWeek={false} wrapDates />
        ) : null}
        {lifts.length > 0 ? (
          <Card flush>
            <ListRow
              title="Exercise progress"
              subtitle={exercisesLoggedText(lifts.length)}
              icon={(color) => <Glyph name="lift" size={18} color={color} />}
              onPress={() => setLiftsOpen(true)}
            />
          </Card>
        ) : null}

        {stepsRead && savedSteps.length > 0 ? (
          <StepsChartCard
            key={relationship.id}
            days={savedSteps}
            target={stepsRead.target}
            today={today}
            onOpenSteps={openSteps}
          />
        ) : stepsRead && openSteps ? (
          <Card flush>
            <ListRow
              title="Daily steps"
              subtitle="Nothing saved today"
              icon={(color) => <Glyph name="run" size={18} color={color} />}
              onPress={openSteps}
            />
          </Card>
        ) : null}

        <View>
          <SectionTitle
            title="Check-ins"
            right={
              checkins.length > 0 && onOpenCheckin ? (
                <LinkButton
                  arrow
                  label="See all"
                  accessibilityLabel="See all check-ins"
                  onPress={() => onOpenCheckin(checkins[0]!)}
                />
              ) : null
            }
          />
          <Card flush>
            {checkins.length > 0 ? (
              checkins.slice(0, 3).map((item, index) => {
                const weight = item.answers?.bodyWeightKg;
                const title = `${formatCivilDate(item.localDate, {
                  includeWeekday: true,
                })}${weight != null ? ` · ${formatKg(weight)} kg` : ""}`;
                const subtitle = item.review
                  ? item.review.notes
                    ? `${outcomeCopy(item.review.outcome, coach)} · reviewed`
                    : outcomeCopy(item.review.outcome, coach)
                  : item.status === "submitted"
                    ? `${coach} will review`
                    : "";
                return (
                  <ListRow
                    key={item.id}
                    divider={index > 0}
                    title={title}
                    subtitle={subtitle || undefined}
                    icon={(color) => (
                      <Glyph
                        name={item.review ? "check" : "calendar"}
                        size={18}
                        color={color}
                      />
                    )}
                    onPress={() => onOpenCheckin?.(item)}
                  />
                );
              })
            ) : (
              <Text variant="caption" style={styles.emptyRow}>
                {checkinsFailed
                  ? "Couldn\u2019t load check-ins. Pull down to try again."
                  : "Check-ins appear here after you submit."}
              </Text>
            )}
          </Card>
        </View>

        {training.items.length > 0 && !ended ? (
          <View>
            <SectionTitle title="Training log" right="This week" />
            <Card flush>
              {training.items.map((item, index) => (
                <ListRow
                  key={item.id}
                  divider={index > 0}
                  title={item.workoutDayName}
                  subtitle={`${formatCivilDate(item.localDate)} · ${trainingStatus(item, today)}`}
                  icon={(color) => <Glyph name="lift" size={18} color={color} />}
                  accessibilityLabel={`${item.workoutDayName}, ${formatCivilDate(item.localDate)}, ${trainingStatus(item, today)}`}
                  onPress={
                    onOpenWorkoutDay ? () => onOpenWorkoutDay(item.localDate) : undefined
                  }
                />
              ))}
            </Card>
          </View>
        ) : null}
      </View>

      <ExerciseProgressSheet
        visible={liftsOpen}
        exercises={lifts}
        onDismiss={() => setLiftsOpen(false)}
      />
      <BottomSheet
        visible={logOpen}
        title={logTitle}
        onDismiss={() => setLogOpen(false)}
      >
        <View style={styles.keypadValue}>
          <TextInput
            value={logText}
            onChangeText={(next) => {
              setLogText(cleanMeasureInput(next));
              setConfirmOdd(null);
            }}
            keyboardType="decimal-pad"
            inputMode="decimal"
            autoFocus
            selectTextOnFocus
            maxLength={6}
            accessibilityLabel={`${logTitle}, ${logUnit}`}
            placeholder="0"
            placeholderTextColor={theme.colors.ink4}
            {...inputSelectionProps(theme.colors)}
            style={styles.keypadInput}
          />
          <Text variant="headline" tone="ink3">
            {logUnit}
          </Text>
        </View>
        {lastLogged ? (
          <Text variant="subhead" tone="ink3" style={styles.keypadLast}>
            {`Last: ${formatKg(lastLogged.value)} ${logUnit} on ${lastLogged.when}`}
          </Text>
        ) : null}
        <View style={styles.dateRow} accessible accessibilityLabel={`Date, ${logWhen}`}>
          <Text variant="body">Date</Text>
          <Text variant="body" tone="ink3">
            {logWhen}
          </Text>
        </View>
        {logProblem ? (
          <Text style={styles.confirmOdd} accessibilityRole="alert">
            {logProblem}
          </Text>
        ) : null}
        {confirmOdd != null ? (
          <Text style={styles.confirmOdd}>
            {formatKg(confirmOdd)} {logUnit} looks unusual. Tap Save again to confirm.
          </Text>
        ) : null}
        <Button
          label={
            acting
              ? "Saving…"
              : logType === "body_weight_kg"
                ? "Save weight"
                : "Save"
          }
          disabled={acting || !(parseFloat(logText) > 0)}
          onPress={() => {
            void saveMeasurement(parseFloat(logText));
          }}
        />
        <Button
          label="Cancel"
          variant="text"
          onPress={() => setLogOpen(false)}
        />
      </BottomSheet>
    </Screen>
  );
}

/** A session's place in the training log, in words. */
function trainingStatus(item: WorkoutAssignment, today: string): string {
  if (isWorkoutDone(item)) return "Completed";
  if (item.status === "skipped") return "Skipped";
  const execution = item.execution?.status;
  if (execution === "started" || execution === "paused") return "In progress";
  return item.localDate < today ? "Missed" : "Planned";
}

/**
 * One read behind a section that is left out until it has an answer. The last
 * answer stays while a new one loads or when that one fails, and belongs to
 * its `cacheKey`: another relationship never sees it. Read again on `refresh`,
 * when `again` changes and when `enabled` turns on. (A tab shown again after
 * 30 s is mounted afresh by the shell, so it reads again by itself.)
 */
function useKeptRead<T>({
  cacheKey,
  enabled,
  again,
  where,
  read,
}: {
  cacheKey: string;
  enabled: boolean;
  again: string;
  /** Name in the error report. */
  where: string;
  read: () => Promise<T>;
}) {
  const [kept, setKept] = useState<{ cacheKey: string; data: T } | null>(null);
  const latest = useRef(read);
  latest.current = read;
  const started = useRef(0);
  const answered = useRef(0);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const run = ++started.current;
    const generation = cacheGeneration(cacheKey);
    try {
      const data = await latest.current();
      // A slower, older read never replaces a newer answer.
      if (run < answered.current) return;
      answered.current = run;
      setCached(cacheKey, data, { generation });
      setKept({ cacheKey, data });
    } catch (err) {
      reportError(where, err);
    }
  }, [cacheKey, enabled, where]);
  useEffect(() => {
    void refresh();
  }, [refresh, again]);
  const data =
    kept?.cacheKey === cacheKey ? kept.data : (getCached<T>(cacheKey) ?? null);
  return { data, refresh };
}

/** This week's sessions, from the same read the Workout tab makes. */
function useWeekTraining(relationshipId: string, today: string) {
  const { api } = useAuth();
  const start = startOfWeekMonday(today);
  const end = addDays(start, 7);
  const key = dataCacheKey("workouts", relationshipId, start, end);
  const [items, setItems] = useState<WorkoutAssignment[]>(
    () => getCached<WorkoutAssignment[]>(key) ?? [],
  );
  const refresh = useCallback(async () => {
    try {
      const listed = await api.listWorkoutAssignments(relationshipId, {
        fromDate: start,
        toDate: end,
      });
      setItems(
        scheduledAssignments(listed.items)
          .filter((item) => item.localDate < end)
          .sort((a, b) => a.localDate.localeCompare(b.localDate)),
      );
    } catch (err) {
      // The log is a shortcut to days the Workout tab owns: without an answer
      // the section stays as it was, and Workout says what went wrong.
      reportError("ProgressTab.weekTraining", err);
    }
  }, [api, end, relationshipId, start]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { items, refresh };
}

const useStyles = createThemedStyles((t) => ({
  stack: { gap: t.layout.block },
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  srOnly: { height: 1, overflow: "hidden", position: "absolute", width: 1 },
  chartCard: { gap: 12 },
  pair: { flexDirection: "row", gap: t.layout.pair },
  emptyCard: { alignItems: "center", gap: 12, paddingVertical: 32 },
  emptyBtn: { alignSelf: "stretch", marginTop: 4 },
  emptyRow: { padding: t.layout.tileInset },
  bone: { backgroundColor: t.colors.skel1, borderRadius: 8 },
  boneSeg: { borderRadius: t.radii.segment, height: 44 },
  boneTop: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  boneValue: { height: 30, width: 104 },
  boneRange: { borderRadius: t.radii.segment, height: 44, width: 138 },
  boneChart: { borderRadius: 12, height: 146 },
  boneFoot: { height: 13, marginBottom: 12, marginTop: 19, width: 128 },
  boneButton: { borderRadius: t.radii.button, flex: 1, height: 46 },
  boneWeek: { gap: 26, minHeight: 154 },
  boneBar: { height: 6 },
  keypadValue: {
    alignItems: "baseline",
    backgroundColor: t.colors.input,
    borderColor: t.colors.inputEdge,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginBottom: 12,
    paddingVertical: 10,
  },
  keypadInput: {
    color: t.colors.ink,
    fontSize: 44,
    fontWeight: "700",
    minWidth: 120,
    padding: 0,
    textAlign: "center",
    ...({ fontVariant: ["tabular-nums"] } as object),
  },
  keypadLast: { marginBottom: 12, textAlign: "center" },
  dateRow: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
    minHeight: 48,
  },
  confirmOdd: { color: t.colors.ink2, fontSize: 13, lineHeight: 18, marginBottom: 10 },
}));
