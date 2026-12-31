import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { formatLocalDate } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import {
  AttentionBoard,
  type AttentionBoardHandle,
} from "../../components/attention/AttentionBoard";
import { openAttentionRows } from "../../components/attention/attentionRows";
import { ClientPanel } from "../../components/attention/ClientPanel";
import { useAttentionActions } from "../../components/attention/useAttentionActions";
import { useClientPanel } from "../../components/attention/useClientPanel";
import { useUndoToast } from "../../components/attention/useUndoToast";
import { useOnlineStatus } from "../../components/OfflineBanner";
import { apiClient } from "../../lib/api";
import { useHomeSections } from "../home/useHomeSections";
import { HomeView, ViewEmpty, ViewError, ViewFilters, ViewStale } from "./HomeView";

type Filter = "all" | "critical" | "attention";

/**
 * D13 full view: every client with an open coaching item, grouped by severity (DS1).
 * It is Home's list without its limit: a row opens the client's panel beside it.
 */
export function AttentionViewPage() {
  const { me } = useAuth();
  const online = useOnlineStatus();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const today = formatLocalDate(new Date(), timeZone);
  const [params, setParams] = useSearchParams();
  const severity = params.get("severity");
  const filter: Filter = severity === "critical" || severity === "attention" ? severity : "all";

  const home = useHomeSections({ timeZone, only: ["attention"] });
  const { groups, loading, refreshSection } = home;
  const error = home.sectionErrors.attention;
  const refresh = () => refreshSection("attention");

  const rows = useMemo(() => openAttentionRows(groups), [groups]);
  const shown = useMemo(
    () => (filter === "all" ? rows : rows.filter((row) => row.primary.severity === filter)),
    [filter, rows],
  );
  const critical = rows.filter((row) => row.primary.severity === "critical").length;

  const titleRef = useRef<HTMLHeadingElement>(null);
  const board = useRef<AttentionBoardHandle>(null);
  const panel = useClientPanel(shown);
  const { close } = panel;
  const closePanel = useCallback(() => {
    close();
    if (board.current) board.current.panelClosed();
    else titleRef.current?.focus();
  }, [close]);
  const { toast, say, clear } = useUndoToast();
  const { noted, remind } = useAttentionActions({
    hold: home.holdException,
    release: home.releaseException,
    clearHold: home.clearHold,
    refresh,
    say,
    clearToast: clear,
  });

  // Only the empty page says how many active clients there are; ask only then.
  const empty = !loading && !error && rows.length === 0;
  const [activeClients, setActiveClients] = useState<number | null>(null);
  useEffect(() => {
    if (!empty) return;
    let current = true;
    apiClient
      .listClients({ status: ["active"], limit: 1 })
      .then((res) => {
        const count = res.facets?.status?.active;
        if (current) setActiveClients(typeof count === "number" ? count : null);
      })
      .catch(() => {
        // The words without a number still hold.
        if (current) setActiveClients(null);
      });
    return () => {
      current = false;
    };
  }, [empty]);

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

  return (
    <HomeView
      testId="screen-home-attention"
      title="Needs attention"
      count={rows.length}
      countLabel={`${rows.length} ${rows.length === 1 ? "client" : "clients"}`}
      sub={
        empty
          ? "Every client with an open item, most urgent first."
          : "Every client with an open item, most urgent first. Open a row to review it."
      }
      titleRef={titleRef}
    >
      {error && rows.length === 0 ? (
        <ViewError title={error} reason={home.failures.attention} onRetry={() => void refresh()} />
      ) : empty ? (
        <ViewEmpty
          icon={<CircleCheck size={28} strokeWidth={1.75} aria-hidden />}
          title="No one needs you right now"
        >
          {activeClients !== null && activeClients > 0
            ? `All ${activeClients} active ${activeClients === 1 ? "client is" : "clients are"} on track. `
            : "Your active clients are on track. "}
          New missed workouts, meals and overdue check-ins show up here.
        </ViewEmpty>
      ) : (
        <AttentionBoard
          ref={board}
          rows={shown}
          today={today}
          loading={loading}
          loadingRows={10}
          reasons={3}
          openId={panel.clientId}
          online={online}
          fallbackFocus={titleRef}
          onOpen={panel.openClient}
          onNoted={noted}
          onRemind={(rid, id) => void remind(rid, id)}
          onSay={say}
          head={
            loading && rows.length === 0 ? (
              <span className="hv-filters-wait ui-skel" aria-hidden />
            ) : (
              <ViewFilters
                label="Filter by severity"
                options={[
                  { value: "all", label: "All", count: rows.length },
                  { value: "critical", label: "Critical", count: critical },
                  { value: "attention", label: "Attention", count: rows.length - critical },
                ]}
                value={filter}
                onChange={setFilter}
              />
            )
          }
          notice={error ? <ViewStale what="needs attention" onRetry={() => void refresh()} /> : null}
          empty={
            <div className="ab-empty" role="status">
              <CircleCheck size={28} strokeWidth={1.75} aria-hidden />
              <h3>{filter === "critical" ? "Nothing critical" : "Nothing here"}</h3>
              <p>Clients with other open items are under All.</p>
            </div>
          }
        />
      )}
      <ClientPanel panel={panel} rows={rows} onClose={closePanel} onChanged={() => void refresh()} />
      {toast}
    </HomeView>
  );
}
