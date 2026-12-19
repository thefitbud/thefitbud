import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatLocalDate } from "@fitbud/core";
import { ActivityDrawer } from "../components/activity/ActivityDrawer";
import { ActivityTypeSegment, type ActivityView } from "../components/activity/ActivityTypeSegment";
import { ChangeRow } from "../components/activity/ChangeRow";
import { SetChangeRow } from "../components/activity/ActivityRow";
import { dayHeading, parseItemParam, todayInTimezone } from "../components/activity/activityUtils";
import { Button } from "../components/ui";
import { EmptyState, ErrorState, LoadingBlock } from "../components/StatePanels";
import { stage1Api } from "../lib/stage1-api";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import { useAuth } from "../auth/AuthProvider";
import type { WorkspaceOutletContext } from "./workspaceContext";
import "../components/activity/activity.css";

const PAGE_SIZE = 30;

/**
 * Activity, the default view (handoff 19 Dec 2026): what the client did
 * differently, newest first, under date headings (the only grouping). Routine
 * completions are not here; they are in the full log (Workouts, Meals,
 * Check-ins). Nothing is acknowledged, queued or resolved: reading or replying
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
  const { workspace, refreshEpoch = 0, ended = false } =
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
  const requestId = useRef(0);

  const load = useCallback(
    async (cursor?: string) => {
      if (!relationshipId) return;
      const id = ++requestId.current;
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
        setEvents((current) => (cursor ? [...current, ...page.events] : page.events));
        setNextCursor(page.nextCursor);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(userFacingMessage(err, { fallback: "Could not load activity." }));
      } finally {
        if (id === requestId.current) {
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

  function openItem(type: "workout" | "meal", id: string) {
    const next = new URLSearchParams(searchParams);
    next.set("item", `${type}:${id}`);
    setSearchParams(next);
  }
  function closeItem() {
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    setSearchParams(next);
  }

  const name = header?.traineeDisplayName ?? null;
  const first = name?.split(" ")[0] ?? "the client";

  return (
    <div className="workspace-page activity-page" data-testid="screen-TW-17">
      <h1 className="sr-only">Activity</h1>
      <div className="activity-toolbar" role="group" aria-label="Activity filters">
        <ActivityTypeSegment value="changes" onChange={onViewChange} />
        <div className="activity-toolbar-end">
          <Button type="button" variant="secondary" onClick={() => onViewChange("workout")}>
            View log
          </Button>
        </div>
      </div>

      {error ? <ErrorState message={error} onRetry={() => void load()} screenId="TW-17" /> : null}
      {loading && events.length === 0 && !error ? <LoadingBlock label="Loading activity…" /> : null}
      {!loading && !error && events.length === 0 ? (
        <EmptyState title="No changes yet">
          <p>
            When {first} logs something differently from the plan, it appears here. Routine
            completions are in the full log.
          </p>
        </EmptyState>
      ) : null}

      {days.length > 0 ? (
        <section className="activity-feed" aria-label="Changes">
          {days.map(({ day, events: dayEvents }) => (
            <section key={day} className="activity-day-group" data-testid="activity-day-group">
              <header className="activity-day-head">
                <h2 className="activity-day-header">{dayHeading(day, today)}</h2>
              </header>
              <ul className="activity-feed-list">
                {dayEvents.map((event) =>
                  event.type === "workout_set_changed" && event.setChange ? (
                    <SetChangeRow
                      key={event.id}
                      relationshipId={relationshipId}
                      readOnly={ended}
                      change={event.setChange}
                      occurredAt={event.occurredAt}
                      clientTimezone={clientTimezone}
                      trainerTimezone={trainerTimezone}
                      onView={(assignmentId) => openItem("workout", assignmentId)}
                    />
                  ) : (
                    <ChangeRow
                      key={event.id}
                      event={event}
                      relationshipId={relationshipId}
                      clientName={name}
                      readOnly={ended}
                      clientTimezone={clientTimezone}
                      trainerTimezone={trainerTimezone}
                      onViewWorkout={(id) => openItem("workout", id)}
                      onViewMeal={(id) => openItem("meal", id)}
                    />
                  ),
                )}
              </ul>
            </section>
          ))}
        </section>
      ) : null}

      {nextCursor ? (
        <Button
          type="button"
          variant="secondary"
          className="activity-load-more"
          disabled={loadingMore}
          onClick={() => void load(nextCursor)}
        >
          {loadingMore ? "Loading…" : "Load more"}
        </Button>
      ) : null}

      <ActivityDrawer target={drawer} clientTimezone={clientTimezone} onClose={closeItem} />
    </div>
  );
}
