import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { BackLink } from "../../components/BackLink";
import { ErrorState, errorKindFromFailure } from "../../components/StatePanels";
import type { ErrorKind } from "../../components/StatePanels";
import { StatusChip } from "../../components/StatusChip";
import {
  DayDomainSwitch,
  useDayDomain,
} from "../../components/day-marks/DayDomainSwitch";
import {
  ClientDayTrack,
  DOMAIN_REASON,
  ReasonChips,
  SignalsHead,
} from "../../components/day-marks/AttentionSignals";
import { DayMarkLegend } from "../../components/day-marks/DayMarks";
import { lastSevenDates } from "../../components/day-marks/marks";
import { useRecentDays } from "../../components/day-marks/useRecentDays";
import { useBackTo } from "../../layout/pageScroll";
import { apiClient } from "../../lib/api";
import { attentionReasons } from "../../lib/attentionReasons";
import {
  issueLine,
  type AttentionGroup,
  type AttentionItem,
} from "../../lib/attentionIssueLine";
import {
  formatOpenFor,
  isOpenAttention,
  leadItem,
  oldestOpenMinutes,
  openForSentence,
  severityRank,
} from "../../lib/attentionRow";
import { localToday } from "../../lib/checkinDue";
import { quietSinceText } from "../../lib/lastLogged";
import { stage1Api } from "../../lib/stage1-api";
import { useRealtimeHints } from "../../realtime/useRealtimeHints";
import "./home-views.css";
import { clientToneClass } from "../../lib/avatar";

type Severity = AttentionItem["severity"];
type Filter = "all" | Severity;

type Row = {
  group: AttentionGroup;
  primary: AttentionItem;
  severity: Severity;
  ageMinutes: number;
};

type LoadError = { message: string; requestId: string | null; kind: ErrorKind };

/** Poll while the tab is visible, the same cadence as Home. */
const POLL_MS = 45_000;

const SEVERITY_ORDER: Severity[] = ["critical", "attention"];
const SEVERITY_HEADING: Record<Severity, string> = {
  critical: "Critical",
  attention: "Attention",
};

function toRow(group: AttentionGroup): Row | null {
  if (!group.items.some(isOpenAttention)) return null;
  const primary = leadItem(group);
  if (!primary) return null;
  return {
    group,
    primary,
    severity: primary.severity,
    ageMinutes: oldestOpenMinutes(group),
  };
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}

function loadErrorFrom(err: unknown): LoadError {
  if (err instanceof ApiClientError) {
    return {
      message: userFacingMessage(err),
      requestId: err.requestId ?? null,
      kind: errorKindFromFailure({
        status: err.status,
        code: err.code,
        message: userFacingMessage(err),
      }),
    };
  }
  return {
    message: "Could not load needs attention.",
    requestId: null,
    kind: "server",
  };
}

/**
 * D13 full view: every client with an open coaching item, grouped by
 * severity (DS1). A row opens that client's panel on Home (D-W7-2).
 */
export function AttentionViewPage() {
  const goHome = useBackTo("/");
  const [params, setParams] = useSearchParams();
  const filterParam = params.get("severity");
  const filter: Filter =
    filterParam === "critical" || filterParam === "attention"
      ? filterParam
      : "all";

  const [groups, setGroups] = useState<AttentionGroup[] | null>(null);
  const [activeClients, setActiveClients] = useState<number | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const loadedRef = useRef(false);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    const quiet = opts?.quiet === true;
    if (!quiet) setError(null);
    try {
      const res = await stage1Api.getAttentionGroups();
      loadedRef.current = true;
      setGroups(res.groups);
      setRefreshError(false);
      setError(null);
    } catch (err) {
      // A failed refresh keeps the rows on screen; only a first load fails loud.
      if (loadedRef.current) {
        if (!quiet) setRefreshError(true);
        return;
      }
      setError(loadErrorFrom(err));
    }
  }, []);

  const loadActiveCount = useCallback(async () => {
    try {
      const res = await apiClient.listClients({ status: ["active"], limit: 1 });
      const count = res.facets?.status?.active;
      setActiveClients(typeof count === "number" ? count : null);
    } catch {
      // The empty state falls back to copy without a number.
      setActiveClients(null);
    }
  }, []);

  useEffect(() => {
    void load();
    let timer: number | null = null;
    const start = () => {
      if (timer != null) window.clearInterval(timer);
      timer = window.setInterval(() => {
        if (!document.hidden) void load({ quiet: true });
      }, POLL_MS);
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timer != null) window.clearInterval(timer);
        timer = null;
        return;
      }
      void load({ quiet: true });
      start();
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer != null) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  const rows = useMemo(() => {
    if (!groups) return [];
    return groups
      .map(toRow)
      .filter((row): row is Row => row !== null)
      .sort((a, b) => {
        const sev = severityRank(a.severity) - severityRank(b.severity);
        if (sev !== 0) return sev;
        if (a.ageMinutes !== b.ageMinutes) return b.ageMinutes - a.ageMinutes;
        return a.group.traineeDisplayName.localeCompare(
          b.group.traineeDisplayName,
        );
      });
  }, [groups]);

  // The count only appears in the empty state; fetch it only then.
  const isEmpty = groups !== null && rows.length === 0;
  useEffect(() => {
    if (isEmpty) void loadActiveCount();
  }, [isEmpty, loadActiveCount]);

  const relationshipIds = useMemo(
    () => (groups ?? []).map((g) => g.relationshipId),
    [groups],
  );
  const today = localToday();
  const dates = useMemo(() => lastSevenDates(today), [today]);
  const [domain, setDomain] = useDayDomain();
  const recentDays = useRecentDays(relationshipIds, groups);
  useRealtimeHints(apiClient, relationshipIds, () => {
    void load({ quiet: true });
  });

  const counts = useMemo(
    () => ({
      all: rows.length,
      critical: rows.filter((r) => r.severity === "critical").length,
      attention: rows.filter((r) => r.severity === "attention").length,
    }),
    [rows],
  );

  const sections = SEVERITY_ORDER.filter(
    (sev) => filter === "all" || filter === sev,
  )
    .map((sev) => ({
      severity: sev,
      rows: rows.filter((r) => r.severity === sev),
    }))
    .filter((s) => s.rows.length > 0);

  function setFilter(next: Filter) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "all") p.delete("severity");
        else p.set("severity", next);
        return p;
      },
      { replace: true },
    );
  }

  const loading = groups === null && !error;
  const empty = isEmpty;

  return (
    <div className="hv-page" data-testid="screen-home-attention">
      <BackLink to="/" onClick={goHome}>Home</BackLink>

      <header className="hv-hdr">
        <div className="hv-hdr-main">
          <h1 className="hv-title">
            Needs attention
            {groups !== null ? (
              <span className="hv-count" aria-label={`${counts.all} clients`}>
                {counts.all}
              </span>
            ) : null}
          </h1>
          <p className="hv-sub">
            {empty
              ? "Every client with an open item, most urgent first."
              : "Every client with an open item, most urgent first. Click a row to review it."}
          </p>
        </div>
      </header>

      {error ? (
        <ErrorState
          title="Couldn't load needs attention"
          message={userFacingMessage(error)}
          kind={error.kind}
          requestId={error.requestId}
          onRetry={() => void load()}
        />
      ) : null}

      {loading ? (
        <div className="hv-card" aria-busy="true" aria-label="Loading needs attention">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="hv-row hv-row-skel">
              <span className="hv-skel hv-skel-av" />
              <span className="hv-skel hv-skel-line" />
            </div>
          ))}
        </div>
      ) : null}

      {empty ? (
        <section className="hv-card hv-empty" aria-labelledby="hv-empty-title">
          <span className="hv-empty-ic" aria-hidden>
            <Check size={28} strokeWidth={2} />
          </span>
          <h2 id="hv-empty-title">No one needs you right now</h2>
          <p>
            {activeClients !== null && activeClients > 0
              ? `All ${activeClients} active ${activeClients === 1 ? "client is" : "clients are"} on track. `
              : "Your active clients are on track. "}
            New missed workouts, meals and overdue check-ins show up here.
          </p>
          <Link className="hv-btn" to="/" onClick={goHome}>
            <ChevronLeft size={16} strokeWidth={2} aria-hidden />
            Back to Home
          </Link>
        </section>
      ) : null}

      {groups !== null && rows.length > 0 ? (
        <>
          <div className="hv-bar">
          <div className="hv-filters" role="group" aria-label="Filter by severity">
            {(["all", "critical", "attention"] as const).map((key) => {
              const n = counts[key];
              if (key !== "all" && n === 0) return null;
              const label = key === "all" ? "All" : SEVERITY_HEADING[key];
              return (
                <button
                  key={key}
                  type="button"
                  className="hv-chip"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label} <span className="hv-num">{n}</span>
                </button>
              );
            })}
          </div>
          <DayDomainSwitch value={domain} onChange={setDomain} />
          </div>

          {refreshError ? (
            <p className="form-error" role="alert">
              Couldn&apos;t refresh needs attention ·{" "}
              <button type="button" className="text-link" onClick={() => void load()}>
                Retry
              </button>
            </p>
          ) : null}

          {recentDays.status === "failed" ? (
            <p className="hv-sub" role="status">
              Couldn&apos;t load the last 7 days ·{" "}
              <button type="button" className="text-link" onClick={recentDays.retry}>
                Retry
              </button>
            </p>
          ) : null}

          <div className="hv-card dm-list">
            <SignalsHead domain={domain} dates={dates} today={today} />
            {sections.map((section) => (
              <section
                key={section.severity}
                aria-labelledby={`hv-sec-${section.severity}`}
              >
                <h2 className="hv-sec" id={`hv-sec-${section.severity}`}>
                  {SEVERITY_HEADING[section.severity]} ·{" "}
                  <span className="hv-num">{section.rows.length}</span>
                </h2>
                <ul className="hv-list">
                  {section.rows.map((row) => {
                    const { group, primary } = row;
                    const issue = issueLine(group, primary);
                    const since = formatOpenFor(row.ageMinutes);
                    const openFor = openForSentence(row.ageMinutes);
                    const quiet = quietSinceText(group.lastLoggedOn, today);
                    const issueText = quiet ? `${issue.text} · ${quiet}` : issue.text;
                    return (
                      <li key={group.relationshipId}>
                        <Link
                          className="dm-row hv-signal"
                          to={`/?client=${encodeURIComponent(group.relationshipId)}`}
                          aria-label={`${group.traineeDisplayName}. ${SEVERITY_HEADING[row.severity]}. ${issueText}${issue.more ? `, plus ${issue.more} more` : ""}, ${openFor}. Open client panel.`}
                        >
                          <span className="dm-who">
                            <span
                              className={`hv-av ${clientToneClass(group.traineeDisplayName)}`}
                              aria-hidden
                            >
                              {initials(group.traineeDisplayName)}
                            </span>
                            <span className="dm-who-tx">
                              <b>{group.traineeDisplayName}</b>
                              <span className="dm-who-sub">
                                <StatusChip kind="severity" value={row.severity} />
                                <span className="dm-age" title={`Oldest item ${openFor}`}>
                                  {since}
                                </span>
                              </span>
                            </span>
                          </span>
                          <span data-part="tracks">
                            <ClientDayTrack
                              domain={domain}
                              item={recentDays.byClient.get(group.relationshipId)}
                              dates={dates}
                              status={recentDays.status}
                            />
                          </span>
                          <span
                            data-part="why"
                            title={quiet ? `${issue.title} · ${quiet}` : issue.title}
                          >
                            <ReasonChips
                              reasons={attentionReasons(group, today, DOMAIN_REASON[domain])}
                              max={2}
                            />
                          </span>
                          <span data-part="end">
                            <ChevronRight className="dm-chev" size={18} strokeWidth={1.75} aria-hidden />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <div className="dm-foot">
              <DayMarkLegend domain={domain} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
