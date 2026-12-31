import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type { TrainerCheckinInboxItem } from "@fitbud/contracts";
import {
  addDaysToLocalDate,
  formatCivilDate,
  formatLocalDate,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { useLeaveGuard } from "../components/form-builder/useLeaveGuard";
import { LeaveDialog } from "../components/LeaveDialog";
import { ReadingColumn, dayTime } from "../components/checkin-review/ReadingColumn";
import { SideColumn, type ClientPlanState } from "../components/checkin-review/SideColumn";
import {
  useCheckinReview,
  type ReviewDraft,
} from "../components/checkin-review/useCheckinReview";
import { ErrorState, LoadingBlock, LoadingCard, LoadingCards } from "../components/StatePanels";
import { EndlessRows, InfoTip, Tabs } from "../components/ui";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { apiClient } from "../lib/api";
import { daysUntil } from "../lib/checkinDue";
import { checkinExcerpt } from "../lib/checkinExcerpt";
import "./CheckinsPage.css";

/** Wide enough for the queue, the review and the side column side by side. */
const DESK = "(min-width: 1195px)";

type OpenCounts = { toReview: number; due: number; overdue: number };

type InboxTab = "to-review" | "due" | "overdue" | "upcoming" | "reviewed";

const PAGE_SIZE = 12;

function tabFromParam(raw: string | null): InboxTab {
  if (
    raw === "due" ||
    raw === "overdue" ||
    raw === "upcoming" ||
    raw === "reviewed"
  ) {
    return raw;
  }
  if (raw === "submitted" || raw === "to-review") return "to-review";
  return "to-review";
}

function apiTabParam(tab: InboxTab): string {
  if (tab === "to-review") return "submitted";
  return tab;
}

type Row = TrainerCheckinInboxItem & {
  traineeDisplayName: string;
  traineeTimezone: string;
};

const firstNameOf = (row: Row) => row.traineeDisplayName.trim().split(/\s+/)[0] || "Client";

function sentText(row: Row): string {
  return row.checkin.submittedAt
    ? `Sent ${dayTime(row.checkin.submittedAt, row.traineeTimezone)}`
    : formatCivilDate(row.checkin.localDate);
}

/** The client's own words, or how much they filled in. */
function summaryText(row: Row): string {
  const words = checkinExcerpt(row.checkin.answers);
  if (words) return words;
  const answers = row.checkin.answers;
  const filled = Object.values(answers?.fieldAnswers ?? {}).filter(
    (value) => value !== "" && value != null,
  ).length;
  const n = filled || (answers?.bodyWeightKg != null ? 1 : 0);
  return `${n} ${n === 1 ? "answer" : "answers"}`;
}

/** "Due today", "2 days late", or the day, by the client's own calendar. */
function dueText(row: Row): string {
  const today = formatLocalDate(new Date(), row.traineeTimezone);
  const days = daysUntil(row.checkin.localDate, today);
  if (row.checkin.status !== "scheduled" && days !== null) {
    if (days === 0) return "Due today";
    if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} late`;
  }
  return formatCivilDate(row.checkin.localDate);
}

function reviewPath(row: Row): string {
  return `/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}?from=inbox`;
}

/** The client's workspace, for the plan card and the WhatsApp number. */
function useClientPlan(relationshipId: string): ClientPlanState {
  const [state, setState] = useState<Pick<ClientPlanState, "workspace" | "failed">>({
    workspace: null,
    failed: false,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ workspace: null, failed: false });
    void Promise.resolve()
      .then(() => apiClient.getClientWorkspace(relationshipId))
      .then((workspace) => {
        if (!cancelled) setState({ workspace, failed: false });
      })
      .catch(() => {
        // The card says it could not load, with a retry; it names no cause.
        if (!cancelled) setState({ workspace: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

/** The review and side columns for the row chosen in the queue. */
function DeskReview({
  row,
  draft,
  onDraft,
  onSaved,
  onSaveFailed,
  onAdjust,
  onLoaded,
}: {
  row: Row;
  draft: ReviewDraft | undefined;
  onDraft: (checkinId: string, draft: ReviewDraft | null) => void;
  /** Says what happens next: "moved" when the trainer is on another check-in by now. */
  onSaved: (row: Row) => "stay" | "next" | "moved";
  onSaveFailed: (row: Row, missing: "review" | "note") => void;
  /** Off to the client's plan, which the outcome asked for. */
  onAdjust: (row: Row) => void;
  onLoaded: () => void;
}) {
  const { me } = useAuth();
  const review = useCheckinReview({
    checkinId: row.checkin.id,
    draft,
    onDraft,
    onSaved: (outcome) => {
      const then = onSaved(row);
      if (then !== "moved" && outcome === "adjust_coaching") {
        onAdjust(row);
        return true;
      }
      return then !== "stay";
    },
    onSaveFailed: (missing) => onSaveFailed(row, missing),
  });
  const plan = useClientPlan(row.coachingRelationshipId);
  const { context, loading, error, message, online } = review;
  useEffect(() => {
    if (!loading) onLoaded();
  }, [loading, onLoaded]);
  const trainerTz = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";

  const notice = (
    <>
      {!online ? (
        <p className="offline-banner" role="status">
          You&apos;re offline. Saving is unavailable.
        </p>
      ) : null}
      {error && context ? (
        <ErrorState message={error} screenId="TW-22" onRetry={review.retry} />
      ) : null}
      {message ? (
        <p className="form-success" role="status">
          {message}
        </p>
      ) : null}
    </>
  );

  if (!context) {
    return (
      <div className="fc ci-pending">
        {error ? (
          <ErrorState message={error} screenId="TW-22" onRetry={review.retry} />
        ) : (
          <LoadingBlock label="Loading review…" />
        )}
      </div>
    );
  }
  return (
    <>
      <ReadingColumn
        context={context}
        clientName={row.traineeDisplayName}
        timeZone={row.traineeTimezone}
        desk
        notice={notice}
      />
      <aside className="ci-side" aria-label={`Your review and ${firstNameOf(row)}'s plan`}>
        <SideColumn
          review={review}
          plan={plan}
          clientName={row.traineeDisplayName}
          timeZone={row.traineeTimezone}
          trainerTimeZone={trainerTz}
        />
      </aside>
    </>
  );
}

export function CheckinsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabFromParam(
    searchParams.get("tab") ?? searchParams.get("view"),
  );
  const navigate = useNavigate();
  const desk = useMediaQuery(DESK);
  const [items, setItems] = useState<Row[]>([]);
  const [loadedTab, setLoadedTab] = useState<InboxTab | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [remindNotice, setRemindNotice] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  /** Open work as last counted: the Reviewed tab does not load it (one read there). */
  const [lastCounts, setLastCounts] = useState<OpenCounts | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  // Only the newest load may fill the list (tabs can be changed quickly).
  const latestLoad = useRef(0);
  // The tab just clicked, until the page shows it. The router draws a new address a
  // moment after it is set, so a list or a save arriving in between still belongs to
  // the tab being left: it must not put that tab back in the address.
  const clickedTab = useRef<InboxTab | null>(null);
  useEffect(() => {
    if (clickedTab.current === tab) clickedTab.current = null;
  }, [searchParams, tab]);
  const leavingTab = useCallback(
    () => clickedTab.current !== null && clickedTab.current !== tab,
    [tab],
  );

  const load = useCallback(async () => {
    const loadId = ++latestLoad.current;
    setLoading(true);
    setError(null);
    try {
      const [clients, inbox] = await Promise.all([
        apiClient.listClients({ limit: 100 }),
        // The Reviewed tab shows only reviewed rows, so it skips the
        // unsegmented read and takes one segment read below instead.
        tab === "reviewed"
          ? Promise.resolve(null)
          : apiClient.listTrainerCheckinInbox(),
      ]);
      const names = new Map<string, string>();
      // Ended comes from the relationship status the API returns, never names.
      const endedIds = new Set<string>();
      for (const row of clients.items) {
        if (!row.relationshipId) continue;
        if (row.status === "ended") endedIds.add(row.relationshipId);
        names.set(row.relationshipId, row.traineeDisplayName ?? "Client");
      }

      let inboxItems: TrainerCheckinInboxItem[] = inbox?.items ?? [];
      if (tab === "reviewed") {
        // One segment read (newest review first), last 14 days only; keep
        // paging while the page is full and still inside the window.
        const since = addDaysToLocalDate(
          formatLocalDate(new Date(), "UTC"),
          -14,
        );
        inboxItems = [];
        let cursor: string | undefined;
        for (;;) {
          const page = await apiClient.listTrainerCheckinInbox({
            segment: "reviewed",
            limit: 50,
            cursor,
          });
          inboxItems.push(...page.items);
          const last = page.items[page.items.length - 1];
          const lastReviewed = last?.checkin.review?.createdAt.slice(0, 10);
          if (
            !page.nextCursor ||
            (lastReviewed !== undefined && lastReviewed < since)
          ) {
            break;
          }
          cursor = page.nextCursor;
        }
        // A review is never earlier than its check-in's day, so this keeps
        // exactly the check-ins from the last 14 days.
        inboxItems = inboxItems.filter(
          (item) =>
            item.checkin.status === "reviewed" &&
            item.checkin.localDate >= since,
        );
      }

      if (tab === "upcoming") {
        // One segment read, soonest first, until the last page. The other tabs
        // keep their counts, so the unsegmented read stays and these rows join it.
        const upcoming: TrainerCheckinInboxItem[] = [];
        let cursor: string | undefined;
        for (let pages = 0; pages < 10; pages += 1) {
          const page = await apiClient.listTrainerCheckinInbox({
            segment: "upcoming",
            limit: 50,
            cursor,
          });
          upcoming.push(...page.items);
          if (!page.nextCursor) break;
          cursor = page.nextCursor;
        }
        const seen = new Set(inboxItems.map((item) => item.checkin.id));
        inboxItems = [
          ...inboxItems,
          ...upcoming.filter(
            (item) =>
              item.checkin.status === "scheduled" && !seen.has(item.checkin.id),
          ),
        ];
      }

      let rows: Row[] = inboxItems.map((item) => ({
        ...item,
        traineeDisplayName:
          item.traineeDisplayName ??
          names.get(item.coachingRelationshipId) ??
          "Client",
        traineeTimezone: item.traineeTimezone ?? "Asia/Kolkata",
      }));

      rows = rows.filter((row) => !endedIds.has(row.coachingRelationshipId));

      if (loadId !== latestLoad.current) return;
      setItems(rows);
      setLoadedTab(tab);
      setVisibleCount(PAGE_SIZE);
    } catch (err) {
      if (loadId !== latestLoad.current) return;
      setError(
        userFacingMessage(err, { fallback: "Could not load check-ins." }),
      );
    } finally {
      if (loadId === latestLoad.current) setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  function setTab(next: InboxTab) {
    clickedTab.current = next === tab ? null : next;
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    params.delete("view");
    params.delete("checkin");
    setSavedNotice(null);
    setRemindNotice(null);
    setSearchParams(params, { replace: true });
  }

  const filtered = useMemo(() => {
    if (tab === "reviewed") {
      return items.filter((row) => row.checkin.status === "reviewed");
    }
    if (tab === "upcoming") {
      return items.filter((row) => row.checkin.status === "scheduled");
    }
    const status = apiTabParam(tab);
    return items.filter((row) => row.checkin.status === status);
  }, [items, tab]);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = filtered.length > visibleCount;

  const liveCounts = useMemo<OpenCounts | null>(() => {
    if (loadedTab === null || loadedTab === "reviewed") return null;
    const of = (status: string) => items.filter((row) => row.checkin.status === status).length;
    return { toReview: of("submitted"), due: of("due"), overdue: of("overdue") };
  }, [items, loadedTab]);
  useEffect(() => {
    if (liveCounts) setLastCounts(liveCounts);
  }, [liveCounts]);
  const openCounts = liveCounts ?? lastCounts;

  const ledeText =
    tab === "reviewed"
      ? "Reviews from the last 14 days"
      : !openCounts
        ? ""
        : openCounts.toReview === 0 && openCounts.overdue === 0
          ? "Nothing to review"
          : [
              openCounts.toReview > 0 ? `${openCounts.toReview} to review` : null,
              openCounts.overdue > 0 ? `${openCounts.overdue} overdue` : null,
            ]
              .filter(Boolean)
              .join(" · ");

  // Earliest due date among loaded Due rows; every client due that day.
  const nextDue = useMemo(() => {
    const due = items.filter((row) => row.checkin.status === "due");
    if (due.length === 0) return null;
    const first = due.reduce(
      (min, row) => (row.checkin.localDate < min ? row.checkin.localDate : min),
      due[0]!.checkin.localDate,
    );
    const names = due
      .filter((row) => row.checkin.localDate === first)
      .map((row) => row.traineeDisplayName.split(/\s+/)[0] ?? "Client");
    const list =
      names.length <= 1
        ? (names[0] ?? "")
        : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return { list, date: formatCivilDate(first) };
  }, [items]);

  const reviewTab = tab === "to-review" || tab === "reviewed";
  const atDesk = desk && reviewTab;
  const chosenId = searchParams.get("checkin");
  const chosen = atDesk && !loading
    ? (filtered.find((row) => row.checkin.id === chosenId) ?? filtered[0])
    : undefined;

  // Typed and not yet saved, per check-in, for as long as this page is open.
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const onDraft = useCallback((checkinId: string, draft: ReviewDraft | null) => {
    setDrafts((prev) => {
      const next = { ...prev };
      if (draft) next[checkinId] = draft;
      else delete next[checkinId];
      return next;
    });
  }, []);

  const typed = (except?: string) =>
    Object.entries(drafts).some(([id, draft]) => id !== except && draft.note.trim() !== "");
  const guard = useLeaveGuard(typed());

  const select = useCallback(
    (checkinId: string) => {
      if (leavingTab()) return;
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.set("tab", tab);
          params.delete("view");
          params.set("checkin", checkinId);
          return params;
        },
        { replace: true },
      );
    },
    [leavingTab, setSearchParams, tab],
  );

  // The address names the chosen check-in, so a reload or a new arrival keeps it.
  const chosenCheckinId = chosen?.checkin.id;
  // A save can come back after the trainer has picked another check-in.
  const chosenNow = useRef(chosenCheckinId);
  chosenNow.current = chosenCheckinId;
  useEffect(() => {
    if (chosenCheckinId && chosenCheckinId !== chosenId) select(chosenCheckinId);
  }, [chosenCheckinId, chosenId, select]);

  const drop = useCallback((checkinId: string) => {
    setItems((prev) => prev.filter((r) => r.checkin.id !== checkinId));
  }, []);
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => {
    if (!leaving || chosenId === leaving) return;
    drop(leaving);
    setLeaving(null);
  }, [leaving, chosenId, drop]);

  // The columns keep their height while the next review loads, so the page stays put.
  const columns = useRef<HTMLDivElement>(null);
  const [hold, setHold] = useState(0);
  const release = useCallback(() => setHold(0), []);
  // Past the top of the columns the list stays put beside the answers, and its first row
  // is no longer level with the top of their card.
  const [stuck, setStuck] = useState(false);
  const onDesk = Boolean(chosen);
  useEffect(() => {
    const scroller = columns.current?.closest(".page-main");
    if (!onDesk || !scroller) return;
    const measure = () => {
      const top = columns.current?.getBoundingClientRect().top ?? 0;
      setStuck(top < scroller.getBoundingClientRect().top);
    };
    measure();
    scroller.addEventListener("scroll", measure, { passive: true });
    return () => scroller.removeEventListener("scroll", measure);
  }, [onDesk]);
  const queueRows = useRef(new Map<string, HTMLButtonElement>());
  const focusRow = useRef<string | null>(null);
  useEffect(() => {
    const id = focusRow.current;
    if (!id) return;
    const button = queueRows.current.get(id);
    if (button) {
      focusRow.current = null;
      button.focus({ preventScroll: true });
      // The list scrolls on its own: a row below its edge comes into it, and the page stays.
      const list = button.closest<HTMLElement>(".ci-queue");
      if (list) {
        const row = button.getBoundingClientRect();
        const box = list.getBoundingClientRect();
        if (row.bottom > box.bottom - 40) list.scrollTop += row.bottom - box.bottom + 40;
        else if (row.top < box.top + 16) list.scrollTop += row.top - box.top - 16;
      }
    }
  });

  /** Read down to the end of one, the next check-in starts at its first line. */
  function toFirstLine() {
    const scroller = columns.current?.closest(".page-main");
    if (!scroller || !columns.current) return;
    const past =
      scroller.getBoundingClientRect().top + 10 - columns.current.getBoundingClientRect().top;
    if (past > 0) scroller.scrollTop -= past;
  }

  function choose(checkinId: string) {
    if (checkinId === chosenCheckinId) return;
    setHold(columns.current?.offsetHeight ?? 0);
    toFirstLine();
    setSavedNotice(null);
    clickedTab.current = null; // Their own pick, so it wins over a tab clicked before it.
    select(checkinId);
  }

  function onQueueKey(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const at = visible.findIndex((row) => row.checkin.id === chosenCheckinId);
    const next = visible[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    focusRow.current = next.checkin.id;
    choose(next.checkin.id);
  }

  /** The saved row leaves the queue, and the next one takes its place if it was still open. */
  function onSaved(row: Row): "stay" | "next" | "moved" {
    const moved = row.checkin.id !== chosenNow.current;
    setSavedNotice(`${firstNameOf(row)}'s review is saved.`);
    if (tab !== "to-review") return moved ? "moved" : "stay";
    const at = filtered.findIndex((r) => r.checkin.id === row.checkin.id);
    const next = filtered[at + 1] ?? filtered[at - 1];
    if (!moved && next && !leavingTab()) {
      focusRow.current = next.checkin.id;
      setHold(columns.current?.offsetHeight ?? 0);
      toFirstLine();
      select(next.checkin.id);
      // The row goes once the address has moved on; removed now, the first row
      // would be taken for the chosen one in between.
      setLeaving(row.checkin.id);
    } else {
      drop(row.checkin.id);
    }
    return moved ? "moved" : "next";
  }

  function onSaveFailed(row: Row, missing: "review" | "note") {
    if (row.checkin.id === chosenNow.current) return; // Its own page says so.
    setSavedNotice(
      missing === "note"
        ? `${firstNameOf(row)}'s review is saved, but your note isn't. Open it and try again.`
        : `${firstNameOf(row)}'s review wasn't saved. Open it and try again.`,
    );
  }

  /** The saved row's note is safe; one typed for another client may not be. */
  function onAdjust(row: Row) {
    const plan = `/clients/${row.coachingRelationshipId}/plan`;
    if (typed(row.checkin.id)) guard.ask(plan);
    else navigate(plan);
  }

  async function nudge(row: Row) {
    setNudgingId(row.checkin.id);
    setRemindNotice(null);
    const first = row.traineeDisplayName.split(/\s+/)[0] ?? "your client";
    try {
      const result = await apiClient.nudgeActivity(row.coachingRelationshipId, {
        activityType: "checkin",
        activityId: row.checkin.id,
      });
      setRemindNotice(
        result.deduped
          ? `Already reminded ${first} about this today.`
          : result.delivery === "inbox"
            ? `Reminder sent to ${first}'s inbox.`
            : `Reminder sent to ${first}.`,
      );
    } catch (err) {
      setRemindNotice(
        userFacingMessage(err, {
          fallback: "Could not send the reminder right now.",
        }),
      );
    } finally {
      setNudgingId(null);
    }
  }

  const more = (
    <EndlessRows
      more={hasMore}
      loading={false}
      shown={visibleCount}
      onMore={() => setVisibleCount((n) => n + PAGE_SIZE)}
      noun="check-ins"
    />
  );

  const emptyState =
    tab === "to-review" ? (
      <div className="fc state-panel is-empty ci-empty" data-testid="empty-state">
        <h2>No check-ins waiting</h2>
        <div className="state-panel-body">
          {nextDue
            ? `You're up to date. Next due: ${nextDue.list} on ${nextDue.date}.`
            : "When a client sends a check-in, it shows here."}
        </div>
      </div>
    ) : (
      <p className="fc ci-none">
        {
          {
            due: "No check-ins are due.",
            overdue: "No check-ins are overdue.",
            upcoming: "No check-ins coming up.",
            reviewed: "No reviews in the last 14 days.",
          }[tab]
        }
      </p>
    );

  function renderContent() {
    if (loading) {
      if (tab !== "to-review" || !desk) return <LoadingCards label="Loading check-ins…" />;
      return (
        <div className="ci-wait" role="status" aria-busy="true">
          <span className="sr-only">Loading check-ins…</span>
          <LoadingCard rows={5} />
          <LoadingCard rows={5} />
          <LoadingCard rows={3} />
        </div>
      );
    }
    if (error && items.length === 0) {
      return (
        <div className="fc">
          <ErrorState message={error} onRetry={() => void load()} screenId="TW-22" />
        </div>
      );
    }
    if (filtered.length === 0) return emptyState;

    if (chosen) {
      return (
        <div className="ci-desk" ref={columns} style={hold ? { minHeight: hold } : undefined}>
          <div className={stuck ? "ci-queue is-stuck" : "ci-queue"} data-tour="checkin-list">
            <ul
              aria-label={tab === "reviewed" ? "Reviewed check-ins" : "Check-ins to review"}
              onKeyDown={onQueueKey}
            >
              {visible.map((row) => {
                const on = row.checkin.id === chosen.checkin.id;
                return (
                  <li key={row.checkin.id}>
                    <button
                      type="button"
                      className={on ? "is-on" : undefined}
                      aria-current={on ? "true" : undefined}
                      ref={(el) => {
                        if (el) queueRows.current.set(row.checkin.id, el);
                        else queueRows.current.delete(row.checkin.id);
                      }}
                      onClick={() => choose(row.checkin.id)}
                    >
                      <span className="ci-tx">
                        <b>{row.traineeDisplayName}</b>
                        <span>{sentText(row)}</span>
                        <span className="ci-excerpt">{summaryText(row)}</span>
                        {drafts[row.checkin.id]?.note.trim() ? (
                          <span className="ci-draft">Note not saved</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {more}
          </div>
          <DeskReview
            key={chosen.checkin.id}
            row={chosen}
            draft={drafts[chosen.checkin.id]}
            onDraft={onDraft}
            onSaved={onSaved}
            onSaveFailed={onSaveFailed}
            onAdjust={onAdjust}
            onLoaded={release}
          />
        </div>
      );
    }

    return (
      <div className="fc ci-list">
        <ul aria-label="Check-ins inbox">
          {visible.map((row) => {
            const late = tab === "due" || tab === "overdue";
            return (
              <li key={row.checkin.id}>
                <Link
                  className="ci-row"
                  to={
                    reviewTab
                      ? reviewPath(row)
                      : `/clients/${row.coachingRelationshipId}/check-ins`
                  }
                >
                  <span className="ci-tx">
                    <b>{row.traineeDisplayName}</b>
                    <span>{reviewTab ? sentText(row) : dueText(row)}</span>
                    {reviewTab ? <span className="ci-excerpt">{summaryText(row)}</span> : null}
                  </span>
                  <ChevronRight className="ci-chev" size={17} aria-hidden="true" />
                </Link>
                {late ? (
                  <Button
                    type="button"
                    variant="tinted"
                    className="ci-remind"
                    aria-label={`Remind ${row.traineeDisplayName}`}
                    disabled={nudgingId === row.checkin.id}
                    onClick={() => void nudge(row)}
                  >
                    Remind
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
        {more}
      </div>
    );
  }

  return (
    <section className="page checkins-page" data-testid="screen-TW-22">
      <header className="page-header">
        <div>
          <h1>Check-ins</h1>
          {/* Keeps its line while loading, so the list below does not move. */}
          <p className="lede muted">
            {(!error && ledeText) || "\u00a0"}
            {openCounts && !error && (openCounts.due > 0 || openCounts.overdue > 0) ? (
              <InfoTip label="When it is late" more="check-ins#overdue">
                Due: the client can still send it in time. Overdue: the time you gave them has
                passed, so it is in Needs attention too.
              </InfoTip>
            ) : null}
          </p>
        </div>
      </header>

      <Tabs
        aria-label="Check-in inbox tabs"
        value={tab}
        onChange={(id) => setTab(id as InboxTab)}
        items={[
          { id: "to-review", label: "To review", count: openCounts?.toReview },
          { id: "due", label: "Due", count: openCounts?.due },
          { id: "overdue", label: "Overdue", count: openCounts?.overdue },
          // Counted only once opened: the other tabs do not load these rows.
          {
            id: "upcoming",
            label: "Upcoming",
            count: loadedTab === "upcoming" ? filtered.length : undefined,
          },
          {
            id: "reviewed",
            label: "Reviewed",
            count: loadedTab === "reviewed" ? filtered.length : undefined,
          },
        ]}
      />

      {savedNotice ? (
        <p className="ci-notice" role="status" data-testid="inbox-saved-notice">
          {savedNotice}
        </p>
      ) : null}
      {remindNotice ? (
        <p className="ci-notice" role="status" data-testid="inbox-remind-notice">
          {remindNotice}
        </p>
      ) : null}

      {renderContent()}
      <LeaveDialog guard={guard}>A review note is not saved yet.</LeaveDialog>
    </section>
  );
}
