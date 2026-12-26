import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import {
  BookmarkPlus,
  CalendarDays,
  Check,
  ClipboardPlus,
  Clock3,
  LayoutTemplate,
  Pencil,
  Target,
} from "lucide-react";
import { userFacingMessage } from "@fitbud/api-client";
import {
  type DietAdjustmentScope,
  type PlanContent,
  type PlanVersionSummary,
  type PlanWithVersions,
} from "@fitbud/contracts";
import {
  consistencyFingerprint,
  formatCivilDate,
  formatHhMmTime,
  formatLocalDate,
  formatRelative,
  labelFor,
  planConsistencyWarnings,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { Card, CardColumns, CardRow } from "../components/card/Card";
import { PlanReadView } from "../components/plan-view/PlanReadView";
import { nutritionFacts, trainingFacts } from "../components/plan-view/planView";
import { publishIssues } from "../components/builder/validation";
import { PlanConsistencyNotice } from "../components/PlanConsistencyNotice";
import { Button } from "../components/ui";
import { AssignPlanModal } from "../components/plan/AssignPlanModal";
import { AssignPartialFailureModal } from "../components/plan/AssignPartialFailureModal";
import { TemplatePicker } from "../components/plan/TemplatePicker";
import { DietScopePicker } from "../components/plan/DietScopePicker";
import { createBlankPlanContent, sortedMealsByTime } from "../components/plan-composition";
import { ErrorState, LoadingBlock } from "../components/StatePanels";
import { apiClient } from "../lib/api";
import { createIdempotencyKey } from "../lib/idempotency";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import type { WorkspaceOutletContext } from "./workspaceContext";
import "../styles/plan.css";
import "../components/plan/plan-modals.css";

type DraftRef = { planId: string; versionId: string; versionNumber: number; updatedAt: string; title: string };

type AssignTarget = {
  planId: string;
  versionId: string;
  content: PlanContent;
};

function mealSlotKey(meal: { mealType?: string | null; name: string }): string {
  return meal.mealType ?? meal.name.toLowerCase().replace(/\s+/g, "_");
}

function overrideAppliesToPattern(pattern: string): string {
  if (pattern === "weekdays") return " (weekdays)";
  if (pattern === "weekends") return " (weekends)";
  return "";
}

const DAY_MS = 86_400_000;

/** Civil "YYYY-MM-DD" → whole days since epoch, for week arithmetic. */
function civilDayNumber(localDate: string): number | null {
  const parsed = Date.parse(`${localDate}T00:00:00Z`);
  return Number.isNaN(parsed) ? null : Math.floor(parsed / DAY_MS);
}

function localDay(iso: string | null | undefined, timezone: string): string | null {
  return iso ? formatLocalDate(new Date(iso), timezone) : null;
}

function dayLabel(iso: string | null | undefined, timezone: string): string | null {
  const local = localDay(iso, timezone);
  return local ? formatCivilDate(local) : null;
}

/**
 * `effectiveTo` is the exclusive boundary: the instant the next version starts.
 * The last day the version applies is the civil day of (effectiveTo − 1 ms) in
 * the client's timezone, so a local-midnight boundary reads as the day before.
 * Never earlier than the start day (a version replaced on the day it began).
 */
function lastDayLabel(
  effectiveFrom: string | null | undefined,
  effectiveTo: string | null | undefined,
  timezone: string,
): string | null {
  if (!effectiveTo) return null;
  const end = Date.parse(effectiveTo);
  if (Number.isNaN(end)) return null;
  const last = formatLocalDate(new Date(end - 1), timezone);
  const first = localDay(effectiveFrom, timezone);
  return formatCivilDate(first && last < first ? first : last);
}

/** Dev-only diagnostic for a failure the UI deliberately hides. Error name only, never data. */
function reportError(where: string, err: unknown): void {
  if (import.meta.env.DEV) {
    console.warn(`[${where}]`, err instanceof Error ? err.name : typeof err);
  }
}

/** True when the start day is still ahead in the client's timezone. */
function isFutureStart(effectiveFrom: string | null, timezone: string, now: Date): boolean {
  const first = localDay(effectiveFrom, timezone);
  return first != null && first > formatLocalDate(now, timezone);
}

/**
 * The plan the client is still on until a later one starts: the newest version
 * that had started and was only replaced when the later one was published.
 */
function useRunningUntil(
  relationshipId: string,
  upcoming: { id: string; publishedAt: string | null } | null,
  upcomingPlanId: string | null,
  timezone: string,
): string | null {
  const [label, setLabel] = useState<string | null>(null);
  const upcomingId = upcoming?.id ?? null;
  const publishedAt = upcoming?.publishedAt ?? null;
  useEffect(() => {
    setLabel(null);
    if (!upcomingId || !publishedAt) return;
    let cancelled = false;
    apiClient
      .listPlans(relationshipId, { limit: 20 })
      .then((result) => {
        if (cancelled) return;
        const today = formatLocalDate(new Date(), timezone);
        const running = result.items
          .flatMap((row) => row.versions.map((version) => ({ plan: row.plan, version })))
          .filter(({ version }) => {
            const from = localDay(version.effectiveFrom, timezone);
            return (
              version.id !== upcomingId &&
              (version.status === "effective" || version.status === "superseded") &&
              from != null &&
              from <= today &&
              (version.effectiveTo == null || version.effectiveTo >= publishedAt)
            );
          })
          .sort((a, b) =>
            (b.version.effectiveFrom ?? "").localeCompare(a.version.effectiveFrom ?? ""),
          )[0];
        if (!running) return;
        setLabel(
          running.plan.id === upcomingPlanId
            ? `${running.plan.title} v${running.version.versionNumber}`
            : running.plan.title,
        );
      })
      .catch((err: unknown) => reportError("plan-running-until", err));
    return () => {
      cancelled = true;
    };
  }, [relationshipId, upcomingId, publishedAt, upcomingPlanId, timezone]);
  return label;
}

/** "Week 6 of 8" from the version's own effective dates, in the client's time. */
function programWeekLabel(
  effectiveFrom: string | null,
  effectiveTo: string | null,
  timezone: string,
  now: Date,
): string | null {
  const from = civilDayNumber(localDay(effectiveFrom, timezone) ?? "");
  const today = civilDayNumber(formatLocalDate(now, timezone));
  if (from == null || today == null || today < from) return null;
  const week = Math.floor((today - from) / 7) + 1;
  const to = civilDayNumber(localDay(effectiveTo, timezone) ?? "");
  if (to == null || to <= from) return `Week ${week}`;
  const total = Math.max(1, Math.ceil((to - from) / 7));
  return week > total ? null : `Week ${week} of ${total}`;
}

/** Meals the client moved from the plan's time. Nothing to show when they moved none. */
function MovedMealsCard({
  content,
  overrides,
  firstName,
  timezone,
}: {
  content: PlanContent;
  overrides: Array<{ slotKey: string; dayPattern: string; time: string; updatedAt?: string }>;
  firstName: string;
  timezone: string;
}) {
  const moved = sortedMealsByTime(content.mealPrescriptions).flatMap((meal) =>
    overrides
      .filter((row) => row.slotKey === mealSlotKey(meal) && row.time !== meal.localTime)
      .map((row) => ({ meal, row })),
  );
  if (moved.length === 0) return null;
  return (
    <Card title="Meal times" sub={`Changed by ${firstName || "your client"}`} testId="plan-moved-meals">
      <ul className="fc-list">
        {moved.map(({ meal, row }) => (
          <li key={`${meal.id}-${row.dayPattern}`}>
            <CardRow
              icon={Clock3}
              tone="meal"
              title={`${meal.name}${overrideAppliesToPattern(row.dayPattern)}`}
              sub={[
                meal.localTime ? `Plan ${formatHhMmTime(meal.localTime)}` : "No time in the plan",
                row.updatedAt ? `changed ${dayLabel(row.updatedAt, timezone)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              end={<b>{formatHhMmTime(row.time)}</b>}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function versionDates(version: PlanVersionSummary, timezone: string): string {
  const from = dayLabel(version.effectiveFrom, timezone);
  const to = lastDayLabel(version.effectiveFrom, version.effectiveTo, timezone);
  if (!from) return "Not published yet";
  if (to) return `${from} – ${to}`;
  return `From ${from}`;
}

/**
 * Every other version, newest first: the ones to come, then the earlier ones. The
 * running one is the page itself and the draft has its own card.
 */
function VersionsCard({
  relationshipId,
  currentVersionId,
  refreshKey,
  timezone,
}: {
  relationshipId: string;
  currentVersionId: string;
  refreshKey: unknown;
  timezone: string;
}) {
  const [rows, setRows] = useState<PlanWithVersions[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (next?: string) => {
      setLoading(true);
      setError(null);
      try {
        const result = await apiClient.listPlans(relationshipId, { cursor: next, limit: 20 });
        setRows((current) => (next ? [...(current ?? []), ...result.items] : result.items));
        setCursor(result.nextCursor);
      } catch (err) {
        setError(userFacingMessage(err, { fallback: "Couldn't load the other versions." }));
      } finally {
        setLoading(false);
      }
    },
    [relationshipId],
  );
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const today = formatLocalDate(new Date(), timezone);
  const versions = (rows ?? [])
    .flatMap((row) => row.versions.map((version) => ({ plan: row.plan, version })))
    .filter(({ version }) => version.id !== currentVersionId && version.status !== "draft")
    .map((entry) => ({ ...entry, from: localDay(entry.version.effectiveFrom, timezone) }))
    .sort((a, b) => (b.version.effectiveFrom ?? "").localeCompare(a.version.effectiveFrom ?? ""));
  const coming = versions.filter(({ from }) => from != null && from > today).reverse();
  const earlier = versions.filter(({ from }) => from == null || from <= today);

  const list = (items: typeof versions) => (
    <ul className="fc-list">
      {items.map(({ plan, version }) => (
        <li key={version.id}>
          <CardRow
            title={plan.title}
            sub={versionDates(version, timezone)}
            end={<span className="pp-v">v{version.versionNumber}</span>}
            to={`/clients/${relationshipId}/plan/${plan.id}/versions/${version.id}/edit`}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {coming.length > 0 ? (
        <Card title="Coming next" testId="plan-coming">
          {list(coming)}
        </Card>
      ) : null}
      <Card title="Earlier versions" testId="plan-versions">
        {error ? (
          <p className="fc-none" role="alert">
            {error}{" "}
            <button type="button" className="fc-link" onClick={() => void load()}>
              Retry
            </button>
          </p>
        ) : rows === null ? (
          <p className="fc-none">Loading…</p>
        ) : earlier.length === 0 ? (
          <p className="fc-none">No earlier versions.</p>
        ) : (
          list(earlier)
        )}
        {cursor ? (
          <div className="fc-body">
            <Button variant="secondary" size="sm" disabled={loading} onClick={() => void load(cursor)}>
              {loading ? "Loading…" : "Show more"}
            </Button>
          </div>
        ) : null}
      </Card>
    </>
  );
}

export function ClientPlanPage() {
  const { relationshipId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { me } = useAuth();
  const {
    workspace,
    workspaceLoading,
    workspaceError,
    refreshEpoch = 0,
    reloadWorkspace,
    online = true,
    ended = false,
  } = useOutletContext<WorkspaceOutletContext>();

  const [draft, setDraft] = useState<DraftRef | null>(null);
  // True once the draft lookup has answered, so a deep link never creates a
  // second draft while the first is still being looked up.
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [draftEpoch, setDraftEpoch] = useState(0);
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const [dietScope, setDietScope] = useState<DietAdjustmentScope | null>(null);
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [picker, setPicker] = useState<null | "replace" | "start">(null);
  const [assign, setAssign] = useState<AssignTarget | null>(null);
  const [partialFailure, setPartialFailure] = useState<{
    planTitle: string;
    startLocalDate: string;
  } | null>(null);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const forcePartialReminders = searchParams.get("assignPartial") === "1";
  const showDietScopeDemo = searchParams.get("dietScope") === "1";

  const effective = workspace?.plan ?? null;
  const effectiveVersion = effective?.version ?? null;
  const effectivePlan = effective?.plan ?? null;
  const configuration = workspace?.configuration.configuration ?? null;
  const header = workspace?.header ?? null;
  const timezone = header ? resolveTraineeTimezone(header).timezone : "UTC";
  const traineeName = header?.traineeDisplayName ?? "";
  const firstName = traineeName.split(" ")[0] ?? traineeName;
  const canEdit = online && !ended && !acting;
  const planPath = `/clients/${relationshipId}/plan`;

  useEffect(() => {
    if (!relationshipId) return;
    let cancelled = false;
    apiClient
      .listPlans(relationshipId, { limit: 20, versionStatus: "draft" })
      .then((result) => {
        if (cancelled) return;
        const found = result.items
          .flatMap((row) =>
            row.versions
              .filter((version) => version.status === "draft")
              .map((version) => ({
                planId: row.plan.id,
                versionId: version.id,
                versionNumber: version.versionNumber,
                updatedAt: version.updatedAt,
                title: row.plan.title,
              })),
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        setDraft(found ?? null);
        setDraftLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setDraft(null);
          setDraftLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshEpoch, draftEpoch]);

  useEffect(() => {
    if (searchParams.get("assign") !== "1" || assign || !draft) return;
    let cancelled = false;
    apiClient
      .getPlanVersion(draft.planId, draft.versionId)
      .then((version) => {
        if (!cancelled) {
          setAssign({ planId: draft.planId, versionId: draft.versionId, content: version.content });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [searchParams, draft, assign]);

  // Capture path for frame 157: open the partial-failure modal without a live reminder fault.
  useEffect(() => {
    if (!forcePartialReminders || partialFailure || !effectivePlan) return;
    setPartialFailure({
      planTitle: effectivePlan.title,
      startLocalDate: formatLocalDate(new Date(), timezone),
    });
  }, [forcePartialReminders, partialFailure, effectivePlan, timezone]);

  const warnings = useMemo(() => {
    if (!effectiveVersion || !configuration) return [];
    return planConsistencyWarnings({
      sessionsPerWeek: configuration.workout.sessionsPerWeek,
      mealsPerDay: configuration.nutrition.mealsPerDay,
      workoutDays: effectiveVersion.content.workoutDays,
      mealPrescriptions: effectiveVersion.content.mealPrescriptions,
    });
  }, [effectiveVersion, configuration]);
  const fingerprint = consistencyFingerprint(warnings);

  useEffect(() => {
    if (!effectivePlan || !effectiveVersion) return;
    let cancelled = false;
    apiClient
      .getPlanConsistency(effectivePlan.id, effectiveVersion.id)
      .then((result) => {
        if (cancelled) return;
        setAcknowledged(result.acknowledged ? result.fingerprint : null);
        setDietScope(result.dietAdjustmentScope ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setAcknowledged(null);
        setDietScope(null);
      });
    return () => {
      cancelled = true;
    };
  }, [effectivePlan, effectiveVersion, refreshEpoch, draftEpoch]);

  function fail(err: unknown, fallback: string) {
    setError(userFacingMessage(err, { fallback }));
  }

  /**
   * Open the adjustment draft (creating it from the active version when there
   * is none). `dayId` opens the builder on that session: day ids are copied
   * unchanged into the draft, so the id of a logged session still matches.
   */
  async function adjustPlan(dayId?: string, fromLink = false) {
    // A deep link is passed through, not stopped at: Back from the builder must
    // not land on it and open the builder again.
    const how = { replace: fromLink };
    const daySuffix = dayId ? `?day=${encodeURIComponent(dayId)}` : "";
    if (draft) {
      navigate(`${planPath}/${draft.planId}/versions/${draft.versionId}/edit${daySuffix}`, how);
      return;
    }
    if (!effectivePlan || !effectiveVersion) return;
    setActing(true);
    setError(null);
    try {
      const created = await apiClient.createPlanDraftFromVersion(
        effectivePlan.id,
        { sourceVersionId: effectiveVersion.id, asAdjustment: true },
        createIdempotencyKey(),
      );
      navigate(`${planPath}/${effectivePlan.id}/versions/${created.id}/edit${daySuffix}`, how);
    } catch (err) {
      fail(err, "Couldn't start an adjustment.");
    } finally {
      setActing(false);
    }
  }

  // Deep link from a changed set: `?adjust=<workoutDayId>` goes straight to that
  // session in the adjustment draft. Runs once, after the draft lookup answers.
  const adjustDayId = searchParams.get("adjust");
  const adjustStarted = useRef(false);
  useEffect(() => {
    if (!adjustDayId || adjustStarted.current || !draftLoaded || !workspace) return;
    if (!canEdit || !(draft || (effectivePlan && effectiveVersion))) return;
    adjustStarted.current = true;
    void adjustPlan(adjustDayId, true);
  }, [adjustDayId, draftLoaded, workspace, canEdit, draft, effectivePlan, effectiveVersion]);

  async function startBlank() {
    setActing(true);
    setError(null);
    try {
      const created = await apiClient.createPlan(
        relationshipId,
        { title: "Training block", content: createBlankPlanContent() },
        createIdempotencyKey(),
      );
      navigate(`${planPath}/${created.plan.id}/versions/${created.version.id}/edit`);
    } catch (err) {
      fail(err, "Couldn't create a blank plan.");
    } finally {
      setActing(false);
    }
  }

  /** Resolves to the message to show in the picker when it failed. */
  async function pickTemplate(
    templateId: string,
    expectedRecordVersion: number | undefined,
  ): Promise<string | null> {
    const mode = picker;
    setActing(true);
    setError(null);
    try {
      const result = await apiClient.applyPlanTemplate(
        relationshipId,
        // An open draft is only changed if it is still the one the picker described.
        { templateId, ...(expectedRecordVersion !== undefined ? { expectedRecordVersion } : {}) },
        createIdempotencyKey(),
      );
      setPicker(null);
      setDraftEpoch((value) => value + 1);
      if (mode === "replace") {
        setAssign({
          planId: result.plan.id,
          versionId: result.version.id,
          content: result.version.content,
        });
      } else {
        navigate(`${planPath}/${result.plan.id}/versions/${result.version.id}/edit`);
      }
      return null;
    } catch (err) {
      return userFacingMessage(err, { fallback: "Couldn't use that template." });
    } finally {
      setActing(false);
    }
  }

  async function discardDraft() {
    if (!draft) return;
    setActing(true);
    setError(null);
    setDiscardConfirm(false);
    try {
      await apiClient.discardPlanDraft(draft.planId, draft.versionId);
      setDraft(null);
      setDraftEpoch((value) => value + 1);
      setMessage(`Draft v${draft.versionNumber} discarded.`);
    } catch (err) {
      fail(err, "Couldn't discard the draft.");
    } finally {
      setActing(false);
    }
  }

  async function duplicateAsTemplate() {
    if (!effectivePlan || !effectiveVersion) return;
    setActing(true);
    setError(null);
    try {
      const hasWorkouts = effectiveVersion.content.workoutDays.length > 0;
      const hasMeals = effectiveVersion.content.mealPrescriptions.length > 0;
      const created = await apiClient.createPlanTemplateFromVersion(
        {
          planId: effectivePlan.id,
          versionId: effectiveVersion.id,
          title: `${effectivePlan.title} (copy)`,
          templateType: hasWorkouts && hasMeals ? "combined" : hasMeals ? "nutrition" : "workout",
        },
        createIdempotencyKey(),
      );
      setMessage(`Saved “${created.title}” as a template.`);
    } catch (err) {
      fail(err, "Couldn't save this plan as a template.");
    } finally {
      setActing(false);
    }
  }

  async function acknowledge() {
    if (!effectivePlan || !effectiveVersion) return;
    setActing(true);
    setError(null);
    try {
      const result = await apiClient.acknowledgePlanConsistency(
        effectivePlan.id,
        effectiveVersion.id,
        { fingerprint },
      );
      setAcknowledged(result.fingerprint);
      setMessage("The difference is acknowledged. Assignments are unchanged.");
    } catch (err) {
      fail(err, "Couldn't acknowledge the difference.");
    } finally {
      setActing(false);
    }
  }

  function closeAssign() {
    setAssign(null);
    if (searchParams.get("assign")) {
      const next = new URLSearchParams(searchParams);
      next.delete("assign");
      setSearchParams(next, { replace: true });
    }
  }

  const effectiveFromLabel = dayLabel(effectiveVersion?.effectiveFrom, timezone);
  const effectiveToLabel = lastDayLabel(
    effectiveVersion?.effectiveFrom,
    effectiveVersion?.effectiveTo,
    timezone,
  );
  const now = new Date();
  // Published, but the start date is still ahead on the client's calendar.
  const startsLater = effectiveVersion
    ? isFutureStart(effectiveVersion.effectiveFrom, timezone, now)
    : false;
  const runningUntilThen = useRunningUntil(
    relationshipId,
    startsLater ? effectiveVersion : null,
    effectivePlan?.id ?? null,
    timezone,
  );
  const weekLabel = effectiveVersion
    ? programWeekLabel(effectiveVersion.effectiveFrom, effectiveVersion.effectiveTo, timezone, now)
    : null;
  const todayNumber = civilDayNumber(formatLocalDate(now, timezone));
  // 1970-01-01 was a Thursday (weekday 4; 0 = Sunday).
  const todayWeekday = todayNumber == null ? null : (((todayNumber + 4) % 7) + 7) % 7;
  const askedHalf = searchParams.get("part") === "nutrition" ? "nutrition" : "training";
  const setup = configuration
    ? [
        `${configuration.workout.sessionsPerWeek} ${configuration.workout.sessionsPerWeek === 1 ? "workout" : "workouts"} a week`,
        `${configuration.nutrition.mealsPerDay} ${configuration.nutrition.mealsPerDay === 1 ? "meal" : "meals"} a day`,
      ].join(" · ")
    : "Workouts, meals and check-ins to expect";

  let body;
  if (workspaceLoading && !workspace) {
    body = <LoadingBlock label="Loading plan…" />;
  } else if (workspaceError && !workspace) {
    body = <ErrorState message={workspaceError} onRetry={reloadWorkspace} screenId="TW-12" />;
  } else if (!effectivePlan || !effectiveVersion) {
    body = (
      <section
        className="plan-card pp-empty"
        aria-labelledby="plan-empty-heading"
        data-testid="empty-state"
      >
        <span className="pp-empty-icon" aria-hidden="true">
          <ClipboardPlus size={26} strokeWidth={1.75} />
        </span>
        <h2 id="plan-empty-heading">No plan yet</h2>
        {ended ? (
          <p className="pp-empty-copy">Coaching has ended, and there was no plan.</p>
        ) : (
          <>
            <p className="pp-empty-copy">
              Start from a template or build from scratch. {firstName || "Your client"} sees nothing
              in the app until you publish. Finish Coaching setup first so the expectations are
              set.
            </p>
            <div className="plan-empty-actions">
              <Button
                variant="primary"
                disabled={!canEdit}
                onClick={() => setPicker("start")}
              >
                Start from a template
              </Button>
              <Button
                variant="secondary"
                disabled={!canEdit}
                onClick={() => void startBlank()}
              >
                Build from scratch
              </Button>
            </div>
          </>
        )}
      </section>
    );
  } else {
    body = (
      <CardColumns
        main={
          <>
            <section className="fc pp-now" aria-labelledby="current-plan-heading">
              <div className="pp-title-row">
                <h2 id="current-plan-heading">{effectivePlan.title}</h2>
                {startsLater ? (
                  <span className="pp-status is-later">
                    <CalendarDays size={12} strokeWidth={2.5} aria-hidden="true" />
                    Starts {effectiveFromLabel}
                  </span>
                ) : (
                  <span className="pp-status">
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                    {ended
                      ? "Last plan"
                      : labelFor("plan_version_status", effectiveVersion.status)}
                  </span>
                )}
              </div>
              <p className="pp-sub" data-testid="plan-effective-line">
                {[
                  `Version ${effectiveVersion.versionNumber}`,
                  weekLabel,
                  startsLater || !effectiveFromLabel ? null : `since ${effectiveFromLabel}`,
                  effectiveToLabel ? `until ${effectiveToLabel}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {startsLater && !ended ? (
                <p className="pp-sub" data-testid="plan-starts-later">
                  {firstName || "Your client"} will see it in the app from {effectiveFromLabel}.
                  {runningUntilThen ? ` ${runningUntilThen} runs until then.` : null}
                </p>
              ) : null}
              {dietScope === "today_only" ? (
                <p className="pp-sub" data-testid="today-only-note">
                  Tomorrow&apos;s meals follow the previous version.
                </p>
              ) : null}
              <ul className="pp-facts" aria-label="In this plan">
                {[
                  ...trainingFacts(effectiveVersion.content),
                  ...nutritionFacts(effectiveVersion.content),
                ].map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </section>
            <PlanReadView
              key={`${effectiveVersion.id}-${askedHalf}`}
              content={effectiveVersion.content}
              initialHalf={askedHalf}
              initialWeekday={todayWeekday ?? undefined}
              sessionAction={
                ended
                  ? undefined
                  : (day) => (
                      <button
                        type="button"
                        className="fc-link pp-adjust-day"
                        disabled={!canEdit}
                        aria-label={`Adjust ${day.name}`}
                        onClick={() => void adjustPlan(day.id)}
                      >
                        <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                        Adjust
                      </button>
                    )
              }
            />
          </>
        }
        side={
          <>
            {ended ? (
              <Card title="Read only">
                <p className="fc-none">Coaching has ended. This plan is read-only.</p>
              </Card>
            ) : draft ? (
              <Card
                title={`Draft v${draft.versionNumber}`}
                sub={`Edited ${formatRelative(draft.updatedAt)}`}
                testId="draft-banner"
              >
                <div className="fc-body">
                  <p className="pp-say">
                    {firstName || "Your client"} keeps the current plan until you publish.
                  </p>
                  <div className="pp-acts">
                    <Link
                      className="ui-btn ui-btn-primary"
                      to={`${planPath}/${draft.planId}/versions/${draft.versionId}/edit`}
                    >
                      Continue editing
                    </Link>
                    <Button
                      variant="ghost"
                      disabled={!canEdit}
                      onClick={() => setDiscardConfirm(true)}
                    >
                      Discard
                    </Button>
                  </div>
                </div>
              </Card>
            ) : (
              <Card title="Change this plan">
                <div className="fc-body">
                  <p className="pp-say">
                    You edit a copy. {firstName || "Your client"} keeps the current plan until you
                    publish.
                  </p>
                  <div className="pp-acts">
                    <Button
                      variant="primary"
                      disabled={!canEdit}
                      onClick={() => void adjustPlan()}
                    >
                      <Pencil size={16} strokeWidth={2} aria-hidden="true" />
                      Adjust plan
                    </Button>
                  </div>
                </div>
              </Card>
            )}
            {ended ? null : (
              <Card title="Templates">
                <CardRow
                  icon={LayoutTemplate}
                  tone="checkin"
                  title="Replace from template"
                  sub="Nothing changes until you publish"
                  onClick={canEdit ? () => setPicker("replace") : undefined}
                />
                <CardRow
                  icon={BookmarkPlus}
                  tone="checkin"
                  title="Save as template"
                  sub="Use this plan with other clients"
                  onClick={canEdit ? () => void duplicateAsTemplate() : undefined}
                />
              </Card>
            )}
            <VersionsCard
              relationshipId={relationshipId}
              currentVersionId={effectiveVersion.id}
              refreshKey={`${refreshEpoch}|${draftEpoch}`}
              timezone={timezone}
            />
            <MovedMealsCard
              content={effectiveVersion.content}
              overrides={header?.mealTimeOverrides ?? []}
              firstName={firstName}
              timezone={timezone}
            />
            {ended ? null : (
              <Card title="Coaching setup">
                <CardRow
                  icon={Target}
                  title={setup}
                  sub="What reminders and Needs attention go by"
                  to={`/clients/${relationshipId}/settings#coaching`}
                />
              </Card>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="plan-page" data-testid="screen-TW-12">
      {!online ? (
        <p className="builder-banner is-offline" role="status">
          You&apos;re offline. You can read the plan, but changes are paused.
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="form-success" role="status">
          {message}
        </p>
      ) : null}

      {!effectiveVersion && draft && !ended ? (
        <section className="fc draft-banner" aria-label="Draft in progress" data-testid="draft-banner">
          <p>
            <strong>Draft v{draft.versionNumber}</strong> · edited {formatRelative(draft.updatedAt)}
          </p>
          <div className="draft-banner-actions">
            <Link
              className="ui-btn ui-btn-primary"
              to={`${planPath}/${draft.planId}/versions/${draft.versionId}/edit`}
            >
              Continue editing
            </Link>
            <Button variant="ghost" disabled={!canEdit} onClick={() => setDiscardConfirm(true)}>
              Discard
            </Button>
          </div>
        </section>
      ) : null}

      {effectiveVersion && configuration ? (
        <PlanConsistencyNotice
          warnings={warnings}
          acknowledged={acknowledged === fingerprint}
          acting={!canEdit}
          onAcknowledge={ended ? undefined : () => void acknowledge()}
          onAdjustPlan={() => void adjustPlan()}
          planTo={planPath}
          configureTo={`/clients/${relationshipId}/settings#coaching`}
          showPlanLink={!ended}
          showConfigureLink={!ended}
        />
      ) : null}

      {body}

      {discardConfirm && draft ? (
        <div
          className="modal-scrim"
          role="presentation"
          onClick={() => setDiscardConfirm(false)}
        >
          <dialog
            className="modal-card"
            open
            aria-labelledby="discard-draft-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="discard-draft-title">Discard draft v{draft.versionNumber}?</h2>
            <p className="muted">This cannot be undone.</p>
            <div className="button-row">
              <Button
                variant="secondary"
                onClick={() => setDiscardConfirm(false)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={acting}
                onClick={() => void discardDraft()}
              >
                Discard draft
              </Button>
            </div>
          </dialog>
        </div>
      ) : null}

      {picker ? (
        <TemplatePicker
          title={picker === "replace" ? "Replace from template" : "Start from a template"}
          confirmLabel={picker === "replace" ? "Continue" : "Use this template"}
          busy={acting}
          relationshipId={relationshipId}
          clientName={firstName || "Your client"}
          onPick={pickTemplate}
          onClose={() => setPicker(null)}
        />
      ) : null}

      {assign && header ? (
        <AssignPlanModal
          relationshipId={relationshipId}
          planId={assign.planId}
          versionId={assign.versionId}
          content={assign.content}
          planTitle={
            draft && draft.planId === assign.planId
              ? draft.title
              : effectivePlan?.title ?? "Plan"
          }
          traineeName={header.traineeDisplayName}
          traineeTimezone={timezone}
          trainerTimezone={me?.timezone ?? null}
          activePlan={
            effectivePlan && effectiveVersion && effectiveVersion.id !== assign.versionId
              ? {
                  title: effectivePlan.title,
                  versionNumber: effectiveVersion.versionNumber,
                  content: effectiveVersion.content,
                }
              : null
          }
          issues={publishIssues(
            assign.content,
            configuration
              ? {
                  sessionsPerWeek: configuration.workout.sessionsPerWeek,
                  mealsPerDay: configuration.nutrition.mealsPerDay,
                }
              : null,
          )}
          ended={ended}
          online={online}
          forcePartialReminders={forcePartialReminders}
          onClose={closeAssign}
          onAssigned={() => {
            closeAssign();
            setDraftEpoch((value) => value + 1);
            setMessage("Plan published and scheduled.");
            reloadWorkspace();
          }}
          onPartialReminders={(info) => {
            closeAssign();
            setDraftEpoch((value) => value + 1);
            setPartialFailure({
              planTitle: info.planTitle,
              startLocalDate: info.startLocalDate,
            });
            reloadWorkspace();
          }}
        />
      ) : null}

      {partialFailure && header ? (
        <AssignPartialFailureModal
          planTitle={partialFailure.planTitle}
          traineeFirstName={firstName}
          traineeGender={header.traineeProfile?.gender}
          startLocalDate={partialFailure.startLocalDate}
          onLater={() => {
            setPartialFailure(null);
            if (searchParams.get("assignPartial")) {
              const next = new URLSearchParams(searchParams);
              next.delete("assignPartial");
              setSearchParams(next, { replace: true });
            }
            setMessage("Plan published. Set reminders later from Configuration.");
          }}
          onRetry={() => {
            setPartialFailure(null);
            if (searchParams.get("assignPartial")) {
              const next = new URLSearchParams(searchParams);
              next.delete("assignPartial");
              setSearchParams(next, { replace: true });
            }
            setMessage("Reminders will retry from Configuration.");
          }}
        />
      ) : null}

      {showDietScopeDemo && header ? (
        <DietScopePicker
          value="today_onward"
          onChange={() => undefined}
          preview={{ status: "ready", changing: ["Lunch"], protectedMeals: ["Breakfast"], total: 2 }}
          today={formatLocalDate(new Date(), timezone)}
          changeSummary={`${effectivePlan?.title ?? "Plan"} · Nutrition adjustment for ${traineeName}`}
          asModal
          onCancel={() => {
            const next = new URLSearchParams(searchParams);
            next.delete("dietScope");
            setSearchParams(next, { replace: true });
          }}
          onApply={() => {
            const next = new URLSearchParams(searchParams);
            next.delete("dietScope");
            setSearchParams(next, { replace: true });
            setMessage("Diet change applied.");
          }}
        />
      ) : null}
    </div>
  );
}
