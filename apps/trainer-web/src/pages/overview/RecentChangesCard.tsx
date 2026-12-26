import { useEffect, useState } from "react";
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatCivilDate, formatKcal } from "@fitbud/core";
import {
  CalendarX2,
  Dumbbell,
  MessageSquare,
  Pencil,
  SkipForward,
  Trash2,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { Card, CardLink, CardRow, type TileTone } from "../../components/card/Card";
import { formatSetValue } from "../../components/activity/ActivityRow";
import { stage1Api } from "../../lib/stage1-api";

type Line = {
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  sub: string;
  planned?: string;
  got: string;
  to: string;
};

/** What the client did differently, as planned → done. Null for a type with nothing to show. */
export function changeLine(event: ActivityFeedEvent, relationshipId: string): Line | null {
  const base = `/clients/${relationshipId}/activity`;
  const { setChange: set, workout, meal } = event;
  if (event.type === "workout_set_changed" && set) {
    return {
      icon: Dumbbell,
      tone: "workout",
      title: set.exerciseName,
      sub: `${formatCivilDate(set.localDate)} · set ${set.setOrder}`,
      planned: `Planned ${formatSetValue(set.planned)}`,
      got: `Logged ${formatSetValue(set.logged)}`,
      to: `${base}?item=workout:${set.assignmentId}`,
    };
  }
  if (workout && (event.type === "workout_missed" || event.type === "workout_skipped")) {
    const missed = event.type === "workout_missed";
    return {
      icon: missed ? CalendarX2 : SkipForward,
      tone: "workout",
      title: workout.workoutName,
      sub: formatCivilDate(workout.localDate),
      got: missed ? "Missed" : "Skipped",
      to: `${base}?item=workout:${workout.assignmentId}`,
    };
  }
  if (workout && event.type === "workout_note") {
    return {
      icon: MessageSquare,
      tone: "workout",
      title: `Note on ${workout.workoutName}`,
      sub: workout.note ? `“${workout.note}”` : formatCivilDate(workout.localDate),
      got: "",
      to: `${base}?item=workout:${workout.assignmentId}`,
    };
  }
  if (meal && event.type === "meal_changed") {
    const skipped = meal.outcome === "skipped";
    return {
      icon: skipped ? SkipForward : Utensils,
      tone: "meal",
      title: meal.mealName,
      sub: formatCivilDate(meal.localDate),
      got: skipped ? "Skipped" : "Ate something else",
      ...(!skipped && event.kcal != null ? { planned: `${formatKcal(event.kcal)} logged` } : {}),
      to: `${base}?item=meal:${meal.assignmentId}`,
    };
  }
  if (event.type === "client_edited" || event.type === "client_removed") {
    const removed = event.type === "client_removed";
    return {
      icon: removed ? Trash2 : Pencil,
      tone: "meal",
      title: event.summary,
      sub: event.mealDate ? formatCivilDate(event.mealDate) : "",
      got: removed ? "Removed" : "Edited",
      to:
        !removed && event.mealDate && event.entryId
          ? `${base}?type=meal&date=${event.mealDate}&entry=${event.entryId}`
          : base,
    };
  }
  return null;
}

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
    const line = changeLine(event, relationshipId);
    return line ? [{ id: event.id, line }] : [];
  });
  return (
    <Card
      title="Recent changes"
      testId="ov-changes"
      action={<CardLink to={`/clients/${relationshipId}/activity`}>Activity</CardLink>}
    >
      {lines.length > 0 ? (
        <ul className="fc-list">
          {lines.slice(0, 4).map(({ id, line }) => (
            <li key={id}>
              <CardRow
                icon={line.icon}
                tone={line.tone}
                title={line.title}
                sub={line.sub}
                to={line.to}
                end={
                  line.got ? (
                    <span className="ov-change">
                      {line.planned ? <span>{line.planned}</span> : null}
                      <b>{line.got}</b>
                    </span>
                  ) : null
                }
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
        <p className="fc-none">Loading…</p>
      ) : (
        <p className="fc-none">
          Nothing yet. When {firstName} logs something differently from the plan, it shows here.
        </p>
      )}
    </Card>
  );
}
