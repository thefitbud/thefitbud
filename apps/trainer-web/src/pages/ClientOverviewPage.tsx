import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext, useParams, useSearchParams } from "react-router-dom";
import type {
  Checkin,
  ClientWorkspace,
  Exception as ClientException,
  ProgressMetricPoint,
  MealComplianceItem,
  TrainerNote,
  WorkoutAdherenceItem,
} from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatLocalDate,
  formatWeight,
} from "@fitbud/core";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import { openForSentence } from "../lib/attentionRow";
import {
  AlertOctagon,
  AlertTriangle,
} from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { useAuth } from "../auth/AuthProvider";
import { Button as UiButton } from "../components/ui/Button";
import { ExceptionDrawer } from "../components/ExceptionDrawer";
import {
  compareReviewOrder,
  itemTitle,
} from "../components/side-panel/panelModel";
import { ErrorState } from "../components/StatePanels";
import { WeightCard } from "../components/MeasurementTrend";
import {
  RemindersDrawer,
  ResponsivenessPanel,
} from "../components/workspace/ResponsivenessPanel";
import { WorkspaceDialog } from "../components/workspace/WorkspaceModals";
import { apiClient } from "../lib/api";
import { createIdempotencyKey } from "../lib/idempotency";
import { stage1Api } from "../lib/stage1-api";
import { isWorkspaceReadOnly } from "../hooks/useWorkspaceReadOnly";
import type { WorkspaceOutletContext } from "./workspaceContext";
import {
  StartChecklist,
  isGettingStarted,
} from "../components/workspace/StartChecklist";
import { Card, CardColumns, IconTile } from "../components/card/Card";
import { ReasonChips } from "../components/day-marks/AttentionSignals";
import { itemReasons } from "../lib/attentionReasons";
import { ConsistencyCard } from "./overview/ConsistencyCard";
import { RecentChangesCard } from "./overview/RecentChangesCard";
import {
  AddNoteButton,
  CheckinToReviewCard,
  NextCheckinCard,
  NoPlanCard,
  NotesList,
  PlanCard,
  RenewalCard,
} from "./overview/SideCards";
import "./ClientOverviewPage.css";

function civilParts(date: string) {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

/** Civil date `days` after `date` (YYYY-MM-DD, negative goes back). */
function addCivilDays(date: string, days: number): string {
  const { y, m, d } = civilParts(date);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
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
  const { me } = useAuth();
  const viewerTz = me?.timezone ?? "Asia/Kolkata";
  const [notes, setNotes] = useState<TrainerNote[]>([]);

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

  useEffect(() => {
    if (!relationshipId || !workspaceLoaded) return;
    loadNotes();
  }, [relationshipId, refreshEpoch, loadNotes, workspaceLoaded]);

  if (!workspace) {
    return (
      <p className="muted" data-testid="screen-TW-09">
        Loading overview…
      </p>
    );
  }

  const { header, overview, plan } = workspace;
  const version = plan.version;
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
  const traineeTz = resolveTraineeTimezone(header).timezone;
  const todayDate = formatLocalDate(new Date(), traineeTz);
  const startedOn = header.startedAt
    ? formatLocalDate(new Date(header.startedAt), traineeTz)
    : null;
  const gettingStarted = isGettingStarted(workspace);
  // Before coaching is active there is no week to show, only the steps left.
  const showWeek = header.onboardingStatus === "active" || plan.version != null;
  const toReview = overview.pendingReviewCheckin ?? null;

  return (
    <div className="overview-page" data-testid="screen-TW-09">
      {gettingStarted ? (
        <StartChecklist workspace={workspace} relationshipId={relationshipId} />
      ) : null}

      {topItem ? (
        <section className="fc ov-attention" data-testid="ov-attention" aria-label="Needs attention">
          <IconTile
            icon={topItem.severity === "critical" ? AlertOctagon : AlertTriangle}
            tone={topItem.severity === "critical" ? "critical" : "attention"}
          />
          <div className="ov-attention-tx">
            <h2>Needs attention</h2>
            <span title={topTitle}>
              {openForSentence(
                Math.floor((Date.now() - Date.parse(topItem.detectedAt)) / 60_000),
              ).replace(/^o/, "O")}
              {notedCount > 0 ? ` · ${notedCount} noted by you` : ""}
            </span>
          </div>
          <ReasonChips reasons={itemReasons(attentionRows)} max={6} />
          <UiButton
            variant="primary"
            disabled={!online}
            onClick={(e) => {
              reviewBtnRef.current = e.currentTarget;
              setParams({ exception: topItem.id });
            }}
          >
            Review
          </UiButton>
        </section>
      ) : null}

      <CardColumns
        main={
          <>
            {showWeek ? (
              <ConsistencyCard
                relationshipId={relationshipId}
                timeZone={traineeTz}
                startedOn={startedOn}
                refreshKey={refreshEpoch}
              />
            ) : null}
            <RecentChangesCard
              relationshipId={relationshipId}
              firstName={firstName}
              refreshKey={refreshEpoch}
            />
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
          </>
        }
        side={
          <>
            {toReview ? (
              <CheckinToReviewCard
                checkin={toReview}
                relationshipId={relationshipId}
                timeZone={traineeTz}
              />
            ) : overview.nextCheckin ? (
              <NextCheckinCard
                checkin={overview.nextCheckin}
                relationshipId={relationshipId}
                today={todayDate}
              />
            ) : null}

            {plan.plan && version ? (
              <PlanCard
                title={plan.plan.title}
                version={version}
                relationshipId={relationshipId}
                timeZone={traineeTz}
                customMealTimes={header.hasCustomMealTimes}
              />
            ) : (
              <NoPlanCard relationshipId={relationshipId} />
            )}

            {header.renewalState && header.renewalState !== "current" ? (
              <RenewalCard
                state={header.renewalState}
                renewsOn={header.renewsOn}
                relationshipId={relationshipId}
              />
            ) : null}

            <Card
              title="Coach notes"
              testId="ov-notes"
              action={
                <AddNoteButton
                  disabled={!online}
                  onClick={() => openWorkspaceModal({ type: "note" })}
                />
              }
            >
              {noteError ? (
                <p className="fc-none form-error" role="alert">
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
                <p className="fc-none">No notes yet</p>
              ) : (
                <NotesList
                  notes={notes}
                  busyId={noteBusyId}
                  online={online}
                  onEdit={(note) => openWorkspaceModal({ type: "note", note })}
                  onMakePrivate={(note) => void makeNotePrivate(note)}
                  onDelete={setNotePendingDelete}
                />
              )}
            </Card>

            <Card
              title="Reminders"
              testId="ov-reminders"
              action={
                <button
                  type="button"
                  className="fc-link"
                  aria-haspopup="dialog"
                  aria-expanded={remindersOpen}
                  onClick={() => setRemindersOpen(true)}
                >
                  Details
                </button>
              }
            >
              <div className="fc-body">
                <ResponsivenessPanel
                  relationshipId={relationshipId}
                  refreshEpoch={refreshEpoch}
                  compact
                  gender={header.traineeProfile.gender}
                  traineeFirstName={firstName}
                  clientWhatsappE164={header.clientWhatsappE164}
                />
              </div>
            </Card>
          </>
        }
      />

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

function EndedRows({ label, rows }: { label: string; rows: Array<[string, string]> }) {
  return (
    <dl aria-label={label} className="ov-facts">
      {rows.map(([rowLabel, value]) => (
        <div key={rowLabel}>
          <dt>{rowLabel}</dt>
          <dd>{value}</dd>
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
    `${formatCivilDate(from)} – ${formatCivilDate(to)}`;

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
    <p className="fc-none form-error" role="alert">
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
    <div className="overview-page" data-testid="screen-TW-09" data-state="ended">
      <CardColumns
        main={
          <>
            <Card
              title="Summary"
              sub={startDate && endDate ? range(startDate, endDate) : undefined}
            >
              {errorLine}
              {loading ? <p className="fc-none">Loading summary…</p> : null}
              {summaryRows.length > 0 ? (
                <EndedRows label="Summary" rows={summaryRows} />
              ) : null}
              {!loading && !loadError && summaryRows.length === 0 ? (
                <p className="fc-none">Nothing was logged while coaching ran.</p>
              ) : null}
            </Card>

            {endDate && lastWeekStart ? (
              <Card
                title="Last week"
                sub={range(lastWeekStart, endDate)}
                action={<span className="ov-readonly">Read only</span>}
              >
                {loadError ? null : loading ? (
                  <p className="fc-none">Loading last week…</p>
                ) : (
                  <EndedRows label="Last week" rows={lastWeekRows} />
                )}
              </Card>
            ) : null}
          </>
        }
        side={
          <Card title="Your notes">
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
              <div className="fc-body">
                <p className="ov-ended-note-text">{latestNote.body}</p>
                <time className="ov-note-meta" dateTime={latestNote.createdAt}>
                  {`${formatCivilDate(
                    formatLocalDate(new Date(latestNote.createdAt), viewerTz),
                  )}, ${formatClockTime(latestNote.createdAt, viewerTz)}`}
                </time>
              </div>
            ) : (
              <p className="fc-none">No notes yet</p>
            )}
          </Card>
        }
      />
    </div>
  );
}
