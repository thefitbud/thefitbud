import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { View } from "react-native";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type {
  BulkResolveItemResult,
  ExceptionDetail,
  MealAssignment,
  WorkoutAssignment,
} from "@fitbud/contracts";
import { deviceTimeZone, formatPersonName } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { ErrorBanner } from "../components/ErrorBanner";
import { Glyph } from "../components/Glyph";
import { HeaderBack } from "../components/HeaderBack";
import { Mast, SectionTitle } from "../components/Mast";
import { Notice } from "../components/Notice";
import { Screen } from "../components/Screen";
import { Snackbar } from "../components/Snackbar";
import { StateHero } from "../components/StateHero";
import { StatRow } from "../components/StatRow";
import { Text } from "../components/Text";
import { createIdempotencyKey } from "../lib/idempotency";
import {
  addDays,
  localDateInTimezone,
  startOfWeekMonday,
  weekDatesFrom,
} from "../lib/dates";
import { plannedRowsFromAssignment } from "../lib/plannedMealItems";
import { reportError } from "../lib/reportError";
import {
  ThemeScope,
  createThemedStyles,
  useTheme,
} from "../providers/ThemeProvider";
import { stage1Api } from "../lib/stage1Api";
import { clientStatusApi } from "./clientStatus/api";
import { labelFor } from "./labels";
import {
  buildReviewSheetCardModel,
  coachingWeekNumber,
  type ReviewSheetCardModel,
} from "./reviewSheetContent";
import { ReviewActions, type ReviewActionsState } from "./review/ReviewActions";
import { ReviewCard } from "./review/ReviewCard";
import { ItemStepper, ReviewIdentity } from "./review/ReviewHeader";
import { BulkResolveSheet } from "./sheets/BulkResolveSheet";
import { canResolveSeveral, type BulkItem } from "./sheets/bulkResolveModel";
import { NoteSheet, type NoteSaveInput } from "./sheets/NoteSheet";
import { NudgeSheet } from "./sheets/NudgeSheet";
import { ResolveSheet, type ResolveOutcome } from "./sheets/ResolveSheet";
import { isAlreadyResolved, isResolveConflict } from "./sheets/resolveRecovery";
import { firstNameOf } from "./sheets/exceptionSheetContent";
import {
  BACK_TO_NEEDS_YOU,
  NOT_FOUND_BODY,
  NOT_FOUND_TITLE,
  civilDayLine,
  endedBannerText,
  exceptionAgeMinutes,
  exceptionHeaderSubtitle,
  exceptionReviewStatus,
  isNetworkFailure,
  isNotFound,
  offlineBannerText,
  resolvedBannerText,
  resolvedOutcomePhrase,
  notedStateLine,
  type ExceptionReviewStatus,
} from "./sheets/exceptionStateContent";
import {
  exceptionWeekModel,
  type ExceptionWeekModel,
} from "./sheets/exceptionWeek";
import {
  isNudgeableExceptionType,
  nudgeTargetFromException,
} from "./sheets/nudgeContent";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  trainerCacheEpoch,
  writeClientMeta,
  type ClientMeta,
} from "./cache";
import {
  dropReviewItem,
  readReviewItem,
  storeReviewItem,
} from "./reviewItemCache";
import { openContextualWhatsApp } from "./whatsapp";
import {
  canGoNextReviewSheet,
  canGoPrevReviewSheet,
  reviewSheetItemLabel,
  reviewSheetItemsForRelationship,
  stepReviewSheetIndex,
} from "./reviewSheetNav";

type Props = {
  exceptionId: string;
  /** The client's name when the opener already has it (client page). */
  displayName?: string;
  onBack: () => void;
  onOpenClient: (relationshipId: string) => void;
};

type BodyProps = Props & {
  /** The client's items in Attention order, once read; statuses are kept up. */
  queue: BulkItem[] | null;
  onQueue: Dispatch<SetStateAction<BulkItem[] | null>>;
  onStep: (exceptionId: string) => void;
};

type ClientInfo = {
  name: string;
  zone: string | null;
  whatsappE164: string | null;
  goalShort: string | null;
  startedAt: string | null;
  endedAt: string | null;
};

/**
 * TM-04a, TM-04d–TM-04l: the trainer's exception review. Mark reviewed, then
 * Resolve (only the trainer resolves; the API resolves an acknowledged item),
 * Nudge as a FitBud push, and the ⋯ menu (note, WhatsApp redirect, profile).
 * Not found, offline and ended are their own states; a resolved item and an
 * ended client are read only. Follows the system theme (Z12-51).
 */
export function ExceptionReviewScreen(props: Props) {
  // MFX-9b: the screen steps through the client's open items in place. The
  // queue is read once (Attention order) and kept for the visit, so an item
  // resolved on the way stays reachable, read only. Stepping only changes
  // which item is shown; it never notes or resolves anything.
  const [currentId, setCurrentId] = useState(props.exceptionId);
  const [queue, setQueue] = useState<BulkItem[] | null>(null);
  return (
    <ThemeScope scheme="system">
      <ExceptionReviewBody
        key={currentId}
        {...props}
        exceptionId={currentId}
        queue={queue}
        onQueue={setQueue}
        onStep={setCurrentId}
      />
    </ThemeScope>
  );
}

function mealKcalOf(meal: MealAssignment | null): number | null {
  if (!meal) return null;
  const sum = plannedRowsFromAssignment(meal).reduce(
    (total, row) => total + (row.kcalPreview ?? 0),
    0,
  );
  return sum > 0 ? sum : null;
}

function infoFromMeta(meta: ClientMeta | null): ClientInfo | null {
  if (!meta || meta.name == null) return null;
  return {
    name: meta.name,
    zone: meta.timeZone,
    whatsappE164: meta.whatsappE164,
    goalShort: meta.goalShort,
    startedAt: meta.startedAt,
    endedAt: meta.endedAt,
  };
}

function ExceptionReviewBody({
  exceptionId,
  displayName,
  onBack,
  onOpenClient,
  queue,
  onQueue,
  onStep,
}: BodyProps) {
  const { api, me } = useAuth();
  const styles = useStyles();
  const trainerZone = deviceTimeZone();
  // Z14-3: an item the review sheet already loaded, and its client's header
  // cache entry, paint at once; the reads below refresh underneath.
  const [kept] = useState(() => readReviewItem(exceptionId));
  const [keptInfo] = useState(() =>
    kept
      ? infoFromMeta(readClientMeta(kept.bundle.detail.coachingRelationshipId))
      : null,
  );
  const painted = useRef(kept != null);
  // The kept copy can predate a bulk resolve; the queue has the newer status.
  const [detail, setDetail] = useState<ExceptionDetail | null>(() => {
    if (!kept) return null;
    const known = queue?.find((item) => item.id === exceptionId)?.status;
    return { ...kept.bundle.detail, status: known ?? kept.bundle.detail.status };
  });
  const [card, setCard] = useState<ReviewSheetCardModel | null>(() =>
    kept
      ? buildReviewSheetCardModel({
          detail: kept.bundle.detail,
          ageMinutes: exceptionAgeMinutes(kept.bundle.detail),
          workout: kept.bundle.workout,
          meal: kept.bundle.meal,
          mealKcal: mealKcalOf(kept.bundle.meal),
          timeZone: keptInfo?.zone ?? undefined,
        })
      : null,
  );
  const [week, setWeek] = useState<ExceptionWeekModel | null>(null);
  const [client, setClient] = useState<ClientInfo | null>(keptInfo);
  const [loading, setLoading] = useState(kept == null);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // "unknown" until the client workspace answers: live actions stay hidden
  // so an ended client is never offered Mark reviewed, Resolve, Note or Nudge.
  const [coaching, setCoaching] = useState<"unknown" | "active" | "ended">(
    keptInfo ? (keptInfo.endedAt ? "ended" : "active") : "unknown",
  );
  const [notFound, setNotFound] = useState(false);
  const [offline, setOffline] = useState(false);
  // The outcome the trainer just chose: the exception read does not carry it.
  const [resolvedOutcome, setResolvedOutcome] = useState<ResolveOutcome | null>(
    null,
  );
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  // One idempotency key per composer session, reused when Save is retried.
  const noteKey = useRef<string | null>(null);
  // One key per Noted / Resolve attempt, reused on a retry of the same press.
  const ackKey = useRef<string | null>(null);
  const resolveKey = useRef<string | null>(null);

  const shownStatus = detail?.status ?? null;
  const latestStatus = useRef(shownStatus);
  latestStatus.current = shownStatus;
  // Only the latest load may answer: an older read can predate a bulk resolve.
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    // Only a load with nothing on screen shows the loading state; a refresh
    // (or the reload after an action) works underneath.
    if (!painted.current) setLoading(true);
    setError(null);
    setNotFound(false);
    const cacheEpoch = trainerCacheEpoch();
    let result: ExceptionDetail;
    try {
      result = await api.getException(exceptionId);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      if (isNotFound(err)) {
        setDetail(null);
        setNotFound(true);
      } else if (isNetworkFailure(err)) {
        setOffline(true);
      } else {
        if (!(err instanceof ApiClientError)) {
          reportError("trainer.exception.load", err);
        }
        setError(
          userFacingMessage(err, {
            fallback: "Something went wrong on our side. Try again.",
          }),
        );
      }
      setLoading(false);
      return;
    }
    if (seq !== loadSeq.current) return;
    setDetail(result);
    onQueue((items) =>
      items?.some((item) => item.id === exceptionId && item.status !== result.status)
        ? items.map((item) =>
            item.id === exceptionId ? { ...item, status: result.status } : item,
          )
        : items,
    );
    setOffline(false);
    const relationshipId = result.coachingRelationshipId;
    // One parallel round for everything else: the client header, the source
    // assignment and the week strip. The week uses the cached client zone (or
    // the trainer's own) so it need not wait for the workspace.
    const weekZone = readClientMeta(relationshipId)?.timeZone ?? trainerZone;
    const weekToday = localDateInTimezone(weekZone);
    const weekFrom = startOfWeekMonday(weekToday);
    const weekTo = addDays(weekFrom, 6);
    const [workspaceRead, sourceRead, weekRead] = await Promise.all([
      api.getClientWorkspace(relationshipId).then(
        (workspace) => ({ ok: true as const, workspace }),
        (err: unknown) => ({ ok: false as const, err }),
      ),
      (async (): Promise<{
        workout: WorkoutAssignment | null;
        meal: MealAssignment | null;
      }> => {
        // The card's Planned row is context: a failed read drops that row,
        // never the review itself.
        try {
          if (result.sourceEntityType === "workout_assignment") {
            return {
              workout: await api.getWorkoutAssignment(result.sourceEntityId),
              meal: null,
            };
          }
          if (result.sourceEntityType === "meal_assignment") {
            return {
              workout: null,
              meal: await api.getMealAssignment(result.sourceEntityId),
            };
          }
        } catch (err) {
          if (!isNetworkFailure(err))
            reportError("trainer.exception.source", err);
        }
        return { workout: null, meal: null };
      })(),
      result.status === "resolved"
        ? Promise.resolve(null)
        : Promise.all([
            api.listWorkoutAssignments(relationshipId, {
              fromDate: weekFrom,
              toDate: weekTo,
            }),
            api.listMealAssignments(relationshipId, {
              fromDate: weekFrom,
              toDate: weekTo,
            }),
          ]).catch((err: unknown) => {
            if (!isNetworkFailure(err))
              reportError("trainer.exception.week", err);
            return null;
          }),
    ]);
    if (seq !== loadSeq.current) return;
    let info: ClientInfo | null = null;
    if (workspaceRead.ok) {
      const header = workspaceRead.workspace.header;
      writeClientMeta(
        relationshipId,
        clientMetaFromWorkspaceHeader(header),
        cacheEpoch,
      );
      info = {
        name: header.traineeDisplayName,
        zone: header.traineeTimezone ?? null,
        whatsappE164: header.clientWhatsappE164 ?? null,
        goalShort: header.goalShort ?? null,
        startedAt: header.startedAt ?? null,
        endedAt: header.endedAt ?? null,
      };
      setClient(info);
      setCoaching(info.endedAt ? "ended" : "active");
    } else {
      // Ended-ness is unknown: keep live actions hidden until a retry works.
      setCoaching("unknown");
      if (isNetworkFailure(workspaceRead.err)) {
        setOffline(true);
      } else {
        reportError("trainer.exception.workspace", workspaceRead.err);
        setError("Couldn't check the client's status. Try again.");
      }
    }
    storeReviewItem(
      { detail: result, workout: sourceRead.workout, meal: sourceRead.meal },
      cacheEpoch,
    );
    setCard(
      buildReviewSheetCardModel({
        detail: result,
        ageMinutes: exceptionAgeMinutes(result),
        workout: sourceRead.workout,
        meal: sourceRead.meal,
        mealKcal: mealKcalOf(sourceRead.meal),
        timeZone: info?.zone ?? undefined,
      }),
    );
    if (info && !info.endedAt && result.status !== "resolved" && weekRead) {
      const zone = info.zone ?? trainerZone;
      const today = localDateInTimezone(zone);
      const start = startOfWeekMonday(today);
      setWeek(
        exceptionWeekModel({
          dates: weekDatesFrom(start),
          today,
          workouts: weekRead[0].items,
          meals: weekRead[1].items,
        }),
      );
    } else {
      setWeek(null);
    }
    painted.current = true;
    setLoading(false);
  }, [api, exceptionId, onQueue, trainerZone]);

  useEffect(() => {
    void load();
  }, [load]);

  async function noted() {
    setActing(true);
    setError(null);
    ackKey.current ??= createIdempotencyKey();
    try {
      await api.acknowledgeException(exceptionId, {}, ackKey.current);
      ackKey.current = null;
      dropReviewItem(exceptionId);
      await load();
    } catch (err) {
      if (isNetworkFailure(err)) {
        setOffline(true);
      } else {
        if (!(err instanceof ApiClientError)) {
          reportError("trainer.exception.acknowledge", err);
        }
        setError(
          userFacingMessage(err, {
            fallback: "Something went wrong on our side. Try again.",
          }),
        );
      }
    } finally {
      setActing(false);
    }
  }

  async function undoNoted() {
    setActing(true);
    setError(null);
    try {
      await api.undoExceptionAcknowledge(exceptionId, createIdempotencyKey());
      dropReviewItem(exceptionId);
      await load();
    } catch (err) {
      if (isNetworkFailure(err)) {
        setOffline(true);
      } else {
        if (!(err instanceof ApiClientError)) {
          reportError("trainer.exception.undo", err);
        }
        setError(
          userFacingMessage(err, {
            fallback: "Something went wrong on our side. Try again.",
          }),
        );
      }
    } finally {
      setActing(false);
    }
  }

  async function resolve(input: {
    outcome: ResolveOutcome | null;
    note: string | null;
  }) {
    setActing(true);
    setError(null);
    setResolveError(null);
    resolveKey.current ??= createIdempotencyKey();
    ackKey.current ??= createIdempotencyKey();
    try {
      // The API resolves an acknowledged item only: an item still open is
      // noted first, as the review sheet does. Both calls reuse their keys.
      if (
        detail &&
        (detail.status === "detected" || detail.status === "active")
      ) {
        await api.acknowledgeException(exceptionId, {}, ackKey.current);
        ackKey.current = null;
      }
      await api.resolveException(
        exceptionId,
        {
          note: input.note,
          interventionKind: "resolve",
          ...(input.outcome ? { outcome: input.outcome } : {}),
        },
        resolveKey.current,
      );
      resolveKey.current = null;
      dropReviewItem(exceptionId);
      setResolvedOutcome(input.outcome);
      setResolveOpen(false);
      await load();
    } catch (err) {
      if (isNetworkFailure(err)) {
        setResolveOpen(false);
        setOffline(true);
      } else if (
        isResolveConflict(err) &&
        (await isAlreadyResolved((id) => api.getException(id), exceptionId))
      ) {
        // A lost success: the item is resolved, so this is success, not an error.
        resolveKey.current = null;
        dropReviewItem(exceptionId);
        setResolvedOutcome(input.outcome);
        setResolveOpen(false);
        await load();
      } else {
        if (!(err instanceof ApiClientError)) {
          reportError("trainer.exception.resolve", err);
        }
        setResolveError(
          userFacingMessage(err, {
            fallback: "Something went wrong on our side. Try again.",
          }),
        );
      }
    } finally {
      setActing(false);
    }
  }

  async function saveNote(input: NoteSaveInput) {
    if (!detail) return;
    setActing(true);
    setNoteError(null);
    noteKey.current ??= createIdempotencyKey();
    try {
      await api.createTrainerNote(
        detail.coachingRelationshipId,
        input,
        noteKey.current,
      );
      noteKey.current = null;
      setNoteOpen(false);
      setToast(
        input.visibility === "client"
          ? `Shown on ${firstNameOf(client?.name) || "your client"}'s Today`
          : "Saved privately",
      );
    } catch (err) {
      if (isNetworkFailure(err)) {
        setNoteOpen(false);
        setOffline(true);
      } else {
        if (!(err instanceof ApiClientError)) {
          reportError("trainer.exception.note", err);
        }
        setNoteError(
          userFacingMessage(err, {
            fallback: "Something went wrong on our side. Try again.",
          }),
        );
      }
    } finally {
      setActing(false);
    }
  }

  const relationshipForQueue = detail?.coachingRelationshipId ?? null;
  useEffect(() => {
    if (queue || !relationshipForQueue) return;
    let cancelled = false;
    void (async () => {
      try {
        const groups = await stage1Api(api).getAttentionGroups();
        if (cancelled) return;
        onQueue(
          reviewSheetItemsForRelationship(
            groups.groups,
            relationshipForQueue,
          ).map((item) =>
            // The list may have been read before this item was noted or resolved.
            item.id === exceptionId
              ? { ...item, status: latestStatus.current ?? item.status }
              : item,
          ),
        );
      } catch (err) {
        // The pager is an extra: without the list the screen simply has no
        // Next / Previous. Nothing to show the trainer.
        if (!isNetworkFailure(err)) reportError("trainer.exception.queue", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, exceptionId, queue, relationshipForQueue, onQueue]);

  // A bulk answer or Undo can land after the trainer stepped to another item
  // it covers: that item takes the new status, then reads itself again.
  const queueStatus = queue?.find((item) => item.id === exceptionId)?.status ?? null;
  const lastQueueStatus = useRef(queueStatus);
  useEffect(() => {
    const before = lastQueueStatus.current;
    lastQueueStatus.current = queueStatus;
    if (!before || !queueStatus || before === queueStatus) return;
    if (shownStatus === queueStatus) return;
    setDetail((item) => (item ? { ...item, status: queueStatus } : item));
    void load();
  }, [load, queueStatus, shownStatus]);

  function setQueueStatuses(statuses: ReadonlyMap<string, BulkItem["status"]>) {
    onQueue(
      (items) =>
        items?.map((item) => ({
          ...item,
          status: statuses.get(item.id) ?? item.status,
        })) ?? null,
    );
    const own = statuses.get(exceptionId);
    if (own) setDetail((item) => (item ? { ...item, status: own } : item));
    for (const id of statuses.keys()) dropReviewItem(id);
  }

  function bulkResolved(results: BulkResolveItemResult[], outcome: ResolveOutcome) {
    // Already resolved or gone items leave the open list too.
    const done = results.filter(
      (result) =>
        result.status === "resolved" || result.reason !== "incompatible_type",
    );
    setQueueStatuses(new Map(done.map((result) => [result.id, "resolved"])));
    if (results.some((row) => row.id === exceptionId && row.status === "resolved")) {
      setResolvedOutcome(outcome);
    }
    void load();
  }

  function bulkRestored(items: BulkItem[]) {
    setQueueStatuses(new Map(items.map((item) => [item.id, item.status])));
    if (items.some((item) => item.id === exceptionId)) setResolvedOutcome(null);
    void load();
  }

  if (notFound) {
    return (
      <Screen v3 chrome="app" title="Exception" showHeader={false}>
        <HeaderBack onPage onPress={onBack} testID="exception-back" />
        <View testID="exception-not-found">
          <StateHero
            icon="check"
            tone="good"
            title={NOT_FOUND_TITLE}
            body={NOT_FOUND_BODY}
            style={styles.gone}
          >
            <Button
              label={BACK_TO_NEEDS_YOU}
              variant="tint"
              onPress={onBack}
              style={styles.goneAction}
            />
          </StateHero>
        </View>
      </Screen>
    );
  }

  const ended = coaching === "ended";
  const status: ExceptionReviewStatus | null = detail
    ? exceptionReviewStatus(detail.status, ended)
    : null;
  // MFX-9a: a name passed by the opener shows at once and is kept when the
  // client read lands; with neither, the skeleton stays (never a "?" avatar).
  const knownName = client?.name || displayName || "";
  const name = formatPersonName(knownName);
  const first = firstNameOf(knownName);
  const nudgeable = detail ? isNudgeableExceptionType(detail.type) : false;
  const live = coaching === "active" && status != null && status !== "resolved";
  const disabled = offline || acting;
  const title = detail ? labelFor("exception_type", detail.type) : null;
  const actionsState: ReviewActionsState | null =
    status === "open"
      ? "open"
      : status === "reviewed"
        ? "noted"
        : status === "resolved"
          ? "resolved"
          : status === "ended"
            ? "ended"
            : null;
  const queueIndex = queue
    ? queue.findIndex((item) => item.id === exceptionId)
    : -1;
  const pagerTotal = queue && queueIndex >= 0 ? queue.length : 0;
  const stepTo = (delta: -1 | 1) => {
    if (!queue) return;
    const next = queue[stepReviewSheetIndex(queueIndex, queue.length, delta)]?.id;
    if (next && next !== exceptionId) onStep(next);
  };
  const openNudge = () => setNudgeOpen(true);
  const openResolve = () => {
    setResolveError(null);
    resolveKey.current = null;
    setResolveOpen(true);
  };
  const openNote = () => {
    setNoteError(null);
    noteKey.current = null;
    setNoteOpen(true);
  };
  const stateLine =
    detail && status === "resolved"
      ? resolvedBannerText(
          detail,
          trainerZone,
          undefined,
          resolvedOutcomePhrase(resolvedOutcome, first),
        )
      : status === "reviewed"
        ? notedStateLine(detail?.acknowledgedAt ?? null, trainerZone)
        : null;

  return (
    <Screen v3 chrome="app" title={title ?? "Exception"} showHeader={false}>
      <View testID="exception-review">
        <Mast
          plain
          title={title ?? "Exception"}
          leading={
            <HeaderBack onPage onPress={onBack} testID="exception-back" />
          }
        />

        {offline ? (
          <Notice
            icon="cloudAlert"
            text={offlineBannerText(Boolean(detail))}
            actionLabel="Try again"
            onAction={() => {
              void load();
            }}
            style={styles.notice}
          />
        ) : null}
        {detail && status === "ended" ? (
          <Notice
            icon="lock"
            text={endedBannerText(first, client?.endedAt ?? null, trainerZone)}
            style={styles.notice}
          />
        ) : null}
        {error ? <ErrorBanner message={error} /> : null}

        {!detail ? (
          loading ? (
            <LoadingSkeleton />
          ) : null
        ) : !knownName.trim() ? (
          // No name from the opener or the client read: never an identity row
          // with a "?" avatar. Skeleton while loading; if the client read
          // failed, only the retry the banner above explains.
          loading ? (
            <LoadingSkeleton />
          ) : coaching === "unknown" && !offline ? (
            <View style={styles.stack}>
              <Button
                label="Try again"
                variant="secondary"
                onPress={() => {
                  void load();
                }}
              />
            </View>
          ) : null
        ) : (
          <View style={styles.stack}>
            <ReviewIdentity
              name={name}
              muted={ended}
              onOpenProfile={
                detail.coachingRelationshipId
                  ? () => onOpenClient(detail.coachingRelationshipId)
                  : undefined
              }
              subtitle={exceptionHeaderSubtitle({
                goalShort: client?.goalShort ?? null,
                weekNumber: coachingWeekNumber(client?.startedAt),
                ageLabel: null,
                endedDay:
                  ended && client?.endedAt
                    ? civilDayLine(client.endedAt, trainerZone)
                    : null,
              })}
              right={
                pagerTotal > 1 ? (
                  <ItemStepper
                    tone="card"
                    label={reviewSheetItemLabel(queueIndex, pagerTotal)}
                    canPrev={!acting && canGoPrevReviewSheet(queueIndex)}
                    canNext={
                      !acting && canGoNextReviewSheet(queueIndex, pagerTotal)
                    }
                    onPrev={() => stepTo(-1)}
                    onNext={() => stepTo(1)}
                    testIDs={{
                      root: "exception-pager",
                      prev: "exception-prev-item",
                      label: "exception-pager-label",
                      next: "exception-next-item",
                    }}
                  />
                ) : undefined
              }
            />

            {card ? (
              <ReviewCard
                card={card}
                noted={status === "reviewed"}
                resolved={status === "resolved"}
                muted={ended}
              />
            ) : null}

            {actionsState && (live || actionsState === "resolved") ? (
              <ReviewActions
                state={actionsState}
                firstName={first}
                remindable={nudgeable}
                disabled={disabled}
                acting={acting}
                stateLine={stateLine}
                onRemind={openNudge}
                onNoted={() => {
                  void noted();
                }}
                onResolve={openResolve}
                onResolveSeveral={
                  canResolveSeveral(queue ?? [])
                    ? () => setBulkOpen(true)
                    : undefined
                }
                onUndo={
                  actionsState === "noted"
                    ? () => {
                        void undoNoted();
                      }
                    : undefined
                }
                onAddNote={openNote}
                onWhatsApp={() => {
                  // A wa.me chat with no template; the trainer sends it.
                  void openContextualWhatsApp({
                    phoneE164: client?.whatsappE164 ?? null,
                  });
                }}
                testIdPrefix="exception"
              />
            ) : null}

            {week && !ended ? <WeekCard week={week} /> : null}

            {coaching === "unknown" && !offline && !loading ? (
              <Button
                label="Try again"
                variant="secondary"
                onPress={() => {
                  void load();
                }}
              />
            ) : null}
          </View>
        )}
      </View>

      {detail ? (
        <>
          <ResolveSheet
            visible={resolveOpen}
            detail={detail}
            traineeDisplayName={client?.name ?? ""}
            acting={acting}
            errorMessage={resolveError}
            onDismiss={() => setResolveOpen(false)}
            onConfirm={(input) => {
              void resolve(input);
            }}
          />
          {bulkOpen && queue ? (
            <BulkResolveSheet
              relationshipId={detail.coachingRelationshipId}
              traineeDisplayName={knownName}
              items={queue.filter((item) => item.status !== "resolved")}
              initialSelectedId={exceptionId}
              offline={offline}
              onDismiss={() => setBulkOpen(false)}
              onOpenItem={(id) => {
                setBulkOpen(false);
                if (id !== exceptionId) onStep(id);
              }}
              onResolved={bulkResolved}
              onRestored={bulkRestored}
              onEnded={() => {
                setBulkOpen(false);
                void load();
              }}
            />
          ) : null}
          <NoteSheet
            visible={noteOpen}
            traineeDisplayName={client?.name ?? ""}
            acting={acting}
            errorMessage={noteError}
            onDismiss={() => setNoteOpen(false)}
            onSave={(input) => {
              void saveNote(input);
            }}
          />
          <NudgeSheet
            visible={nudgeOpen}
            target={nudgeTargetFromException(detail)}
            traineeDisplayName={client?.name ?? ""}
            clientTimeZone={client?.zone ?? null}
            trainerDisplayName={me?.trainerProfile?.displayName ?? null}
            api={clientStatusApi(api)}
            onDismiss={() => setNudgeOpen(false)}
            onSent={(line) => {
              setNudgeOpen(false);
              setToast(line);
            }}
          />
        </>
      ) : null}
      {toast ? (
        <Snackbar
          message={toast}
          leadingCheck
          onDismiss={() => setToast(null)}
        />
      ) : null}
    </Screen>
  );
}

const DAY_SPOKEN = {
  done: "done",
  missed: "missed",
  today: "today",
  upcoming: "planned",
  rest: "nothing planned",
} as const;

function WeekCard({ week }: { week: ExceptionWeekModel }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View testID="exception-week" style={styles.week}>
      <SectionTitle title="This week" right={week.range} />
      <Card>
        <View style={styles.weekDays}>
          {week.days.map((day) => (
            <View
              key={day.date}
              style={styles.weekDay}
              accessible
              accessibilityLabel={`${day.letter}: ${DAY_SPOKEN[day.mark]}`}
            >
              <Text variant="caption">{day.letter}</Text>
              <View
                style={[
                  styles.mark,
                  day.mark === "done"
                    ? styles.markDone
                    : day.mark === "missed"
                      ? styles.markMissed
                      : day.mark === "today"
                        ? styles.markToday
                        : day.mark === "upcoming"
                          ? styles.markUpcoming
                          : null,
                ]}
              >
                {day.mark === "done" ? (
                  <Glyph name="check" size={16} color={colors.onSolid} />
                ) : day.mark === "missed" ? (
                  <Glyph name="close" size={16} color={colors.crit} />
                ) : day.mark === "rest" ? (
                  <Glyph name="minus" size={14} color={colors.ink3} />
                ) : null}
              </View>
            </View>
          ))}
        </View>
        <StatRow
          style={styles.weekTotals}
          items={[
            {
              label: "workouts",
              value: `${week.workoutsDone} of ${week.workoutsPlanned}`,
            },
            {
              label: "meals",
              value: `${week.mealsLogged} of ${week.mealsPlanned}`,
            },
          ]}
        />
      </Card>
    </View>
  );
}

/** Placeholder cards while the exception loads. */
function LoadingSkeleton() {
  const styles = useStyles();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading exception"
      style={styles.stack}
    >
      <View style={styles.skelHead}>
        <View style={styles.skelAvatar} />
        <View style={styles.skelLines}>
          <View style={[styles.skelBar, { width: "45%" }]} />
          <View style={[styles.skelBar, { width: "65%" }]} />
        </View>
      </View>
      <Card style={styles.skelLines}>
        <View style={[styles.skelBar, { width: "70%" }]} />
        <View style={[styles.skelBar, { width: "90%" }]} />
        <View style={[styles.skelBar, { width: "60%" }]} />
      </Card>
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  stack: { gap: 14 },
  notice: { marginBottom: 14 },
  week: { marginTop: 4 },
  weekDays: { flexDirection: "row" },
  weekDay: { alignItems: "center", flex: 1, gap: 6 },
  mark: {
    alignItems: "center",
    backgroundColor: t.colors.fill,
    borderRadius: 11,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  markDone: { backgroundColor: t.colors.solid },
  markMissed: { backgroundColor: t.colors.critTint },
  markToday: {
    backgroundColor: t.colors.brandTint,
    borderColor: t.colors.currentEdge,
    borderWidth: 1.5,
  },
  markUpcoming: {
    backgroundColor: "transparent",
    borderColor: t.colors.inputEdge,
    borderWidth: 1.5,
  },
  weekTotals: { marginTop: 15 },
  gone: { paddingTop: 72 },
  goneAction: { alignSelf: "stretch", marginTop: 18 },
  skelHead: { alignItems: "center", flexDirection: "row", gap: 12 },
  skelAvatar: {
    backgroundColor: t.colors.skel1,
    borderRadius: 21,
    height: 42,
    width: 42,
  },
  skelLines: { flex: 1, gap: 10 },
  skelBar: { backgroundColor: t.colors.skel1, borderRadius: 7, height: 14 },
}));
