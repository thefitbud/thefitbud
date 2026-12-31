import { useCallback, useMemo, useRef, useState } from "react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { TrainerCheckinInboxItem, TrainerCheckinInboxSegment } from "@fitbud/contracts";
import { deviceTimeZone, formatCivilDate } from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/ErrorBanner";
import { Mast } from "../components/Mast";
import { Snackbar } from "../components/Snackbar";
import { localDateInTimezone } from "../lib/dates";
import { createIdempotencyKey } from "../lib/idempotency";
import { reportError } from "../lib/reportError";
import { scheduleUndoable, type UndoableAction } from "./attentionCards";
import {
  clientMetaFromWorkspaceHeader,
  readClientMeta,
  readTrainerCache,
  trainerCacheEpoch,
  writeClientMeta,
  writeTrainerCache,
} from "./cache";
import { CheckinsList, type SectionState } from "./checkinsList/List";
import {
  buildCheckinListModel,
  type CheckinRow,
  type CheckinSection,
} from "./checkinsList/model";
import { UpdatingLine, useRefreshWhenActive } from "./keptTab";
import { usePagedList, type PagedList } from "./usePagedList";
import { openContextualWhatsApp } from "./whatsapp";

/**
 * The first page of the check-ins to review and the overdue ones (Z14-3).
 * `inbox` holds both lists (a row's own status says which); later pages and
 * the sections below them are not cached.
 */
type CheckinsSnapshot = {
  inbox: TrainerCheckinInboxItem[];
  cursors?: { to_review: string | null; overdue: string | null };
  savedAt: string;
};

/** D-W14-26: 30 per page. */
const PAGE_SIZE = 30;
/** The whole inbox comes newest first, so one page holds every open check-in. */
const DUE_PAGE_SIZE = 50;

function isOfflineError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof ApiClientError) return err.status === 0;
  return false;
}

function inboxKey(item: TrainerCheckinInboxItem): string {
  return item.checkin.id;
}

const CACHE_KEY = "trainer:checkins";

type Props = {
  /** False while another tab is showing; the tab stays mounted (Z14-3). */
  active?: boolean;
  /** Bumped when a detail screen closes: refresh underneath whatever the age. */
  returnNonce?: number;
  onReviewCheckin: (item: TrainerCheckinInboxItem) => void;
  /** Avatar tap on a row: opens the client's profile (Z14-19). */
  onOpenClient?: (relationshipId: string) => void;
};

function sectionState(list: PagedList<TrainerCheckinInboxItem>): SectionState {
  return {
    loading: list.loading,
    error: list.error,
    hasMore: list.hasMore,
    loadingMore: list.loadingMore,
    moreError: list.moreError,
    onMore: list.loadMore,
    onRetry: list.error ? list.refreshQuietly : list.retryMore,
  };
}

export function CheckinsTab({
  active = true,
  returnNonce = 0,
  onReviewCheckin,
  onOpenClient,
}: Props) {
  const { api, refreshSession } = useAuth();
  const trainerZone = deviceTimeZone();
  // Z14-3: paint the last inbox at once, refresh underneath.
  const [initialSnapshot] = useState(() =>
    readTrainerCache<CheckinsSnapshot>(CACHE_KEY),
  );
  const lastLoadedAt = useRef(0);
  const [opened, setOpened] = useState<ReadonlySet<CheckinSection>>(new Set());
  const [toast, setToast] = useState<{ text: string; undo: boolean } | null>(null);
  const [heldIds, setHeldIds] = useState<ReadonlySet<string>>(new Set());
  const undoRef = useRef<UndoableAction | null>(null);
  const heldRowRef = useRef<CheckinRow | null>(null);
  // The two snapshot halves are written together once both first pages are in.
  const firstPages = useRef<{
    to_review?: { items: TrainerCheckinInboxItem[]; nextCursor: string | null };
    overdue?: { items: TrainerCheckinInboxItem[]; nextCursor: string | null };
  }>({});

  const fetchSegment = useCallback(
    (which: TrainerCheckinInboxSegment) => async (cursor: string | null) => {
      const cacheEpoch = trainerCacheEpoch();
      const page = await api.listTrainerCheckinInbox({
        segment: which,
        limit: PAGE_SIZE,
        ...(cursor ? { cursor } : {}),
      });
      if (cursor === null && (which === "to_review" || which === "overdue")) {
        lastLoadedAt.current = Date.now();
        firstPages.current[which] = {
          items: page.items,
          nextCursor: page.nextCursor,
        };
        const { to_review, overdue } = firstPages.current;
        if (to_review && overdue) {
          writeTrainerCache(
            CACHE_KEY,
            {
              inbox: [...to_review.items, ...overdue.items],
              cursors: {
                to_review: to_review.nextCursor,
                overdue: overdue.nextCursor,
              },
              savedAt: new Date().toISOString(),
            } satisfies CheckinsSnapshot,
            cacheEpoch,
          );
          firstPages.current = {};
        }
      }
      return { items: page.items, nextCursor: page.nextCursor };
    },
    [api],
  );
  // Open now, not overdue yet: no segment of its own, so read from the inbox.
  const fetchDue = useCallback(async () => {
    const page = await api.listTrainerCheckinInbox({ limit: DUE_PAGE_SIZE });
    return {
      items: page.items.filter((item) => item.checkin.status === "due"),
      nextCursor: null,
    };
  }, [api]);

  const [firstError, setFirstError] = useState<string | null>(null);
  const listOptions = (which: string) => ({
    queryKey: which,
    getKey: inboxKey,
    isOffline: isOfflineError,
    onError: (err: unknown, phase: "first" | "more") => {
      if (phase === "first") {
        setFirstError(
          userFacingMessage(err, { fallback: "Could not load check-ins." }),
        );
      }
      if (!isOfflineError(err)) reportError(`trainer.checkins.${which}.${phase}`, err);
    },
  });
  const cached = (status: string, cursor: string | null | undefined) =>
    initialSnapshot
      ? {
          items: initialSnapshot.inbox.filter((item) => item.checkin.status === status),
          nextCursor: cursor ?? null,
        }
      : null;
  const toReviewList = usePagedList<TrainerCheckinInboxItem>({
    ...listOptions("to_review"),
    fetchPage: useMemo(() => fetchSegment("to_review"), [fetchSegment]),
    initial: cached("submitted", initialSnapshot?.cursors?.to_review),
  });
  const overdueList = usePagedList<TrainerCheckinInboxItem>({
    ...listOptions("overdue"),
    fetchPage: useMemo(() => fetchSegment("overdue"), [fetchSegment]),
    initial: cached("overdue", initialSnapshot?.cursors?.overdue),
  });
  const dueList = usePagedList<TrainerCheckinInboxItem>({
    ...listOptions("due"),
    fetchPage: fetchDue,
  });
  const upcomingList = usePagedList<TrainerCheckinInboxItem>({
    ...listOptions("upcoming"),
    fetchPage: useMemo(() => fetchSegment("upcoming"), [fetchSegment]),
  });
  const reviewedList = usePagedList<TrainerCheckinInboxItem>({
    ...listOptions("reviewed"),
    fetchPage: useMemo(() => fetchSegment("reviewed"), [fetchSegment]),
  });
  const lists = [toReviewList, overdueList, dueList, upcomingList, reviewedList];

  useRefreshWhenActive(
    active,
    lastLoadedAt,
    () => lists.forEach((list) => list.refreshQuietly()),
    returnNonce,
  );

  const today = localDateInTimezone(trainerZone);
  const model = useMemo(() => {
    // Each check-in sits in one section; a repeat (a row that moved between
    // two reads) counts once.
    const seen = new Set<string>();
    const loaded: TrainerCheckinInboxItem[] = [];
    for (const item of [
      ...toReviewList.items,
      ...overdueList.items,
      ...dueList.items,
      ...upcomingList.items,
      ...reviewedList.items,
    ]) {
      if (heldIds.has(item.checkin.id) || seen.has(item.checkin.id)) continue;
      seen.add(item.checkin.id);
      loaded.push(item);
    }
    return buildCheckinListModel(loaded, { trainerZone, today });
  }, [
    toReviewList.items,
    overdueList.items,
    dueList.items,
    upcomingList.items,
    reviewedList.items,
    heldIds,
    trainerZone,
    today,
  ]);

  const overdueState = sectionState(overdueList);
  const sections: Record<CheckinSection, SectionState> = {
    to_review: sectionState(toReviewList),
    open: {
      ...overdueState,
      loading: overdueList.loading || dueList.loading,
      error: overdueList.error ?? dueList.error,
      onRetry: () => {
        if (overdueList.error || dueList.error) {
          overdueList.refreshQuietly();
          dueList.refreshQuietly();
        } else overdueList.retryMore();
      },
    },
    upcoming: sectionState(upcomingList),
    reviewed: sectionState(reviewedList),
  };
  // An empty section says itself that it could not load.
  const stale =
    (toReviewList.error != null && model.to_review.length > 0) ||
    (overdueList.error != null && model.open.length > 0);

  async function nudge(row: CheckinRow) {
    // The client header cache has the number once any workspace read stored it.
    let phone: string | null = readClientMeta(row.relationshipId)?.whatsappE164 ?? null;
    if (!phone) {
      try {
        const workspace = await api.getClientWorkspace(row.relationshipId);
        phone = workspace.header.clientWhatsappE164 ?? null;
        writeClientMeta(
          row.relationshipId,
          clientMetaFromWorkspaceHeader(workspace.header),
          trainerCacheEpoch(),
        );
      } catch (err) {
        reportError("trainer.checkins.whatsappLookup", err);
        phone = null;
      }
    }
    await openContextualWhatsApp({
      phoneE164: phone,
      draftText:
        row.item.checkin.status === "overdue"
          ? `Hi ${row.firstName}, your check-in is overdue — can you send it when you can?`
          : `Hi ${row.firstName}, your check-in is open — can you send it when you can?`,
    });
  }

  function markReviewedFromList(row: CheckinRow) {
    if (row.item.checkin.status !== "submitted") return;
    // The one before is not undone by this one: it is sent now (D-MFX1-49).
    void undoRef.current?.flush();
    setHeldIds((prev) => new Set([...prev, row.id]));
    heldRowRef.current = row;
    setToast({ text: `${row.firstName}'s check-in reviewed`, undo: true });
    // By the time this is sent the bar may already be about a newer one.
    const settle = () => {
      if (undoRef.current !== action) return;
      undoRef.current = null;
      heldRowRef.current = null;
    };
    const action = scheduleUndoable(async () => {
      try {
        await api.recordCheckinReview(
          row.id,
          { outcome: "acknowledged", notes: null },
          createIdempotencyKey(),
        );
        toReviewList.removeWhere((item) => item.checkin.id === row.id);
        reviewedList.refreshQuietly();
        setHeldIds((prev) => {
          const next = new Set(prev);
          next.delete(row.id);
          return next;
        });
        settle();
      } catch (err) {
        reportError("trainer.checkins.markReviewed", err);
        setHeldIds((prev) => {
          const next = new Set(prev);
          next.delete(row.id);
          return next;
        });
        settle();
        setToast({
          text: `Couldn't mark ${row.firstName}'s check-in reviewed. Try again.`,
          undo: false,
        });
      }
    });
    undoRef.current = action;
  }

  function undoMarkReviewed() {
    if (!undoRef.current?.undo()) return;
    const row = heldRowRef.current;
    if (row) {
      setHeldIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
    }
    heldRowRef.current = null;
    undoRef.current = null;
    setToast(null);
  }

  const refreshing = lists.some((list) => list.refreshing);
  return (
    <CheckinsList
      testID="checkins-screen"
      loading={
        !initialSnapshot &&
        (toReviewList.loading || overdueList.loading || dueList.loading)
      }
      model={model}
      sections={sections}
      opened={opened}
      onOpenSection={(section) => setOpened((now) => new Set([...now, section]))}
      onReview={(row) => onReviewCheckin(row.item)}
      onNudge={(row) => void nudge(row)}
      onOpenClient={onOpenClient}
      onMarkReviewed={markReviewedFromList}
      refreshing={refreshing}
      onRefresh={() => {
        void refreshSession?.();
        lists.forEach((list) => list.refresh());
      }}
      header={
        <>
          <Mast plain title="Check-ins" subtitle={formatCivilDate(today)} />
          {stale && firstError ? <ErrorBanner message={firstError} /> : null}
          <UpdatingLine
            visible={!refreshing && (toReviewList.updating || overdueList.updating)}
          />
        </>
      }
      toast={
        toast ? (
          <Snackbar
            leadingCheck
            message={toast.text}
            actionLabel={toast.undo ? "Undo" : undefined}
            onAction={toast.undo ? undoMarkReviewed : undefined}
            onDismiss={() => {
              if (!heldRowRef.current) setToast(null);
            }}
          />
        ) : null
      }
    />
  );
}
