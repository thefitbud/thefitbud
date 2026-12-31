import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import type { ClientDirectoryItem, OnboardingStatus } from "@fitbud/contracts";
import { labelFor } from "@fitbud/core";
import { ClientRow } from "../components/ClientRow";
import { FilterBar } from "../components/FilterBar";
import {
  ErrorState,
  errorKindFromFailure,
  type ErrorKind,
} from "../components/StatePanels";
import { Button } from "../components/ui/Button";
import { apiClient } from "../lib/api";
import {
  CLIENT_ADHERENCE_FILTERS,
  CLIENT_RENEWAL_FILTERS,
  CLIENT_SORTS,
  CLIENT_STATUS_FILTERS,
  clientSortLabel,
  clientDirectoryFilterKey,
  clientDirectoryFiltersFromKey,
  clientDirectoryListQuery,
  distinctGoalShorts,
  emptyClientDirectoryFilters,
  hasClientDirectoryFilters,
  pageClientDirectory,
  parseClientDirectoryFilters,
  renewalFilterLabel,
  toggleClientDirectoryValue,
  writeClientDirectoryFilters,
  type ClientDirectoryFilters,
  type ClientDirectorySort,
  type RenewalFilter,
} from "../lib/clients";
import { DayDomainSwitch, useDayDomain } from "../components/day-marks/DayDomainSwitch";
import { DayMarkLegend, DayTrackHead } from "../components/day-marks/DayMarks";
import { domainTitle, lastSevenDates } from "../components/day-marks/marks";
import { useRecentDays } from "../components/day-marks/useRecentDays";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { localToday } from "../lib/checkinDue";
import "./ClientsPage.css";
import { EndlessRows, InfoTip, Seg, SelectInput } from "../components/ui";

const DIRECTORY_PAGE_LIMIT = 30;
const SEARCH_DEBOUNCE_MS = 250;
const ENDED_NOTE =
  "Ended clients are read-only. Their history and progress stay visible.";

type ClientsLoadError = {
  kind: ErrorKind;
  requestId?: string | null;
};

function clearFiltersKeepingSegment(
  f: ClientDirectoryFilters,
): ClientDirectoryFilters {
  return {
    ...emptyClientDirectoryFilters(),
    sort: f.sort,
    segment: f.segment,
    status: f.segment === "ended" ? ["ended"] : [],
  };
}

export function ClientsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = parseClientDirectoryFilters(searchParams);
  const isNarrow = useMediaQuery("(max-width: 1023px)");
  const [queryForRequest, setQueryForRequest] = useState(filters.q);
  const [items, setItems] = useState<ClientDirectoryItem[]>([]);
  const [facets, setFacets] = useState<{
    status?: Record<string, number>;
    adherence?: Record<string, number>;
    renewal?: Record<string, number>;
  } | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ClientsLoadError | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [goalOptions, setGoalOptions] = useState<string[]>([]);
  // -1 until the arrow keys are used, so no row looks picked on arrival.
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const generation = useRef(0);
  /** A next page is on its way, so the same cursor is not read twice. */
  const moreBusy = useRef(false);
  /** The filters the cursor belongs to; new filters never continue the old list. */
  const cursorKey = useRef<string | null>(null);

  useEffect(() => {
    if (filters.q === queryForRequest) return;
    if (!filters.q) {
      setQueryForRequest("");
      return;
    }
    const timeout = window.setTimeout(
      () => setQueryForRequest(filters.q),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [filters.q, queryForRequest]);

  const requestKey = clientDirectoryFilterKey({
    ...filters,
    q: queryForRequest,
  });

  useEffect(() => {
    const id = ++generation.current;
    const active = clientDirectoryFiltersFromKey(requestKey);
    setLoading(true);
    setLoadingMore(false);
    moreBusy.current = false;
    cursorKey.current = null;
    setError(null);
    setLoadMoreError(null);
    setItems([]);
    setNextCursor(null);
    void apiClient
      .listClients(
        clientDirectoryListQuery(active, { limit: DIRECTORY_PAGE_LIMIT }),
      )
      .then((page) => {
        if (generation.current !== id) return;
        cursorKey.current = requestKey;
        setItems(page.items);
        setNextCursor(page.nextCursor);
        setFacets(page.facets ?? null);
        setSelectedIndex(-1);
      })
      .catch((err: unknown) => {
        if (generation.current !== id) return;
        const apiErr = err instanceof ApiClientError ? err : null;
        setError({
          kind: errorKindFromFailure({
            status: apiErr?.status,
            code: apiErr?.code,
            message: apiErr?.message,
          }),
          requestId: apiErr?.requestId ?? null,
        });
      })
      .finally(() => {
        if (generation.current === id) setLoading(false);
      });
    return () => {
      generation.current += 1;
    };
  }, [requestKey, reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    void pageClientDirectory((query) => apiClient.listClients(query), {
      ...emptyClientDirectoryFilters(),
      segment: "current",
    })
      .then((page) => {
        if (!cancelled) setGoalOptions(distinctGoalShorts(page));
      })
      .catch(() => {
        if (!cancelled) setGoalOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function updateFilters(
    change: (current: ClientDirectoryFilters) => ClientDirectoryFilters,
    options?: { replace?: boolean },
  ) {
    setSearchParams(
      (current) =>
        writeClientDirectoryFilters(
          current,
          change(parseClientDirectoryFilters(current)),
        ),
      // Push pill/segment changes so Back restores prior filters (TW-06).
      // Debounced search typing may still replace to avoid history spam.
      { replace: options?.replace ?? false },
    );
  }

  function loadMore() {
    const cursor = nextCursor;
    const id = generation.current;
    if (!cursor || moreBusy.current || cursorKey.current !== requestKey) return;
    moreBusy.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    void apiClient
      .listClients(
        clientDirectoryListQuery(clientDirectoryFiltersFromKey(requestKey), {
          cursor,
          limit: DIRECTORY_PAGE_LIMIT,
        }),
      )
      .then((page) => {
        if (generation.current !== id) return;
        setItems((current) => {
          const idOf = (item: ClientDirectoryItem) => item.relationshipId ?? item.invitationId;
          const seen = new Set(current.map(idOf));
          return [...current, ...page.items.filter((item) => !seen.has(idOf(item)))];
        });
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => {
        if (generation.current !== id) return;
        setLoadMoreError(
          userFacingMessage(err, { fallback: "Could not load more clients." }),
        );
      })
      .finally(() => {
        if (generation.current !== id) return;
        moreBusy.current = false;
        setLoadingMore(false);
      });
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      // Keys typed in the toolbar (search, dropdown buttons, menus) are not
      // row navigation.
      if (
        event.target instanceof Element &&
        event.target.closest("input, button, a, [role='menu']")
      ) {
        return;
      }
      if (event.key === "ArrowDown" || event.key === "j") {
        event.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
      } else if (event.key === "ArrowUp" || event.key === "k") {
        event.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (event.key === "Enter" && items[selectedIndex]) {
        const row = document.querySelectorAll("[data-client-row]")[
          selectedIndex
        ] as HTMLElement | undefined;
        row?.click();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedIndex]);


  const goalChoices = distinctGoalShorts([
    ...goalOptions.map((goalShort) => ({ goalShort })),
    ...filters.goal.map((goalShort) => ({ goalShort })),
  ]);
  // The Ended segment pins status=ended; that is the segment, not a filter.
  const filtersActive = hasClientDirectoryFilters({
    ...filters,
    status: filters.status.filter((s) => s !== "ended"),
  });
  const isEnded = filters.segment === "ended";
  const today = localToday();
  const dates = lastSevenDates(today);
  const [domain, setDomain] = useDayDomain();
  const recent = useRecentDays(
    isEnded
      ? []
      : items.flatMap((item) =>
          item.status === "active" && item.relationshipId ? [item.relationshipId] : [],
        ),
  );
  const rowMarks = (item: ClientDirectoryItem) => ({
    recent: item.relationshipId ? recent.byClient.get(item.relationshipId) : undefined,
    recentStatus: recent.status,
    dates,
    domain,
  });
  // Facets count every directory row regardless of filters (API directory).
  const statusFacets = facets?.status ?? null;
  const currentCount = statusFacets
    ? CLIENT_STATUS_FILTERS.reduce(
        (sum, value) => sum + (statusFacets[value] ?? 0),
        0,
      )
    : null;
  const endedCount = statusFacets ? (statusFacets.ended ?? 0) : null;
  const activeCount = statusFacets ? (statusFacets.active ?? 0) : null;

  const listSettled = !loading && !error;
  const listEmpty = listSettled && items.length === 0;
  // True empty: no current clients and no ended clients either (frame 138 hides
  // the filter bar and segment). A Current-only zero with ended clients still
  // keeps the toolbar so the trainer can switch segments.
  const isTrueEmpty =
    listEmpty &&
    !filtersActive &&
    !isEnded &&
    (endedCount === null || endedCount === 0);
  const isEndedEmpty = listEmpty && isEnded && !filtersActive;
  const isFilteredEmpty = listEmpty && !isTrueEmpty && !isEndedEmpty;

  function selectSegment(segment: "current" | "ended") {
    updateFilters((f) =>
      segment === "ended"
        ? {
            ...f,
            segment: "ended",
            status: ["ended"],
            adherenceState: [],
            renewal: [],
            updates: false,
            paused: false,
          }
        : {
            ...f,
            segment: "current",
            status: f.status.filter((s) => s !== "ended"),
          },
    );
  }

  const segmentSwitch = (
    <Seg
      aria-label="Which clients to show"
      value={filters.segment}
      onChange={selectSegment}
      options={[
        { value: "current", label: "Current", count: currentCount },
        { value: "ended", label: "Ended", count: endedCount },
      ]}
    />
  );

  /** How the list is ordered and what its days show; the filters above choose who is on it. */
  const listHead = (
    <div className="clients-list-head">
      <label className="filter-sort">
        <span>Sort</span>
        <SelectInput
          fit
          value={filters.sort}
          onChange={(sort) =>
            updateFilters((f) => ({ ...f, sort: sort as ClientDirectorySort }))
          }
          options={CLIENT_SORTS.map((value) => ({ value, label: clientSortLabel(value) }))}
        />
      </label>
      {isEnded ? null : (
        <span className="clients-days">
          <span aria-hidden="true">Last 7 days</span>
          <DayDomainSwitch value={domain} onChange={setDomain} />
        </span>
      )}
    </div>
  );

  const headerSubtitle = isTrueEmpty ? (
    <p className="clients-count muted" aria-live="polite">
      No clients yet
    </p>
  ) : currentCount !== null && activeCount !== null ? (
    <p className="clients-count muted" aria-live="polite">
      {currentCount} {currentCount === 1 ? "client" : "clients"} ·{" "}
      {activeCount} active
    </p>
  ) : (
    <p className="clients-count" aria-hidden="true" />
  );

  return (
    <section className="page clients-page" data-testid="screen-TW-06">
      <header className="page-header clients-header">
        <div>
          <h1>Clients</h1>
          {headerSubtitle}
        </div>
        <div className="clients-header-acts">
          {isTrueEmpty ? null : segmentSwitch}
          <Link
            to="/clients/add"
            className={`ui-btn ${isTrueEmpty ? "ui-btn-secondary" : "ui-btn-primary"} clients-add`}
            data-tour="add-client"
          >
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Add client
          </Link>
        </div>
      </header>

      {!isTrueEmpty ? (
        <FilterBar
          search={filters.q}
          onSearchChange={(q) =>
            updateFilters((f) => ({ ...f, q }), { replace: true })
          }
          showClear={filtersActive}
          onClear={() => updateFilters(clearFiltersKeepingSegment)}
          updates={
            isEnded
              ? undefined
              : {
                  active: filters.updates,
                  onToggle: () =>
                    updateFilters((f) => ({ ...f, updates: !f.updates })),
                }
          }
          paused={
            isEnded
              ? undefined
              : {
                  active: filters.paused,
                  onToggle: () =>
                    updateFilters((f) => ({ ...f, paused: !f.paused })),
                }
          }
          status={
            isEnded
              ? undefined
              : {
                  label: "Status",
                  selected: filters.status.filter((s) => s !== "ended"),
                  options: CLIENT_STATUS_FILTERS.map((value) => ({
                    value,
                    label: labelFor("onboarding_status", value),
                    count: facets?.status?.[value],
                  })),
                  onToggle: (value) =>
                    updateFilters((f) => ({
                      ...f,
                      status: toggleClientDirectoryValue(
                        CLIENT_STATUS_FILTERS,
                        f.status.filter((s) => s !== "ended"),
                        value as OnboardingStatus,
                      ),
                    })),
                  onClear: () =>
                    updateFilters((f) => ({
                      ...f,
                      status: f.segment === "ended" ? ["ended"] : [],
                    })),
                }
          }
          adherence={
            isEnded
              ? undefined
              : {
                  label: "Adherence",
                  selected: filters.adherenceState,
                  options: CLIENT_ADHERENCE_FILTERS.map((value) => ({
                    value,
                    label: labelFor("adherence_state", value),
                    count: facets?.adherence?.[value],
                  })),
                  onToggle: (value) =>
                    updateFilters((f) => ({
                      ...f,
                      adherenceState: toggleClientDirectoryValue(
                        CLIENT_ADHERENCE_FILTERS,
                        f.adherenceState,
                        value as (typeof CLIENT_ADHERENCE_FILTERS)[number],
                      ),
                    })),
                  onClear: () => updateFilters((f) => ({ ...f, adherenceState: [] })),
                }
          }
          goal={{
            label: "Goal",
            selected: filters.goal,
            options: goalChoices.map((value) => ({ value, label: value })),
            onToggle: (value) =>
              updateFilters((f) => ({
                ...f,
                goal: toggleClientDirectoryValue(goalChoices, f.goal, value),
              })),
            onClear: () => updateFilters((f) => ({ ...f, goal: [] })),
          }}
          renewal={
            isEnded
              ? undefined
              : {
                  label: "Renewal",
                  selected: filters.renewal,
                  options: CLIENT_RENEWAL_FILTERS.map((value) => ({
                    value,
                    label: renewalFilterLabel(value),
                    count: facets?.renewal?.[value],
                  })),
                  onToggle: (value) =>
                    updateFilters((f) => ({
                      ...f,
                      renewal: toggleClientDirectoryValue(
                        CLIENT_RENEWAL_FILTERS,
                        f.renewal,
                        value as RenewalFilter,
                      ),
                    })),
                  onClear: () => updateFilters((f) => ({ ...f, renewal: [] })),
                }
          }
        />
      ) : null}

      {loading && items.length === 0 ? (
        <div className="clients-skel" role="status" aria-busy="true">
          <span className="sr-only">Loading…</span>
          <div className="clients-skel-bar" aria-hidden="true">
            <span className="ui-skel" />
            <span className="ui-skel" />
          </div>
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="clients-skel-row" aria-hidden="true">
              <span className="ui-skel" />
              <span className="ui-skel" />
              <span className="ui-skel" />
              <span className="ui-skel" />
            </div>
          ))}
        </div>
      ) : null}

      {error && items.length === 0 ? (
        <div className="state-card-mount clients-state-mount">
          <ErrorState
            title="Couldn't load your clients"
            kind={error.kind}
            requestId={error.requestId}
            screenId="TW-06"
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        </div>
      ) : null}

      {isFilteredEmpty ? (
        <div
          className="clients-state-panel"
          data-testid="clients-empty"
          role="status"
        >
          <h2>No clients match these filters</h2>
          <p>Try fewer filters, or clear them to see everyone.</p>
          <Button
            variant="secondary"
            onClick={() => updateFilters(clearFiltersKeepingSegment)}
          >
            Clear filters
          </Button>
        </div>
      ) : null}

      {isEndedEmpty ? (
        <div className="clients-state-panel" data-testid="clients-empty" role="status">
          <h2>No ended clients</h2>
          <p>When you end coaching, the client moves here with their history.</p>
        </div>
      ) : null}

      {isTrueEmpty ? (
        <div
          className="clients-state-panel"
          data-testid="clients-empty"
          role="status"
        >
          <h2>No clients yet</h2>
          <p>Invite your first client to start coaching.</p>
          <Link to="/clients/add" className="ui-btn ui-btn-primary">
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Add client
          </Link>
        </div>
      ) : null}

      {items.length > 0 ? (
        isNarrow ? (
          <div className="client-card-stack">
            {listHead}
            {isEnded ? null : (
              <div className="clients-week-head">
                <DayTrackHead dates={dates} today={today} label="none">
                  {domainTitle(domain)}
                </DayTrackHead>
              </div>
            )}
            {items.map((item, index) => (
              <ClientRow
                key={
                  item.relationshipId ??
                  item.invitationId ??
                  `${item.traineeDisplayName}-${index}`
                }
                item={item}
                {...rowMarks(item)}
                layout="card"
                variant={isEnded ? "ended" : "current"}
                selected={index === selectedIndex}
              />
            ))}
            {isEnded ? (
              <p className="clients-ended-note muted">{ENDED_NOTE}</p>
            ) : (
              <div className="dm-foot">
                <DayMarkLegend domain={domain} />
              </div>
            )}
          </div>
        ) : (
          <div className="clients-table-wrap">
            {listHead}
            <table
              className={
                isEnded ? "clients-table clients-table-ended" : "clients-table"
              }
            >
              <thead>
                {isEnded ? (
                  <tr>
                    <th className="col-client">Client</th>
                    <th className="col-status">Status</th>
                    <th className="col-coached">Coached</th>
                    <th className="col-plan">Last plan</th>
                    <td className="col-go" />
                  </tr>
                ) : (
                  <tr>
                    <th className="col-client">Client</th>
                    <th className="col-status">
                      Status
                      <InfoTip label="What the words mean" more="progress#status">
                        Needs attention has something open for you. No recent data means nothing was
                        logged for 14 days. Everyone else who is active is on track.
                      </InfoTip>
                    </th>
                    <th className="col-week">
                      <span className="sr-only">Last 7 days</span>
                      <DayTrackHead dates={dates} today={today} label="none">
                        {domainTitle(domain)}
                      </DayTrackHead>
                    </th>
                    <th className="col-checkin">Next check-in</th>
                    <th className="col-plan">Plan</th>
                    <th className="col-renewal">Renewal</th>
                    <td className="col-go" />
                  </tr>
                )}
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <ClientRow
                    key={
                      item.relationshipId ??
                      item.invitationId ??
                      `${item.traineeDisplayName}-${index}`
                    }
                    item={item}
                    {...rowMarks(item)}
                    variant={isEnded ? "ended" : "current"}
                    selected={index === selectedIndex}
                  />
                ))}
              </tbody>
            </table>
            {isEnded ? (
              <p className="clients-ended-note muted">{ENDED_NOTE}</p>
            ) : (
              <div className="dm-foot">
                <DayMarkLegend domain={domain} />
              </div>
            )}
          </div>
        )
      ) : null}

      {items.length > 0 ? (
        <EndlessRows
          more={Boolean(nextCursor)}
          loading={loadingMore}
          onMore={loadMore}
          error={loadMoreError}
          end={items.length > DIRECTORY_PAGE_LIMIT ? `All ${items.length} clients` : undefined}
          noun="clients"
        />
      ) : null}
    </section>
  );
}
