import { useEffect, useState } from "react";
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { changeLine, changeSub } from "../../components/activity/changeLine";
import { ChangeOutcome } from "../../components/activity/ChangeRow";
import { Card, CardLink, CardLoading, CardRow } from "../../components/card/Card";
import { stage1Api } from "../../lib/stage1-api";

/** The latest things that did not go to plan; the full list is in Activity. */
export function RecentChangesCard({
  relationshipId,
  firstName,
  refreshKey,
}: {
  relationshipId: string;
  firstName: string;
  refreshKey?: unknown;
}) {
  const [events, setEvents] = useState<ActivityFeedEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() => stage1Api.getActivityFeed({ rid: relationshipId, limit: 5, changes: true }))
      .then((feed) => {
        if (cancelled) return;
        setEvents((feed as unknown as { events: ActivityFeedEvent[] }).events);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshKey, attempt]);

  const lines = (events ?? []).flatMap((event) => {
    const line = changeLine(event, relationshipId, firstName);
    return line ? [{ id: event.id, line, missed: event.type === "workout_missed" }] : [];
  });
  return (
    <Card
      title="Recent changes"
      testId="ov-changes"
      action={<CardLink to={`/clients/${relationshipId}/activity`}>Activity</CardLink>}
    >
      {lines.length > 0 ? (
        <ul className="fc-list">
          {lines.slice(0, 4).map(({ id, line, missed }) => (
            <li key={id}>
              <CardRow
                icon={line.icon}
                tone={line.tone}
                title={line.title}
                sub={changeSub(line)}
                to={line.to ?? `/clients/${relationshipId}/activity`}
                end={line.got ? <ChangeOutcome
                    planned={line.planned}
                    got={line.got}
                    critical={missed}
                  /> : null}
              />
            </li>
          ))}
        </ul>
      ) : failed && events === null ? (
        <p className="fc-none" role="alert">
          Couldn&apos;t load recent changes.{" "}
          <button type="button" className="fc-link" onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : events === null ? (
        <CardLoading lines={3} />
      ) : (
        <p className="fc-none">
          Nothing yet. When {firstName} logs something differently from the plan, it shows here.
        </p>
      )}
    </Card>
  );
}
