import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type {
  ProgressEntry,
  ProgressMetricKey,
  StrengthReadModel,
} from "@fitbud/contracts";
import { ChartLine, Lock, Plus } from "lucide-react";
import {
  formatCivilDate,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import { EmptyState, ErrorState, OfflineBanner } from "../components/ui";
import { isWorkspaceReadOnly } from "../hooks/useWorkspaceReadOnly";
import { apiClient } from "../lib/api";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import { todayInTimezone } from "../components/activity/activityUtils";
import type { WorkspaceOutletContext } from "./workspaceContext";
import {
  ALL_METRIC_KEYS,
  BODY_KEYS,
  RATING_KEYS,
  type MetricGroup,
} from "./progress/metricKeys";
import {
  MetricRail,
  hasPoints,
  type RailView,
  type WorkoutsRow,
  type WorkoutsSummary,
} from "./progress/MetricRail";
import { ComparePanel } from "./progress/ComparePanel";
import { CompareControl } from "./progress/CompareControl";
import { MultiSeriesPanel } from "./progress/MultiSeriesPanel";
import { PhotosPanel, groupPhotoDates } from "./progress/PhotosPanel";
import type { WorkoutsKpi } from "./progress/KpiRow";
import { PanelSkeleton, ProgressSkeleton } from "./progress/ProgressSkeleton";
import { RangeControl } from "./progress/RangeControl";
import { rangeScopeLabel } from "./progress/rangeScope";
import { EntriesCard } from "./progress/EntriesCard";
import { ExercisePanel, WorkoutsPanel } from "./progress/StrengthPanel";
import { SPARSE_BELOW, WeightPanel } from "./progress/WeightPanel";
import { useFormMetricKeys } from "./progress/useFormMetricKeys";
import {
  useProgressMetrics,
  type MetricRange,
} from "./progress/useProgressMetrics";
import { useMeasurements } from "./progress/useMeasurements";
import { useStrength } from "./progress/useStrength";
import "./progress/progress.css";

const ALL_TIME: MetricRange = { range: "all" };
/** How many lines a multi-series chart starts with (frames 160b, 160c show three). */
const DEFAULT_LINES = 3;
/** Weeks in the small bars beside "Workouts done". */
const SPARK_WEEKS = 8;

type Checked = Record<"body" | "ratings", ProgressMetricKey[]>;

function summariseWorkouts(
  model: StrengthReadModel | null,
): WorkoutsSummary | null {
  if (!model) return null;
  const completed = model.workoutsPerWeek.reduce((sum, w) => sum + w.count, 0);
  const planned = model.workoutsPerWeek.reduce((sum, w) => sum + w.planned, 0);
  const lifts = model.exercises.length;
  return completed || planned || lifts
    ? { completed, planned, lifts, weeks: model.workoutsPerWeek.slice(-SPARK_WEEKS) }
    : null;
}

export function ClientProgressPage() {
  const { relationshipId = "" } = useParams();
  const {
    workspace,
    refreshEpoch = 0,
    online = true,
  } = useOutletContext<WorkspaceOutletContext>();
  const ended = isWorkspaceReadOnly(workspace);
  const header = workspace?.header;
  const clientTz = header
    ? resolveTraineeTimezone(header).timezone
    : "Asia/Kolkata";
  const clientFirstName =
    (header?.traineeDisplayName ?? "Client").trim().split(/\s+/)[0] || "Client";
  const today = useMemo(() => todayInTimezone(clientTz), [clientTz]);
  // Copy names the client by first name; no pronoun is guessed (D-W14-37, D-W13-31).
  const clientPossessive = `${clientFirstName}'s`;
  const cadence = workspace?.configuration?.configuration?.checkin.cadence ?? null;
  // "weekly" / "monthly" from the cadence label, as on the Check-ins page.
  const cadenceWord =
    cadence && cadence !== "biweekly"
      ? `${labelFor("checkin_cadence", cadence).toLowerCase()} `
      : "";
  const nextCheckin = workspace?.overview?.nextCheckin ?? null;
  const formMetrics = useFormMetricKeys(nextCheckin?.id ?? null, refreshEpoch);
  const startedOn = header?.startedAt
    ? formatLocalDate(new Date(header.startedAt), clientTz)
    : null;
  const endedOn = header?.endedAt
    ? formatLocalDate(new Date(header.endedAt), clientTz)
    : null;

  const [range, setRange] = useState<MetricRange>(() =>
    ended ? ALL_TIME : { range: "12w" },
  );
  // Ended coaching reads as the whole coached period (frame 160h). The workspace
  // can arrive after the first render, so switch once unless the trainer picked a range.
  const rangeTouched = useRef(false);
  useEffect(() => {
    if (ended && !rangeTouched.current) setRange(ALL_TIME);
  }, [ended]);
  function chooseRange(next: MetricRange) {
    rangeTouched.current = true;
    setRange(next);
  }
  const [view, setView] = useState<RailView | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  /** The metric on the right-hand scale (frame 160d). */
  const [compareKey, setCompareKey] = useState<ProgressMetricKey | null>(null);
  /** Set while the workouts panel (frame 160e) is open. */
  const [workoutsRow, setWorkoutsRow] = useState<WorkoutsRow | null>(null);
  /** Set while the photos view (frame 160f) is open. */
  const [photosOpen, setPhotosOpen] = useState(false);
  const [exerciseId, setExerciseId] = useState<string | null>(null);

  // All-time series for every standard key: the rail's latest values and which keys have data.
  const rail = useProgressMetrics({
    relationshipId,
    keys: ALL_METRIC_KEYS,
    range: ALL_TIME,
    refreshEpoch,
  });
  const railSeries = useMemo(() => rail.data?.series ?? {}, [rail.data]);
  const metricsWithData = ALL_METRIC_KEYS.filter((key) =>
    hasPoints(railSeries[key]),
  );

  // All-time strength: the rail's "Workouts · from logs" rows.
  const strengthAll = useStrength({
    relationshipId,
    range: ALL_TIME,
    refreshEpoch,
  });
  const workouts = useMemo(
    () => summariseWorkouts(strengthAll.data),
    [strengthAll.data],
  );

  const measurements = useMeasurements(relationshipId, refreshEpoch);

  // Photos come from the progress entries list (stored progress photos).
  const [entries, setEntries] = useState<ProgressEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const loadEntries = useCallback(async () => {
    if (!relationshipId) return;
    setEntriesLoading(true);
    setEntriesError(null);
    try {
      const page = await apiClient.listProgressEntries(relationshipId, {
        limit: 100,
      });
      setEntries(page.items);
    } catch (err) {
      setEntriesError(
        userFacingMessage(err, { fallback: "Could not load progress." }),
      );
    } finally {
      setEntriesLoading(false);
    }
  }, [relationshipId]);
  useEffect(() => {
    void loadEntries();
  }, [loadEntries, refreshEpoch]);
  const [entriesLoaded, setEntriesLoaded] = useState(false);
  useEffect(() => {
    if (!entriesLoading) setEntriesLoaded(true);
  }, [entriesLoading]);

  // Photo dates are the client's calendar days, not UTC days.
  const photoDates = useMemo(
    () => groupPhotoDates(entries, clientTz),
    [entries, clientTz],
  );
  const anyData =
    metricsWithData.length > 0 || workouts !== null || photoDates.length > 0;

  // First load: start on weight (or the first group with data) and tick up to three lines per group.
  useEffect(() => {
    if (!rail.data) return;
    const series = rail.data.series;
    const body = BODY_KEYS.filter((key) => hasPoints(series[key]));
    const ratings = RATING_KEYS.filter((key) => hasPoints(series[key]));
    setChecked(
      (current) =>
        current ?? {
          body: body.slice(0, DEFAULT_LINES),
          ratings: ratings.slice(0, DEFAULT_LINES),
        },
    );
    setView((current) => {
      if (current) return current;
      if (hasPoints(series.weight) || (!body.length && !ratings.length)) {
        return { group: "weight", focus: "weight" };
      }
      if (body.length) return { group: "body", focus: body[0]! };
      return { group: "ratings", focus: ratings[0]! };
    });
  }, [rail.data]);

  // No check-in metrics: open on workouts from logs, else on the photos.
  const openedElsewhere = useRef(false);
  useEffect(() => {
    if (
      openedElsewhere.current ||
      !rail.data ||
      !strengthAll.data ||
      !entriesLoaded
    ) {
      return;
    }
    openedElsewhere.current = true;
    if (metricsWithData.length) return;
    if (workouts) setWorkoutsRow("exercises");
    else if (photoDates.length) {
      setPhotosOpen(true);
      setRange(ALL_TIME);
    }
  }, [
    rail.data,
    strengthAll.data,
    entriesLoaded,
    metricsWithData.length,
    workouts,
    photoDates.length,
  ]);

  const activeView: RailView = view ?? { group: "weight", focus: "weight" };
  const comparing =
    compareKey !== null && workoutsRow === null && !photosOpen;
  const chartKeys = useMemo((): ProgressMetricKey[] => {
    if (comparing && compareKey) return [activeView.focus, compareKey];
    if (activeView.group === "weight" || !checked) return ["weight"];
    // Group order, so a line keeps its place and style when another is added.
    const ticked = checked[activeView.group];
    return [
      activeView.focus,
      ...ALL_METRIC_KEYS.filter((key) => key !== activeView.focus && ticked.includes(key)),
    ];
  }, [activeView.group, activeView.focus, checked, comparing, compareKey]);

  const chart = useProgressMetrics({
    relationshipId,
    keys: chartKeys,
    range,
    refreshEpoch,
    enabled:
      workoutsRow === null &&
      !photosOpen &&
      range.range !== "all" &&
      Boolean(rail.data),
  });
  const chartSeries =
    range.range === "all" ? railSeries : (chart.data?.series ?? {});

  const strengthRange = useStrength({
    relationshipId,
    range,
    refreshEpoch,
    enabled: !photosOpen && range.range !== "all",
  });
  const strength =
    range.range === "all" ? strengthAll.data : strengthRange.data;

  // The rail follows the selected range, exactly like the KPI row. While a range loads, the
  // rail keeps the all-time numbers and its scope line says "all time". The hooks keep the
  // previous range's data while the next one loads, so readiness checks `current`, never
  // just `data` (else the scope line names the new range over the old range's numbers).
  const railRange = useProgressMetrics({
    relationshipId,
    keys: ALL_METRIC_KEYS,
    range,
    refreshEpoch,
    enabled: range.range !== "all" && Boolean(rail.data),
  });
  const rangeReady =
    range.range === "all" ||
    (railRange.current && strengthRange.current);
  const railValueSeries =
    rangeReady && railRange.data ? railRange.data.series : railSeries;
  const railWorkouts = useMemo(() => {
    if (!rangeReady || range.range === "all") return workouts;
    return (
      summariseWorkouts(strengthRange.data) ??
      (workouts ? { completed: 0, planned: 0, lifts: 0, weeks: [] } : null)
    );
  }, [rangeReady, range.range, strengthRange.data, workouts]);
  const railScope = rangeScopeLabel(rangeReady ? range : ALL_TIME, today);
  const strengthLoading =
    range.range === "all" ? strengthAll.loading : strengthRange.loading;

  // Finished and planned workouts in the chosen range, for the KPI row ("17 of 24").
  const workoutsInRange = useMemo((): WorkoutsKpi | null => {
    if (!strength) return null;
    return {
      completed: strength.workoutsPerWeek.reduce((sum, w) => sum + w.count, 0),
      planned: strength.workoutsPerWeek.reduce((sum, w) => sum + w.planned, 0),
    };
  }, [strength]);

  function selectKey(group: MetricGroup, key: ProgressMetricKey) {
    setWorkoutsRow(null);
    setPhotosOpen(false);
    setView({ group, focus: key });
    if (key === compareKey) setCompareKey(null);
    if (group === "weight") return;
    setChecked((current) => {
      const base = current ?? { body: [], ratings: [] };
      if (base[group].includes(key)) return base;
      return { ...base, [group]: [...base[group], key] };
    });
  }

  function toggleKey(group: "body" | "ratings", key: ProgressMetricKey) {
    const base = checked ?? { body: [], ratings: [] };
    const ticked = base[group];
    if (ticked.includes(key)) {
      if (ticked.length === 1) return; // a chart always keeps one line
      const next = ticked.filter((item) => item !== key);
      setChecked({ ...base, [group]: next });
      if (activeView.group === group && activeView.focus === key) {
        setView({ group, focus: next[0]! });
      }
    } else {
      setChecked({ ...base, [group]: [...ticked, key] });
    }
  }

  function chooseCompare(key: ProgressMetricKey) {
    setWorkoutsRow(null);
    setPhotosOpen(false);
    setCompareKey(key);
  }

  function chooseWorkouts(row: WorkoutsRow) {
    setPhotosOpen(false);
    setWorkoutsRow(row);
  }

  function choosePhotos() {
    setWorkoutsRow(null);
    setPhotosOpen(true);
    // Photos are not filtered by range: the toolbar says All (frame 160f).
    setRange(ALL_TIME);
  }

  const compareOptions = metricsWithData.filter(
    (key) => key !== activeView.focus,
  );


  const error =
    rail.error ??
    chart.error ??
    strengthAll.error ??
    strengthRange.error ??
    entriesError;
  const loading =
    (rail.loading && !rail.data) ||
    (strengthAll.loading && !strengthAll.data) ||
    !entriesLoaded;
  const ready = !loading && rail.data && strengthAll.data && checked;

  // "first" only when nothing was ever submitted: no review waiting and no answered check-ins.
  const firstCheckin =
    !workspace?.overview?.pendingReviewCheckin &&
    !(workspace?.overview?.recentActivity ?? []).some(
      (item) =>
        item.type === "checkin" &&
        (item.state === "submitted" || item.state === "reviewed"),
    );

  const logMeasurement = (
    <Link
      className="pg-outline-btn le-entry-link"
      to={`/clients/${relationshipId}/log-entry/measurement`}
    >
      <Plus size={16} aria-hidden />
      Log measurement
    </Link>
  );

  function emptyPanel() {
    const message = ended
      ? "No check-in answers, workouts or photos were logged while coaching ran."
      : `Charts follow the standard questions in ${clientPossessive} check-in form: weight, the measurements you picked, ratings and photos.${
          nextCheckin
            ? ` ${clientPossessive} ${firstCheckin ? "first" : "next"} ${cadenceWord}check-in opens ${formatCivilDate(
                formatLocalDate(new Date(nextCheckin.windowStartsAt), clientTz),
              )}.`
            : ""
        } Workout progress appears after ${clientFirstName} logs a first workout.`;
    return (
      <div className="pg-empty-state">
        <h2 id="pg-panel-title" className="sr-only">
          No progress data yet
        </h2>
        <EmptyState
          icon={<ChartLine size={20} strokeWidth={1.75} aria-hidden />}
          title="No progress data yet"
          meta={message}
          action={
            <div className="pg-empty-actions">
              {!ended ? logMeasurement : null}
              {/* Ended: Configure is read-only (CE1), so label as view-only (CE3). */}
              <Link
                className="pg-outline-btn"
                to={`/clients/${relationshipId}/configure`}
              >
                {ended ? "View coaching setup" : "Open check-in settings"}
              </Link>
              {!ended && formMetrics.templateId ? (
                <Link
                  className="pg-soft-btn"
                  to={`/templates/checkins/${formMetrics.templateId}`}
                >
                  See {clientPossessive} check-in form
                </Link>
              ) : null}
            </div>
          }
        />
      </div>
    );
  }

  // Sparse weight: the axis runs on to the range end (today) or the next check-in,
  // and at least eight weeks from the first entry, so two points don't read as a trend.
  const sparseAxisEnd = useMemo(() => {
    const first = railSeries.weight?.points[0]?.localDate;
    if (!first) return null;
    const [y, m, d] = first.split("-").map(Number);
    const eightWeeks = new Date(Date.UTC(y!, m! - 1, d! + 56))
      .toISOString()
      .slice(0, 10);
    const candidates = [today, eightWeeks];
    if (nextCheckin) candidates.push(nextCheckin.localDate);
    return candidates.sort().at(-1)!;
  }, [railSeries.weight, today, nextCheckin]);

  const card = (node: ReactNode) => <div className="fc pg-card">{node}</div>;

  /** The values behind the open body metric, with a link to correct a recent one. */
  function entriesOf(key: ProgressMetricKey, showChange = true) {
    const row = chartSeries[key];
    if (!row?.points.length || !row.unit) return null;
    return (
      <EntriesCard
        key={key}
        metric={key}
        unit={row.unit}
        points={row.points}
        measurements={measurements.rows}
        measurementsError={measurements.error}
        onRetry={measurements.reload}
        relationshipId={relationshipId}
        clientTimezone={clientTz}
        today={today}
        ended={ended}
        showChange={showChange}
      />
    );
  }

  function panelBody() {
    if (!anyData) return emptyPanel();
    if (photosOpen) {
      return card(
        <PhotosPanel
          dates={photoDates}
          weight={railSeries.weight}
          clientFirstName={clientFirstName}
        />,
      );
    }
    if (workoutsRow !== null) {
      if (!strength) {
        return strengthLoading ? card(<PanelSkeleton />) : null;
      }
      return card(
        workoutsRow === "completed" ? (
          <WorkoutsPanel model={strength} range={range} today={today} />
        ) : (
          <ExercisePanel
            model={strength}
            range={range}
            exerciseId={exerciseId}
            onExercise={setExerciseId}
            relationshipId={relationshipId}
          />
        ),
      );
    }
    if (range.range !== "all" && !chart.data && chart.loading) {
      return card(<PanelSkeleton />);
    }
    if (comparing && compareKey) {
      return card(
        <ComparePanel
          primary={activeView.focus}
          secondary={compareKey}
          series={chartSeries}
          onRemove={() => setCompareKey(null)}
        />,
      );
    }
    if (activeView.group === "weight") {
      const weighIns = railSeries.weight?.points.length ?? 0;
      return (
        <>
          {card(
            <WeightPanel
              series={chartSeries.weight}
              allTimeEntries={weighIns}
              sparseAxisEnd={sparseAxisEnd}
              workouts={workoutsInRange}
              ended={ended}
              coachedPeriod={
                startedOn && endedOn
                  ? `${formatCivilDate(startedOn)} — ${formatCivilDate(endedOn)}`
                  : null
              }
            />,
          )}
          {entriesOf("weight", weighIns >= SPARSE_BELOW)}
        </>
      );
    }
    const group = activeView.group;
    return (
      <>
        {card(
          <MultiSeriesPanel
            kind={group}
            keys={chartKeys}
            available={(group === "ratings" ? RATING_KEYS : BODY_KEYS).filter((key) =>
              hasPoints(railSeries[key]),
            )}
            onToggle={(key) => toggleKey(group, key)}
            series={chartSeries}
            clientFirstName={clientFirstName}
            workouts={workoutsInRange}
          />,
        )}
        {group === "body" ? entriesOf(activeView.focus) : null}
      </>
    );
  }

  return (
    <div
      className="workspace-page progress-page pg-page"
      data-testid="screen-TW-18"
    >
      <h1 className="sr-only">Progress</h1>

      {error ? (
        <ErrorState
          onRetry={() => {
            rail.reload();
            chart.reload();
            strengthAll.reload();
            strengthRange.reload();
            void loadEntries();
          }}
        >
          {error}
        </ErrorState>
      ) : null}
      {ended ? (
        <p className="pg-ended-banner" role="note">
          <Lock size={16} strokeWidth={1.6} aria-hidden />
          <span>
            {endedOn
              ? `Coaching with ${clientFirstName} ended ${formatCivilDate(endedOn)}. `
              : `Coaching with ${clientFirstName} has ended. `}
            {clientPossessive} progress is read-only and stays here for you to
            look back on.
          </span>
        </p>
      ) : null}

      <div className="pg-toolbar">
        <div className="pg-toolbar-left">
          <RangeControl value={range} today={today} onChange={chooseRange} />
          <CompareControl
            options={ready ? compareOptions : []}
            value={comparing ? compareKey : null}
            onChange={chooseCompare}
          />
        </div>
        {!ended && ready && anyData ? logMeasurement : null}
      </div>

      {loading && !error ? <ProgressSkeleton /> : null}

      {ready ? (
        <div className="pg-layout">
          <MetricRail
            series={railSeries}
            valueSeries={railValueSeries}
            scope={railScope}
            view={activeView}
            compare={comparing ? compareKey : null}
            workouts={railWorkouts}
            workoutsRow={photosOpen ? null : workoutsRow}
            showEmptyWorkouts={Boolean(header?.effectivePlan) || !anyData}
            formKeys={formMetrics.keys}
            photoDates={photoDates.length}
            photosOpen={photosOpen}
            relationshipId={relationshipId}
            onSelect={selectKey}
            onWorkouts={chooseWorkouts}
            onPhotos={choosePhotos}
          />
          <section
            id="pg-panel"
            role={anyData ? "tabpanel" : "region"}
            className="pg-panel"
            aria-labelledby="pg-panel-title"
            aria-busy={
              photosOpen || !anyData
                ? false
                : workoutsRow !== null
                  ? strengthLoading
                  : chart.loading
            }
          >
            {panelBody()}
          </section>
        </div>
      ) : null}

      {!online ? (
        <OfflineBanner>Offline — progress data may be stale.</OfflineBanner>
      ) : null}
    </div>
  );
}
