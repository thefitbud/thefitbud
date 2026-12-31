import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { CalendarDays, History, Search } from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { HistoryItem, HistoryItemKind } from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatLocalDate,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { apiClient } from "../lib/api";
import { civilDateEnd, civilDateStart } from "../lib/dateFilters";
import {
  civilDaysAgo,
  firstName,
  groupHistoryByDay,
  historyKindIcon,
  historyKindTile,
  historyLine,
  historySourceHref,
} from "../lib/history-ui";
import { monthHeading, monthKey } from "../lib/months";
import { ChipMenu } from "../components/activity/ChipMenu";
import { rangeLabel } from "../components/activity/activityUtils";
import { Card, CardColumns, CardRow } from "../components/card/Card";
import { CoachNotesCard } from "../components/coach-notes/CoachNotesCard";
import {
  ErrorState,
  LoadingCards,
  errorKindFromFailure,
  type ErrorKind,
} from "../components/StatePanels";
import type { WorkspaceOutletContext } from "./workspaceContext";
import "./ClientHistoryPage.css";
import { DateInput, EmptyState, EndlessRows, Seg } from "../components/ui";

/**
 * What the coach decided: the page opens on this. What the client logged has its
 * own page (Activity), and notes sit beside the list (D-WEB-25).
 */
const DECISION_KINDS = [
  "plan_version",
  "configuration_activated",
  "subscription_revision",
  "checkin_reviewed",
  "onboarding_reviewed",
  "intervention",
] as const satisfies readonly HistoryItemKind[];

type HistoryView = "decisions" | "all";

const PAGE_SIZE = 30;

const rowKey = (item: HistoryItem) => `${item.kind}:${item.id}`;

/** Keep-it-simple kind groups (TW-21) instead of one pill per schema kind. */
const HISTORY_KIND_GROUPS = [
  {
    id: "workouts",
    label: "Workouts",
    kinds: ["workout_execution"] as const satisfies readonly HistoryItemKind[],
  },
  {
    id: "meals",
    label: "Meals",
    kinds: ["meal_compliance"] as const satisfies readonly HistoryItemKind[],
  },
  {
    id: "checkins",
    label: "Check-ins",
    kinds: ["checkin_submitted", "checkin_reviewed"] as const satisfies readonly HistoryItemKind[],
  },
  {
    id: "plans",
    label: "Plans",
    kinds: [
      "plan_version",
      "configuration_activated",
      "subscription_revision",
    ] as const satisfies readonly HistoryItemKind[],
  },
  {
    id: "account",
    label: "Account",
    kinds: [
      "onboarding_submitted",
      "onboarding_reviewed",
      "measurement",
      "progress_entry",
      "progress_photo",
      "exception",
      "trainer_note",
      "intervention",
    ] as const satisfies readonly HistoryItemKind[],
  },
] as const;

type HistoryKindGroupId = (typeof HISTORY_KIND_GROUPS)[number]["id"];

const RANGE_OPTIONS = [
  { value: "", label: "All time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "custom", label: "Custom range" },
];

function parseKindGroup(value: string | null): HistoryKindGroupId | undefined {
  return HISTORY_KIND_GROUPS.find((group) => group.id === value)?.id;
}

/** Absolute civil datetime: "Fri 16 Oct, 9:30 pm". */
export function formatHistoryWhen(
  iso: string,
  timeZone: string,
  now: Date = new Date(),
): string {
  const civil = formatLocalDate(new Date(iso), timeZone);
  const day = formatCivilDate(civil, { now });
  const clock = formatClockTime(iso, timeZone);
  return clock ? `${day}, ${clock}` : day;
}

export function ClientHistoryPage() {
  const { me } = useAuth();
  const timeZone =
    me?.timezone ??
    Intl.DateTimeFormat().resolvedOptions().timeZone ??
    "UTC";
  const { relationshipId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    refreshEpoch = 0,
    online = true,
    ended = false,
    workspace = null,
    openWorkspaceModal,
  } = useOutletContext<WorkspaceOutletContext>();
  const clientFirst = firstName(workspace?.header.traineeDisplayName);
  const trainerName = me?.trainerProfile?.displayName?.trim() || "You";
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<{
    message: string;
    kind: ErrorKind;
    requestId?: string | null;
  } | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const requestId = useRef(0);
  /** A page is on its way: the next is not asked for, so no cursor is read twice. */
  const busy = useRef(false);
  /** The rows and cursor on screen, for a refresh that must not take rows away. */
  const shown = useRef<{ items: HistoryItem[]; nextCursor: string | null }>({
    items: [],
    nextCursor: null,
  });
  const searchId = useId();

  const kindGroup = parseKindGroup(searchParams.get("kind"));
  const view: HistoryView =
    searchParams.get("view") === "all" || kindGroup ? "all" : "decisions";
  const selectedGroup = HISTORY_KIND_GROUPS.find((group) => group.id === kindGroup);
  // Range menu: a preset ("7", "30", "90") counts back from today in the
  // trainer’s timezone; "custom" uses the From and To dates in the URL.
  const rangeParam = searchParams.get("range") ?? "";
  const customFrom = searchParams.get("occurredFrom") ?? "";
  const customTo = searchParams.get("occurredTo") ?? "";
  const presetDays = ["7", "30", "90"].includes(rangeParam)
    ? Number(rangeParam)
    : 0;
  const rangeMode =
    presetDays > 0 ? rangeParam : rangeParam === "custom" || customFrom || customTo ? "custom" : "";
  const occurredFrom = presetDays > 0 ? civilDaysAgo(presetDays, timeZone) : rangeMode === "custom" ? customFrom : "";
  const occurredTo = presetDays > 0 ? "" : rangeMode === "custom" ? customTo : "";
  const [query, setQuery] = useState("");
  const filterKey = `${relationshipId}|${view}|${kindGroup ?? ""}|${occurredFrom}|${occurredTo}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const listReady = loadedKey === filterKey && !loading;
  shown.current = { items, nextCursor };

  const load = useCallback(
    async (cursor?: string | null, opts?: { quiet?: boolean }) => {
      if (!relationshipId) return;
      if (!online && !cursor) {
        setError({
          message: "You're offline. Reconnect to load history.",
          kind: "network",
        });
        setLoading(false);
        return;
      }
      const appending = Boolean(cursor);
      const quiet = opts?.quiet === true;
      if (appending && busy.current) return;
      busy.current = true;
      const id = ++requestId.current;
      if (appending) {
        setLoadingMore(true);
      } else if (!quiet) {
        setLoading(true);
        setItems([]);
        setNextCursor(null);
      }
      if (!appending) setError(null);
      if (!quiet) setMoreError(null);
      try {
        const kinds =
          view === "decisions" ? DECISION_KINDS : (selectedGroup?.kinds ?? undefined);
        const result = await apiClient.listHistory(relationshipId, {
          cursor: cursor ?? undefined,
          limit: PAGE_SIZE,
          kinds,
          occurredFrom: civilDateStart(occurredFrom),
          occurredTo: civilDateEnd(occurredTo),
        });
        if (requestId.current !== id) return;
        if (appending) {
          setItems((current) => {
            const seen = new Set(current.map(rowKey));
            return [...current, ...result.items.filter((item) => !seen.has(rowKey(item)))];
          });
          setNextCursor(result.nextCursor);
        } else {
          // A quiet refresh brings the newest lines; older pages already read stay put.
          const last = result.items[result.items.length - 1];
          const at =
            quiet && last && result.nextCursor
              ? shown.current.items.findIndex((item) => rowKey(item) === rowKey(last))
              : -1;
          const older = at >= 0 ? shown.current.items.slice(at + 1) : [];
          setItems([...result.items, ...older]);
          setNextCursor(older.length > 0 ? shown.current.nextCursor : result.nextCursor);
          setLoadedKey(filterKey);
        }
      } catch (err) {
        if (requestId.current !== id) return;
        if (appending) {
          setMoreError(userFacingMessage(err, { fallback: "Could not load more history." }));
          return;
        }
        const apiErr = err instanceof ApiClientError ? err : null;
        setError({
          message: userFacingMessage(err, {
            fallback: "Could not load history.",
          }),
          kind: errorKindFromFailure({
            status: apiErr?.status,
            code: apiErr?.code,
            message: apiErr?.message,
          }),
          requestId: apiErr?.requestId ?? null,
        });
        setLoadedKey(filterKey);
      } finally {
        if (requestId.current === id) {
          busy.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      filterKey,
      occurredFrom,
      occurredTo,
      online,
      relationshipId,
      selectedGroup,
      view,
    ],
  );

  useEffect(() => {
    void load();
  }, [load, refreshEpoch]);

  useEffect(() => {
    const onFocus = () => {
      void load(undefined, { quiet: true });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  function updateFilters(next: {
    view?: HistoryView;
    kind?: HistoryKindGroupId | null;
    range?: string;
    occurredFrom?: string;
    occurredTo?: string;
  }) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next.view !== undefined) {
          if (next.view === "all") params.set("view", "all");
          else params.delete("view");
          params.delete("kind");
        }
        if (next.kind !== undefined) {
          if (next.kind) params.set("kind", next.kind);
          else params.delete("kind");
        }
        if (next.range !== undefined) {
          if (next.range) params.set("range", next.range);
          else params.delete("range");
          // A preset (or "All time") replaces any custom dates.
          if (next.range !== "custom") {
            params.delete("occurredFrom");
            params.delete("occurredTo");
          }
        }
        if (next.occurredFrom !== undefined) {
          if (next.occurredFrom) params.set("occurredFrom", next.occurredFrom);
          else params.delete("occurredFrom");
          params.set("range", "custom");
        }
        if (next.occurredTo !== undefined) {
          if (next.occurredTo) params.set("occurredTo", next.occurredTo);
          else params.delete("occurredTo");
          params.set("range", "custom");
        }
        return params;
      },
      { replace: true },
    );
  }

  const now = new Date();
  const names = useMemo(
    () => ({ client: clientFirst, trainer: trainerName }),
    [clientFirst, trainerName],
  );
  const needle = query.trim().toLowerCase();
  // Search narrows the loaded lines; what to show and the dates go to the API.
  const visible = useMemo(
    () =>
      needle
        ? items.filter((item) => {
            const line = historyLine(item, names);
            return `${line.lead}${line.bold}${line.tail} ${line.meta}`
              .toLowerCase()
              .includes(needle);
          })
        : items,
    [items, names, needle],
  );
  // A coach decides something now and then, so months read better than days there.
  const groups = useMemo(() => {
    const days = groupHistoryByDay(visible, timeZone, new Date());
    if (view === "all") return days;
    const months: typeof days = [];
    for (const day of days) {
      const last = months[months.length - 1];
      if (last && monthKey(last.date) === monthKey(day.date)) last.items.push(...day.items);
      else {
        months.push({
          date: day.date,
          heading: monthHeading(day.date, new Date()),
          sub: "",
          items: [...day.items],
        });
      }
    }
    return months;
  }, [visible, timeZone, view]);

  const empty = listReady && items.length === 0 && !error;
  // A search reads every page first: "nothing matches" waits for the last one.
  const noMatches = listReady && items.length > 0 && visible.length === 0 && !nextCursor;
  const filtersActive = Boolean(kindGroup || rangeMode || needle);
  const clearFilters = () => {
    setQuery("");
    updateFilters({ kind: null, range: "" });
  };
  const rangeChip = `${
    RANGE_OPTIONS.find((option) => option.value === rangeMode)?.label ?? "All time"
  }${
    rangeMode === "custom" && (occurredFrom || occurredTo)
      ? ` · ${rangeLabel(occurredFrom || occurredTo, occurredTo || occurredFrom)}`
      : ""
  }`;

  const listCard = (
    <Card
      title={view === "decisions" ? "Coaching decisions" : "Everything on record"}
      sub={
        view === "decisions"
          ? "Plan changes, reviews, setup and package"
          : `What ${clientFirst} logged, what you did and what FitBud flagged`
      }
      testId="history-list"
      action={
        <Seg
          aria-label="What to show"
          value={view}
          onChange={(next) => updateFilters({ view: next })}
          options={[
            { value: "decisions", label: "Decisions" },
            { value: "all", label: "Everything" },
          ]}
        />
      }
    >
      <div className="history-toolbar" role="group" aria-label="History filters">
        <label className="history-search" htmlFor={searchId}>
          <Search className="ui-i" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder="Search history"
            aria-label="Search history"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {view === "all" ? (
          <ChipMenu
            label="Type"
            aria-label="Type"
            options={[
              { value: "", label: "All" },
              ...HISTORY_KIND_GROUPS.map((group) => ({
                value: group.id,
                label: group.label,
              })),
            ]}
            value={kindGroup ?? ""}
            onChange={(value) =>
              // Keep "Everything" when the type goes back to All.
              value
                ? updateFilters({ kind: value as HistoryKindGroupId })
                : updateFilters({ view: "all" })
            }
          />
        ) : null}
        <ChipMenu
          icon={<CalendarDays className="ui-i" aria-hidden="true" />}
          aria-label="Date range"
          options={RANGE_OPTIONS}
          value={rangeMode}
          valueLabel={rangeChip}
          onChange={(value) => updateFilters({ range: value })}
        />
        {filtersActive ? (
          <button
            type="button"
            className="ui-btn ui-btn-ghost ui-btn-sm history-clear-filters"
            onClick={clearFilters}
          >
            Clear filters
          </button>
        ) : null}
        {rangeMode === "custom" ? (
          <form
            className="history-date-filters"
            aria-label="Date range"
            onSubmit={(event) => event.preventDefault()}
          >
            <label className="history-date">
              <span>From</span>
              <DateInput clearable value={occurredFrom} onChange={(value) => updateFilters({ occurredFrom: value })} />
            </label>
            <label className="history-date">
              <span>To</span>
              <DateInput clearable value={occurredTo} onChange={(value) => updateFilters({ occurredTo: value })} />
            </label>
          </form>
        ) : null}
      </div>

      {error ? (
        <ErrorState
          message={userFacingMessage(error)}
          kind={error.kind}
          requestId={error.requestId}
          screenId="TW-21"
          onRetry={() => void load()}
        />
      ) : null}

      {!listReady && !error ? <LoadingCards label="Loading history…" /> : null}

      {empty ? (
        <EmptyState
          icon={<History size={20} strokeWidth={1.75} aria-hidden />}
          title={
            filtersActive
              ? "Nothing in this range"
              : view === "decisions"
                ? "No coaching decisions yet"
                : "Nothing recorded yet"
          }
          meta={
            filtersActive
              ? "Clear the filters to see the rest."
              : view === "decisions"
                ? `Plan changes and check-in reviews show here. What ${clientFirst} logs is under Everything.`
                : `What ${clientFirst} logs and what you change shows here.`
          }
        />
      ) : null}

      {noMatches ? (
        <p className="fc-none" role="status">
          Nothing matches “{query.trim()}”.
        </p>
      ) : null}

      {listReady && groups.length > 0 ? (
        <div data-testid="history-days">
          {groups.map((group) => (
            <section
              key={group.date}
              data-testid="history-day"
              aria-label={group.sub ? `${group.heading}, ${group.sub}` : group.heading}
            >
              <h3 className="fc-group">
                {group.heading}
                {group.sub ? <span>{group.sub}</span> : null}
              </h3>
              <ol className={view === "decisions" ? "fc-list fc-stack" : "fc-list"}>
                {group.items.map((item) => {
                  const line = historyLine(item, names);
                  return (
                    <li key={`${item.kind}:${item.id}`}>
                      <CardRow
                        icon={historyKindIcon(item.kind)}
                        tone={historyKindTile(item)}
                        title={
                          <>
                            {line.lead}
                            {line.bold}
                            {line.tail}
                          </>
                        }
                        sub={line.meta}
                        to={historySourceHref(relationshipId, item) ?? undefined}
                        end={
                          <time
                            className="history-row-time"
                            dateTime={item.occurredAt}
                            title={formatHistoryWhen(item.occurredAt, timeZone, now)}
                          >
                            {view === "all"
                              ? formatClockTime(item.occurredAt, timeZone)
                              : formatHistoryWhen(item.occurredAt, timeZone, now)}
                          </time>
                        }
                        testId="history-row"
                      />
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      ) : null}

      {listReady && items.length > 0 ? (
        <EndlessRows
          more={Boolean(nextCursor)}
          loading={loadingMore}
          onMore={() => void load(nextCursor)}
          error={moreError}
          end={items.length > PAGE_SIZE && !needle ? "That’s the whole history" : undefined}
          noun="history"
        />
      ) : null}
    </Card>
  );

  return (
    <div className="workspace-page history-page" data-testid="screen-TW-21">
      {!online ? (
        <p className="form-error" role="status">
          You&apos;re offline. History may be out of date until you reconnect.
        </p>
      ) : null}

      <h1 id="history-heading" className="sr-only">
        History
      </h1>

      <CardColumns
        main={listCard}
        side={
          <CoachNotesCard
            relationshipId={relationshipId}
            refreshEpoch={refreshEpoch}
            online={online}
            readOnly={ended}
            first={6}
            screenId="TW-21"
            onAdd={() => openWorkspaceModal({ type: "note" })}
            onEdit={(note) => openWorkspaceModal({ type: "note", note })}
          />
        }
      />
    </div>
  );
}
