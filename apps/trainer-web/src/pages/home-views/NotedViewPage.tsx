import { useCallback, useMemo, useRef } from "react";
import { Eye } from "lucide-react";
import { formatCivilDate, formatLocalDate } from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { notedGroups } from "../../components/attention/attentionRows";
import { ClientPanel } from "../../components/attention/ClientPanel";
import { useClientPanel } from "../../components/attention/useClientPanel";
import { useOnlineStatus } from "../../components/OfflineBanner";
import { formatOpenFor } from "../../lib/attentionRow";
import { itemLine, ResolveNoted } from "../home/SideLists";
import { useHomeSections } from "../home/useHomeSections";
import { HomeView, ViewEmpty, ViewError, ViewSkeleton, ViewStale } from "./HomeView";

/** How many of a client's noted items are named before "and 2 more". */
const NAMED = 2;

/** Every item the trainer noted and kept open, by client (D-WEB-42). */
export function NotedViewPage() {
  const { me } = useAuth();
  const online = useOnlineStatus();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const { groups, loading, sectionErrors, failures, refreshSection } = useHomeSections({
    timeZone,
    only: ["attention"],
  });
  const error = sectionErrors.attention;
  const refresh = () => refreshSection("attention");
  const rows = useMemo(() => notedGroups(groups), [groups]);
  const total = rows.reduce((sum, row) => sum + row.items.length, 0);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panel = useClientPanel([]);
  const { clientId, close } = panel;
  const closePanel = useCallback(() => {
    close();
    const row = [...(listRef.current?.querySelectorAll<HTMLElement>("li") ?? [])].find(
      (el) => el.dataset.client === clientId,
    );
    (row?.querySelector<HTMLElement>("button") ?? titleRef.current)?.focus();
  }, [clientId, close]);

  return (
    <HomeView
      testId="screen-home-noted"
      title="Noted, still open"
      count={rows.length}
      countLabel={`${rows.length} ${rows.length === 1 ? "client" : "clients"}`}
      sub="Items you noted and kept open. They stay here until you resolve them."
      titleRef={titleRef}
    >
      {error && total === 0 ? (
        <ViewError title="Couldn't load noted items" reason={failures.attention} onRetry={() => void refresh()} />
      ) : loading && total === 0 ? (
        <ViewSkeleton label="Loading noted items" rows={4} />
      ) : total === 0 ? (
        <ViewEmpty
          icon={<Eye size={28} strokeWidth={1.75} aria-hidden />}
          title="Nothing noted"
        >
          When you choose “Noted, keep open” on an item, it moves here from Needs attention.
        </ViewEmpty>
      ) : (
        <div className="hv-card is-list">
          {error ? <ViewStale what="noted items" onRetry={() => void refresh()} /> : null}
          <ul className="hv-list" ref={listRef} aria-label="Noted, still open">
            {rows.map(({ group, items }) => {
              const more = items.length - NAMED;
              const notedAt = items
                .map((item) => item.acknowledgedAt)
                .filter((at): at is string => Boolean(at))
                .sort()
                .at(-1);
              const oldest = Math.max(...items.map((item) => item.ageMinutes));
              const isOpen = clientId === group.relationshipId;
              return (
                <li key={group.relationshipId} data-client={group.relationshipId}>
                  <div
                    className={`hv-row hv-row-act${isOpen ? " is-open" : ""}`}
                    aria-current={isOpen ? "true" : undefined}
                  >
                    <b>{group.traineeDisplayName}</b>
                    <span data-part="what">
                      {items.slice(0, NAMED).map(itemLine).join(" · ")}
                      {more > 0 ? ` and ${more} more` : ""}
                    </span>
                    <span data-part="when">
                      {notedAt
                        ? `Noted ${formatCivilDate(formatLocalDate(new Date(notedAt), timeZone))}`
                        : ""}
                    </span>
                    <span data-part="far">Open for {formatOpenFor(oldest)}</span>
                    <ResolveNoted
                      name={group.traineeDisplayName}
                      online={online}
                      onOpen={() => panel.openClient(group.relationshipId, items[0]!.id)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <ClientPanel panel={panel} rows={rows} onClose={closePanel} onChanged={() => void refresh()} />
    </HomeView>
  );
}
