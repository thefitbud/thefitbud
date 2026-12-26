import { useEffect, useState } from "react";
import type { ActivityFeedEvent } from "@fitbud/contracts";
import { addDaysToLocalDate, formatLocalDate } from "@fitbud/core";
import { changeLine, changeSub } from "../activity/changeLine";
import { ChangeOutcome } from "../activity/ChangeRow";
import { stage1Api } from "../../lib/stage1-api";
import { CardLink, CardRow } from "../card/Card";
import { DayMarkLegend } from "../day-marks/DayMarks";
import { DayPanel, dayRange } from "../day-marks/DayPanel";
import { mealsMark, workoutMark } from "../day-marks/marks";
import { useClientWeek } from "../day-marks/useClientWeek";
import { WeekBoard, WeekBoardSkeleton } from "../day-marks/WeekBoard";
import { Button } from "../ui";

const MAX_CHANGES = 5;
const OFF_PLAN = ["missed", "skipped", "partial"];

/** The 7 days that end on the check-in's own date (D-WEB-22). */
export function WeekSection({
  relationshipId,
  endDate,
  timeZone,
  refreshKey,
  heading: Heading,
}: {
  relationshipId: string;
  endDate: string;
  timeZone: string;
  refreshKey?: unknown;
  heading: "h2" | "h3";
}) {
  const start = addDaysToLocalDate(endDate, -6);
  const today = formatLocalDate(new Date(), timeZone);
  const { week, failed, retry } = useClientWeek(relationshipId, endDate, refreshKey);
  const [picked, setPicked] = useState<string | null>(null);
  // The latest day that did not go to plan is what the trainer looks for.
  const offPlan = [...(week?.days ?? [])].reverse().find(
    (day) =>
      OFF_PLAN.includes(workoutMark(day, today).kind) ||
      OFF_PLAN.includes(mealsMark(day, today).kind),
  )?.date;
  const selected = picked ?? offPlan ?? endDate;
  const day = week?.days.find((d) => d.date === selected);

  return (
    <section className="ckr-section ckr-week" aria-labelledby="ckr-week-h">
      <div className="ckr-section-h">
        <Heading id="ckr-week-h">How the week went</Heading>
        <p>{dayRange(start, endDate)}</p>
      </div>
      {failed ? (
        <p className="ckr-none" role="alert">
          Couldn&apos;t load these days.{" "}
          <Button variant="ghost" size="sm" onClick={retry}>
            Retry
          </Button>
        </p>
      ) : (
        <>
          {week ? (
            <WeekBoard
              days={week.days}
              today={today}
              label={`The week, ${dayRange(start, endDate)}`}
              selected={selected}
              onSelect={setPicked}
            />
          ) : (
            <WeekBoardSkeleton />
          )}
          <DayMarkLegend />
        </>
      )}
      {day ? (
        <DayPanel
          relationshipId={relationshipId}
          day={day}
          today={today}
          nutrition={week?.todayNutrition}
          testId="ckr-day"
        />
      ) : null}
    </section>
  );
}

function civilDate(event: ActivityFeedEvent, timeZone: string): string {
  return (
    event.setChange?.localDate ??
    event.workout?.localDate ??
    event.meal?.localDate ??
    event.mealDate ??
    formatLocalDate(new Date(event.occurredAt), timeZone)
  );
}

/** What was done differently in that week; nothing when it went to plan. */
export function WeekChanges({
  relationshipId,
  endDate,
  timeZone,
  refreshKey,
  heading: Heading,
}: {
  relationshipId: string;
  endDate: string;
  timeZone: string;
  refreshKey?: unknown;
  heading: "h2" | "h3";
}) {
  const [events, setEvents] = useState<ActivityFeedEvent[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() => stage1Api.getActivityFeed({ rid: relationshipId, changes: true, limit: 50 }))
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

  const start = addDaysToLocalDate(endDate, -6);
  const lines = events
    .filter((event) => {
      const date = civilDate(event, timeZone);
      return date >= start && date <= endDate;
    })
    .flatMap((event) => {
      const line = changeLine(event, relationshipId);
      return line ? [{ id: event.id, line }] : [];
    })
    .slice(0, MAX_CHANGES);
  if (lines.length === 0 && !failed) return null;

  return (
    <section className="ckr-section ckr-changes" aria-labelledby="ckr-changes-h">
      <div className="ckr-section-h">
        <Heading id="ckr-changes-h">Changes that week</Heading>
        <CardLink to={`/clients/${relationshipId}/activity`}>Activity</CardLink>
      </div>
      {failed ? (
        <p className="ckr-none" role="alert">
          Couldn&apos;t load the changes.{" "}
          <Button variant="ghost" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </Button>
        </p>
      ) : (
        <ul className="fc-list ckr-bleed">
          {lines.map(({ id, line }) => (
            <li key={id}>
              <CardRow
                icon={line.icon}
                tone={line.tone}
                title={line.title}
                sub={changeSub(line)}
                to={line.to ?? `/clients/${relationshipId}/activity`}
                end={line.got ? <ChangeOutcome planned={line.planned} got={line.got} /> : null}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
