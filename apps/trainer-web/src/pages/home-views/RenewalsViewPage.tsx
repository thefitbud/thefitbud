import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, Wallet } from "lucide-react";
import type { SubscriptionAttentionItem } from "@fitbud/contracts";
import { formatCivilDate, formatLocalDate, labelFor } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { apiClient } from "../../lib/api";
import { pageClientDirectory } from "../../lib/clients";
import { HomeView, ViewEmpty, ViewError, ViewFilters, ViewSkeleton, ViewStale } from "./HomeView";

/* ------------------------------------------------------------------ */
/* Shared by the renewals and asks views (Z7-10).                      */
/* ------------------------------------------------------------------ */

/** Poll while the tab is visible, the same cadence as Home. */
export const VIEW_POLL_MS = 45_000;

/** Runs `tick` every 45 s while the tab is visible, and once on return. */
export function useVisiblePoll(tick: () => void): void {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    let timer: number | null = null;
    const start = () => {
      if (timer != null) window.clearInterval(timer);
      timer = window.setInterval(() => {
        if (!document.hidden) ref.current();
      }, VIEW_POLL_MS);
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timer != null) window.clearInterval(timer);
        timer = null;
        return;
      }
      ref.current();
      start();
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer != null) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}

/** relationshipId → client name, from every page of the client directory. */
export async function loadClientNames(): Promise<Map<string, string>> {
  const items = await pageClientDirectory((query) => apiClient.listClients(query));
  const map = new Map<string, string>();
  for (const row of items) {
    if (row.relationshipId && row.traineeDisplayName) {
      map.set(row.relationshipId, row.traineeDisplayName);
    }
  }
  return map;
}

/* ------------------------------------------------------------------ */
/* Renewals due                                                       */
/* ------------------------------------------------------------------ */

type Bucket = "expired" | "week";
type Filter = "all" | Bucket;

const BUCKETS: Bucket[] = ["expired", "week"];
const BUCKET_HEADING: Record<Bucket, string> = {
  expired: "Expired",
  week: "Due in the next 7 days",
};
const FILTER_LABEL: Record<Filter, string> = {
  all: "All",
  expired: "Expired",
  week: "Next 7 days",
};

function bucketOf(item: SubscriptionAttentionItem): Bucket {
  return item.renewalState === "expired" ? "expired" : "week";
}

function civilDayNumber(localDate: string): number {
  const [y, m, d] = localDate.split("-").map(Number);
  return Math.round(Date.UTC(y!, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/** Days from the trainer's today to the renewal date (negative when past). */
export function daysUntil(renewsOn: string, today: string): number {
  return civilDayNumber(renewsOn) - civilDayNumber(today);
}

/** How far that date is, in words: "4 days ago", "Today", "In 5 days". */
export function renewalDistance(renewsOn: string, today: string): string {
  const days = daysUntil(renewsOn, today);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

export function subscriptionHref(relationshipId: string): string {
  // D14 final destination: the Client settings subscription section (W8 Z8-3).
  return `/clients/${encodeURIComponent(relationshipId)}/settings#subscription`;
}

/**
 * D13/D14 full view: every subscription that has ended or renews within the
 * renewal window (DS1). A row opens that client's subscription in Client settings (D14).
 * Tracking only: FitBud does not charge clients.
 */
export function RenewalsViewPage() {
  const { me } = useAuth();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const today = formatLocalDate(new Date(), timeZone);

  const [params, setParams] = useSearchParams();
  const filterParam = params.get("when");
  const filter: Filter =
    filterParam === "expired" || filterParam === "week" ? filterParam : "all";

  const [items, setItems] = useState<SubscriptionAttentionItem[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<{ reason: unknown } | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const loadedRef = useRef(false);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    const quiet = opts?.quiet === true;
    if (!quiet) setError(null);
    const [subs, clients] = await Promise.allSettled([
      apiClient.listSubscriptionAttention(),
      loadClientNames(),
    ]);
    if (clients.status === "fulfilled") setNames(clients.value);
    if (subs.status === "fulfilled") {
      loadedRef.current = true;
      setItems(subs.value.items);
      setRefreshError(false);
      setError(null);
      return;
    }
    if (loadedRef.current) {
      if (!quiet) setRefreshError(true);
      return;
    }
    setError({ reason: subs.reason });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useVisiblePoll(() => void load({ quiet: true }));

  const rows = useMemo(() => {
    if (!items) return [];
    return [...items].sort((a, b) => {
      const byDate = a.renewsOn.localeCompare(b.renewsOn);
      if (byDate !== 0) return byDate;
      const an = names.get(a.coachingRelationshipId) ?? a.planName;
      const bn = names.get(b.coachingRelationshipId) ?? b.planName;
      return an.localeCompare(bn);
    });
  }, [items, names]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      expired: rows.filter((r) => bucketOf(r) === "expired").length,
      week: rows.filter((r) => bucketOf(r) === "week").length,
    }),
    [rows],
  );

  const sections = BUCKETS.filter((b) => filter === "all" || filter === b)
    .map((bucket) => ({
      bucket,
      rows: rows.filter((r) => bucketOf(r) === bucket),
    }))
    .filter((s) => s.rows.length > 0);

  function setFilter(next: Filter) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "all") p.delete("when");
        else p.set("when", next);
        return p;
      },
      { replace: true },
    );
  }

  const loading = items === null && !error;
  const empty = items !== null && rows.length === 0;

  return (
    <HomeView
      testId="screen-home-renewals"
      title="Renewals due"
      count={counts.all}
      countLabel={`${counts.all} ${counts.all === 1 ? "renewal" : "renewals"}`}
      sub={
        empty
          ? "Subscriptions that ended or end in the next 7 days."
          : "Subscriptions that ended or end in the next 7 days. Payments are tracked only; FitBud does not charge clients."
      }
    >
      {error ? (
        <ViewError
          title="Couldn't load renewals"
          reason={error.reason}
          onRetry={() => void load()}
        />
      ) : null}

      {loading ? <ViewSkeleton label="Loading renewals" /> : null}

      {empty ? (
        <ViewEmpty
          icon={<Wallet size={28} strokeWidth={1.75} aria-hidden />}
          title="No renewals in the next 7 days"
        >
          When a client&apos;s subscription ends within 7 days, it shows here with a link to
          their subscription.
        </ViewEmpty>
      ) : null}

      {items !== null && rows.length > 0 ? (
        <div className="hv-card">
          <div className="hv-card-h">
            <ViewFilters
              label="Filter by due date"
              options={(["all", ...BUCKETS] as const).map((key) => ({
                value: key,
                label: FILTER_LABEL[key],
                count: counts[key],
              }))}
              value={filter}
              onChange={setFilter}
            />
          </div>
          {refreshError ? <ViewStale what="renewals" onRetry={() => void load()} /> : null}
          {sections.map((section) => (
            <section key={section.bucket} aria-labelledby={`hv-sec-${section.bucket}`}>
              <h2
                className={`hv-sec${section.bucket === "expired" ? " is-critical" : ""}`}
                id={`hv-sec-${section.bucket}`}
              >
                {BUCKET_HEADING[section.bucket]}
              </h2>
              <ul className="hv-list">
                {section.rows.map((item) => {
                  const name = names.get(item.coachingRelationshipId) ?? "Client";
                  const plan = `${item.planName} · ${labelFor("payment_frequency", item.paymentFrequency)}`;
                  const when = `${item.renewalState === "expired" ? "Ended" : "Due"} ${formatCivilDate(item.renewsOn)}`;
                  const distance = renewalDistance(item.renewsOn, today);
                  return (
                    <li key={item.coachingRelationshipId}>
                      <Link
                        className="hv-row hv-row-rn"
                        to={subscriptionHref(item.coachingRelationshipId)}
                        aria-label={`${name}. ${plan}. ${when}, ${distance}. Open subscription.`}
                      >
                        <b>{name}</b>
                        <span data-part="what">{plan}</span>
                        <span data-part="when">{when}</span>
                        <span data-part="far">{distance}</span>
                        <ChevronRight size={18} strokeWidth={1.75} aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
    </HomeView>
  );
}
