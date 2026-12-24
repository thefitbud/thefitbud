import { useCallback, useEffect, useMemo, useState, type ComponentProps } from "react";
import { Platform, ScrollView, TextInput, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { Text } from "../components/Text";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  Checkin,
  CoachingRelationship,
  Measurement,
  MeasurementType,
  ProgressSummary,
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
import { SegmentedControl } from "../components/SegmentedControl";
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
import { reportError } from "../lib/reportError";
import { isNetworkFailure } from "./checkinAnswers";
import {
  cacheKey as weekCacheKey,
  getCached,
  messageFromSyncResults,
  setCached,
  subscribe,
} from "./dataCache";
import { CoachLogBadge } from "./coach-log/CoachLogBadge";
const BODY_TYPES: MeasurementType[] = [
  "body_weight_kg",
  "waist_cm",
  "hip_cm",
  "chest_cm",
];

const PROGRESS_CACHE_PREFIX = "progress";
const CHECKINS_CACHE_PREFIX = "progress-checkins";

function progressCacheKey(relationshipId: string): string {
  return `${PROGRESS_CACHE_PREFIX}:${relationshipId}`;
}

function checkinsCacheKey(relationshipId: string): string {
  return `${CHECKINS_CACHE_PREFIX}:${relationshipId}`;
}

function civilFromObservedAt(iso: string, timeZone: string): string {
  return localDateInTimezone(timeZone, new Date(iso));
}

function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatDeltaKg(delta: number): string {
  const abs = formatKg(Math.abs(delta));
  if (delta > 0) return `+${abs} kg`;
  if (delta < 0) return `−${abs} kg`;
  return "0 kg";
}

function formatDeltaCm(delta: number): string {
  const abs = formatKg(Math.abs(delta));
  if (delta > 0) return `+${abs} cm`;
  if (delta < 0) return `−${abs} cm`;
  return "0 cm";
}

function coachFirstName(relationship: CoachingRelationship): string {
  const raw = relationship.trainerDisplayName?.trim();
  if (!raw) return "your coach";
  return raw.split(/\s+/)[0] ?? raw;
}

function latestOfType(
  measurements: Measurement[],
  type: MeasurementType,
): Measurement | null {
  const rows = measurements
    .filter((m) => m.type === type)
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  return rows[0] ?? null;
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

/**
 * One point per civil day: the last reading of the day wins. Two weigh-ins on
 * one day would otherwise draw two dots on one date and collide as React keys.
 */
export function weightSeriesLast12Weeks(
  measurements: Measurement[],
  timeZone: string,
  type: MeasurementType = "body_weight_kg",
): Array<{ date: string; value: number }> {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 84);
  const cutoffIso = cutoff.toISOString();
  return measurements
    .filter(
      (m) => m.type === type && m.observedAt >= cutoffIso,
    )
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
    .reduce<Array<{ date: string; value: number }>>((days, m) => {
      const date = civilFromObservedAt(m.observedAt, timeZone);
      const last = days[days.length - 1];
      if (last && last.date === date) last.value = m.value;
      else days.push({ date, value: m.value });
      return days;
    }, []);
}

/**
 * Left edge of the start-marker pill: centred on the marker, then clamped so
 * the pill stays inside [0, chartWidth - pillWidth]. Before the pill has been
 * measured (pillWidth 0) it is only kept off the left edge.
 */
export function clampMarkerLeft(
  markerX: number,
  pillWidth: number,
  chartWidth: number,
): number {
  const centred = markerX - pillWidth / 2;
  const max = Math.max(0, chartWidth - pillWidth);
  return Math.min(Math.max(0, centred), max);
}

/** SVG text does not inherit the app's font on web. */
const CHART_FONT = Platform.OS === "web" ? "Inter, system-ui, sans-serif" : undefined;

const CHART_PAD_LEFT = 8;
const CHART_LABEL_CHAR = 6.4;
const CHART_LABEL_GAP = 10;

/** "77", "76.5": one decimal at most, no trailing ".0" (never rounds 76.5 to 77). */
export function formatChartTick(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * The plot's horizontal box inside a measured container. The right gutter is
 * sized from the widest y label so the labels sit inside the SVG at any
 * width (320 to 430 pt) and are never clipped.
 */
export function weightChartBox(width: number, labels: string[]) {
  const widest = Math.max(1, ...labels.map((l) => l.length));
  const padRight = Math.ceil(widest * CHART_LABEL_CHAR) + CHART_LABEL_GAP;
  const padLeft = CHART_PAD_LEFT;
  const labelX = width - 2;
  return {
    padLeft,
    padRight,
    plotWidth: Math.max(1, width - padLeft - padRight),
    labelX,
    /** Left edge of the widest label's text. */
    labelLeft: labelX - Math.ceil(widest * CHART_LABEL_CHAR),
    plotRight: width - padRight,
  };
}

const RANGES = [
  { id: "2w", label: "2W", days: 14 },
  { id: "1m", label: "1M", days: 31 },
  { id: "3m", label: "3M", days: 84 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

/** The points from the last `days` days before today. */
function withinDays<T extends { date: string }>(points: T[], today: string, days: number): T[] {
  const from = addDays(today, -days);
  return points.filter((p) => p.date >= from);
}

/** One measurement over the chosen range: dashed guides, soft area, last point marked. */
function TrendChart({
  series,
  label,
  startedAt,
  coachName,
  timeZone,
}: {
  series: Array<{ date: string; value: number }>;
  /** "Weight trend" */
  label: string;
  startedAt: string;
  coachName: string;
  timeZone: string;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const [pillWidth, setPillWidth] = useState(0);
  const [measured, setMeasured] = useState(0);
  // Until the first layout pass, draw at a typical phone width; it is replaced
  // by the measured width straight away.
  const width = measured > 0 ? measured : 329;
  const height = 128;
  const chartBottom = 116;
  const chartTop = 14;

  if (series.length < 2) {
    return (
      <View style={[styles.chartEmpty, { height }]}>
        <Text variant="caption">Log another entry to see a trend.</Text>
      </View>
    );
  }

  const values = series.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const tickValues = max === min ? [max] : [max, (max + min) / 2, min];
  const box = weightChartBox(width, tickValues.map(formatChartTick));
  const { padLeft, plotWidth } = box;
  const yOf = (value: number) =>
    chartBottom - 14 - ((value - min) / range) * (chartBottom - 14 - chartTop);

  const points = series.map((p, i) => ({
    x: padLeft + (i / (series.length - 1)) * plotWidth,
    y: yOf(p.value),
    ...p,
  }));
  const last = points[points.length - 1]!;
  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${last.x.toFixed(1)},${chartBottom} L${points[0]!.x.toFixed(1)},${chartBottom} Z`;

  // The day coaching started, only when it falls inside the range shown.
  const startCivil = civilFromObservedAt(startedAt, timeZone);
  const marker =
    startCivil > points[0]!.date && startCivil <= last.date
      ? points.find((p) => p.date >= startCivil)
      : undefined;
  // With many entries only the ends are marked, so the line stays readable.
  const dots = points.length <= 12 ? points : [points[0]!, last];

  return (
    <View
      style={styles.chartWrap}
      onLayout={(e) => setMeasured(Math.floor(e.nativeEvent.layout.width))}
    >
      {marker ? (
        <View
          style={[styles.chartMarker, { left: clampMarkerLeft(marker.x, pillWidth, width) }]}
          onLayout={(e) => setPillWidth(e.nativeEvent.layout.width)}
          accessibilityLabel={`Started with ${coachName}`}
        >
          <Text style={styles.chartMarkerText}>
            Started with {coachName} · {formatCivilDate(startCivil)}
          </Text>
        </View>
      ) : null}
      <Svg width={width} height={height} accessibilityLabel={label}>
        <Defs>
          <LinearGradient id="trendArea" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={theme.colors.brandTint2} />
            <Stop offset="1" stopColor={theme.colors.card} />
          </LinearGradient>
        </Defs>
        {tickValues.map((value) => (
          <Line
            key={`grid-${value}`}
            x1={padLeft}
            x2={box.plotRight}
            y1={yOf(value)}
            y2={yOf(value)}
            stroke={theme.colors.line2}
            strokeDasharray="3 5"
          />
        ))}
        <Path d={areaPath} fill="url(#trendArea)" />
        {marker ? (
          <Line
            x1={marker.x}
            x2={marker.x}
            y1={chartTop - 4}
            y2={chartBottom}
            stroke={theme.colors.track}
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
        ) : null}
        <Path
          d={linePath}
          fill="none"
          stroke={theme.colors.brand}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {dots.map((p) => (
          <Circle
            key={`pt-${p.date}`}
            cx={p.x}
            cy={p.y}
            r={p === last ? 6 : 4.5}
            fill={p === last ? theme.colors.coral : theme.colors.brand}
            stroke={theme.colors.card}
            strokeWidth={2}
          />
        ))}
        {tickValues.map((value) => (
          <SvgText
            key={`lbl-${value}`}
            x={box.labelX}
            y={yOf(value) + 4}
            fontSize={11}
            fontFamily={CHART_FONT}
            fill={theme.colors.ink3}
            fontWeight="500"
            textAnchor="end"
          >
            {formatChartTick(value)}
          </SvgText>
        ))}
      </Svg>
      <View style={styles.chartEnds}>
        <Text variant="caption">{shortDate(points[0]!.date)}</Text>
        <Text variant="caption">{shortDate(last.date)}</Text>
      </View>
    </View>
  );
}

/** "10 Dec": the chart's two ends. */
function shortDate(date: string): string {
  return formatCivilDate(date).split(" ").slice(1).join(" ");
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
  /** The measurement on the chart, and how far back it goes. */
  const [metric, setMetric] = useState<MeasurementType>("body_weight_kg");
  const [pickedRange, setPickedRange] = useState<RangeId | null>(null);
  const [entriesOpen, setEntriesOpen] = useState(false);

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
      setCached(checkinsKey, rows);
    } catch (err) {
      reportError("ProgressTab.loadCheckins", err);
      const cached = getCached<Checkin[]>(checkinsKey);
      if (cached) setCheckins(cached);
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
  const latest = latestOfType(measurements, metric);
  const series = useMemo(
    () => weightSeriesLast12Weeks(measurements, timeZone, metric),
    [measurements, metric, timeZone],
  );
  // A month by default; a wider range when a month holds too little to draw.
  const range: RangeId =
    pickedRange ?? (withinDays(series, today, 31).length >= 2 ? "1m" : "3m");
  const shown = withinDays(series, today, RANGES.find((r) => r.id === range)!.days);

  const empty =
    !loading &&
    measurements.length === 0 &&
    (summary?.entries.length ?? 0) === 0 &&
    media.length === 0;

  const unit = metric === "body_weight_kg" ? "kg" : "cm";
  const change =
    shown.length >= 2
      ? {
          text:
            unit === "kg"
              ? formatDeltaKg(shown[shown.length - 1]!.value - shown[0]!.value)
              : formatDeltaCm(shown[shown.length - 1]!.value - shown[0]!.value),
          since: formatCivilDate(shown[0]!.date),
        }
      : null;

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

  // Weight and waist always; hip and chest once there is an entry for them.
  const metrics = BODY_TYPES.filter(
    (type) =>
      type === "body_weight_kg" ||
      type === "waist_cm" ||
      latestOfType(measurements, type) != null,
  );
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

  const measurementLabel = (type: MeasurementType) =>
    type === "body_weight_kg"
      ? "Weight"
      : type === "waist_cm"
      ? "Waist"
      : type === "hip_cm"
        ? "Hip"
        : type === "chest_cm"
          ? "Chest"
          : "Measurement";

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
      }}
    >
      <View style={styles.stack}>
        {error ? <ErrorBanner message={error} /> : null}
        {offline ? (
          <Text variant="caption">Saved on phone · showing last sync</Text>
        ) : null}

        {loading && !summary ? (
          <Card style={styles.chartCard}>
            <Text style={styles.srOnly} accessibilityLabel="Loading progress">
              Loading progress…
            </Text>
            <View style={[styles.bone, styles.boneSeg]} />
            <View style={[styles.bone, styles.boneValue]} />
            <View style={[styles.bone, styles.boneChart]} />
          </Card>
        ) : empty ? (
          <Card style={styles.emptyCard}>
            <IconTile icon="chart" />
            <Text variant="headline" style={styles.center} accessibilityRole="header">
              Your progress will show here. Start with your weight today.
            </Text>
            <Button
              label="Log weight"
              onPress={() => openLog("body_weight_kg")}
              style={styles.emptyBtn}
            />
          </Card>
        ) : (
          <>
            <Card style={styles.chartCard}>
              <SegmentedControl
                options={metrics.map((type) => ({ id: type, label: measurementLabel(type) }))}
                value={metric}
                onChange={(next) => {
                  setMetric(next);
                  setPickedRange(null);
                }}
              />
              <View style={styles.valueRow}>
                <Text variant="numberXl">
                  {latest ? formatKg(latest.value) : "—"}
                  {latest ? <Text variant="body">{` ${unit}`}</Text> : null}
                </Text>
                <View style={styles.rangeSeg}>
                  <SegmentedControl
                    options={RANGES.map(({ id, label }) => ({ id, label }))}
                    value={range}
                    onChange={setPickedRange}
                  />
                </View>
              </View>
              {latest ? (
                <CoachLogBadge
                  loggedByRole={latest.loggedByRole}
                  lastEditedByRole={latest.lastEditedByRole}
                  editedAt={latest.updatedAt}
                  timeZone={timeZone}
                />
              ) : null}
              <TrendChart
                series={shown}
                label={`${measurementLabel(metric)} trend`}
                startedAt={relationship.startedAt}
                coachName={coach}
                timeZone={timeZone}
              />
              <View style={styles.changeRow}>
                <Text variant="bodyStrong" style={styles.flex}>
                  {change ? change.text : latest ? "First entry logged" : "Nothing logged yet"}
                  {change ? (
                    <Text variant="caption">{` since ${change.since}`}</Text>
                  ) : null}
                </Text>
                {latest ? (
                  <LinkButton label="View entries" onPress={() => setEntriesOpen(true)} />
                ) : null}
              </View>
            </Card>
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
          </>
        )}

        {weekState.status === "loaded" ? (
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
                Check-ins appear here after you submit.
              </Text>
            )}
          </Card>
        </View>

        {training.items.length > 0 ? (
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

      <BottomSheet
        visible={entriesOpen}
        title={`${measurementLabel(metric)} entries`}
        onDismiss={() => setEntriesOpen(false)}
      >
        <ScrollView style={styles.entries}>
          {[...series].reverse().map((entry, index) => (
            <View key={entry.date} style={[styles.entry, index > 0 ? styles.entryRule : null]}>
              <Text variant="body">{formatCivilDate(entry.date)}</Text>
              <Text variant="bodyStrong">{`${formatKg(entry.value)} ${unit}`}</Text>
            </View>
          ))}
        </ScrollView>
      </BottomSheet>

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

/** This week's sessions, from the same read the Workout tab makes. */
function useWeekTraining(relationshipId: string, today: string) {
  const { api } = useAuth();
  const start = startOfWeekMonday(today);
  const end = addDays(start, 7);
  const key = weekCacheKey("workouts", relationshipId, start, end);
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
  stack: { gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  srOnly: { height: 1, overflow: "hidden", position: "absolute", width: 1 },
  chartCard: { gap: 12 },
  valueRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rangeSeg: { width: 138 },
  chartWrap: { position: "relative" },
  chartMarker: {
    backgroundColor: t.colors.brandTint,
    borderRadius: t.radii.tag,
    paddingHorizontal: 8,
    paddingVertical: 3,
    position: "absolute",
    top: -8,
    zIndex: 1,
  },
  chartMarkerText: {
    color: t.colors.brandInk,
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 15,
  },
  chartEmpty: { alignItems: "center", justifyContent: "center" },
  chartEnds: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  changeRow: {
    alignItems: "center",
    borderTopColor: t.colors.line,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingTop: 12,
  },
  pair: { flexDirection: "row", gap: 10 },
  emptyCard: { alignItems: "center", gap: 12, paddingVertical: 32 },
  emptyBtn: { alignSelf: "stretch", marginTop: 4 },
  emptyRow: { padding: 16 },
  entries: { maxHeight: 380 },
  entry: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 48,
  },
  entryRule: { borderTopColor: t.colors.line, borderTopWidth: 1 },
  bone: { backgroundColor: t.colors.fill, borderRadius: 8 },
  boneSeg: { borderRadius: t.radii.segment, height: 44 },
  boneValue: { height: 32, width: 110 },
  boneChart: { height: 120 },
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
