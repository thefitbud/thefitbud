import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatLocalDate } from "@fitbud/core";
import { ActivityDrawer } from "../components/activity/ActivityDrawer";
import { ActivityViewSegment, type ActivityView } from "../components/activity/ActivityTypeSegment";
import { ChangeRow } from "../components/activity/ChangeRow";
import { dayHeading, parseItemParam, todayInTimezone } from "../components/activity/activityUtils";
import { Card } from "../components/card/Card";
import { ErrorState, LoadingCards } from "../components/StatePanels";
import { stage1Api } from "../lib/stage1-api";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import { useAuth } from "../auth/AuthProvider";
import type { WorkspaceOutletContext } from "./workspaceContext";
import "../components/activity/activity.css";
import { EndlessRows } from "../components/ui";

const PAGE_SIZE = 30;

/**
 * Activity, the default view (handoff 19 Dec 2026): what the client did
 * differently, newest first, under date headings (the only grouping). Routine
 * completions are not here; they are in the full log. Nothing is acknowledged, queued or resolved: reading or replying
 * leaves an entry where it is.
 */
export function ClientActivityChanges({
  onViewChange,
}: {
  onViewChange: (next: ActivityView) => void;
}) {
  const { relationshipId = "" } = useParams();
  const { me } = useAuth();
  const trainerTimezone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const { workspace, refreshEpoch = 0 } =
    useOutletContext<WorkspaceOutletContext>();
  const header = workspace?.header;
  const { timezone: clientTimezone } = resolveTraineeTimezone(
    header ?? {
      relationshipId,
      traineeDisplayName: "Client",
      onboardingStatus: "coaching_ready",
      effectivePlan: null,
      goalShort: null,
      renewalState: null,
      adherenceState: "on_track",
      traineeProfile: { displayName: "Client", age: null, gender: null },
      traineeTimezone: "Asia/Kolkata",
      hasCustomMealTimes: false,
      trainerWhatsappE164: null,
      clientWhatsappE164: null,
    },
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const drawer = parseItemParam(searchParams.get("item"));

  const [events, setEvents] = useState<ActivityFeedEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const requestId = useRef(0);
  /** A page is on its way: the next is not asked for, so no cursor is read twice. */
  const busy = useRef(false);

  const load = useCallback(
    async (cursor?: string) => {
      if (!relationshipId) return;
      if (cursor && busy.current) return;
      busy.current = true;
      const id = ++requestId.current;
      setMoreError(null);
      if (cursor) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const page = (await stage1Api.getActivityFeed({
          rid: relationshipId,
          limit: PAGE_SIZE,
          changes: true,
          ...(cursor ? { cursor } : {}),
        })) as unknown as { events: ActivityFeedEvent[]; nextCursor: string | null };
        if (id !== requestId.current) return;
        setEvents((current) => {
          if (!cursor) return page.events;
          const seen = new Set(current.map((event) => event.id));
          return [...current, ...page.events.filter((event) => !seen.has(event.id))];
        });
        setNextCursor(page.nextCursor);
      } catch (err) {
        if (id !== requestId.current) return;
        const message = userFacingMessage(err, { fallback: "Could not load activity." });
        if (cursor) setMoreError(message);
        else setError(message);
      } finally {
        if (id === requestId.current) {
          busy.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [relationshipId],
  );

  useEffect(() => {
    void load();
  }, [load, refreshEpoch]);

  const today = useMemo(() => todayInTimezone(clientTimezone), [clientTimezone]);
  const days = useMemo(() => {
    const out: Array<{ day: string; events: ActivityFeedEvent[] }> = [];
    for (const event of events) {
      const day = formatLocalDate(new Date(event.occurredAt), clientTimezone);
      const last = out[out.length - 1];
      if (last && last.day === day) last.events.push(event);
      else out.push({ day, events: [event] });
    }
    return out;
  }, [events, clientTimezone]);

  function closeItem() {
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    next.delete("set");
    setSearchParams(next);
  }

  const name = header?.traineeDisplayName ?? null;
  const first = name?.split(" ")[0] ?? "the client";

  return (
    <div className="workspace-page activity-page" data-testid="screen-TW-17">
      <h1 className="sr-only">Activity</h1>
      <Card
        title="Changes"
        sub={`What ${first} did differently from the plan, newest first`}
        testId="activity-card"
        action={
          <ActivityViewSegment view="changes" onChange={() => onViewChange("workout")} />
        }
      >
        {error ? <ErrorState message={error} onRetry={() => void load()} screenId="TW-17" /> : null}
        {loading && events.length === 0 && !error ? <LoadingCards label="Loading activity…" /> : null}
        {!loading && !error && events.length === 0 ? (
          <p className="fc-none">
            No changes yet. When {first} logs something differently from the plan, it shows here.
            Everything that went to plan is in the full log.
          </p>
        ) : null}
        {days.map(({ day, events: dayEvents }) => (
          <section key={day} className="activity-day-group" data-testid="activity-day-group">
            <header className="activity-day-head">
              <h3 className="activity-day-header">{dayHeading(day, today)}</h3>
            </header>
            <ul className="fc-list">
              {dayEvents.map((event) => (
                <ChangeRow
                  key={event.id}
                  event={event}
                  day={day}
                  relationshipId={relationshipId}
                  clientName={name}
                  clientTimezone={clientTimezone}
                  trainerTimezone={trainerTimezone}
                />
              ))}
            </ul>
          </section>
        ))}
        {!loading && events.length > 0 ? (
          <EndlessRows
            more={Boolean(nextCursor)}
            loading={loadingMore}
            onMore={() => void load(nextCursor ?? undefined)}
            error={moreError}
            end={events.length > PAGE_SIZE ? "That’s every change" : undefined}
            noun="changes"
          />
        ) : null}
      </Card>

      <ActivityDrawer
        target={drawer}
        setId={searchParams.get("set")}
        clientTimezone={clientTimezone}
        onClose={closeItem}
      />
    </div>
  );
}
