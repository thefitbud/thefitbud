import type { ActivityFeedEvent } from "@fitbud/contracts";
import { formatCivilDate } from "@fitbud/core";
import { CardRow } from "../card/Card";
import { formatActivityTime } from "./activityUtils";
import { changeLine } from "./changeLine";
import "./activity.css";

/** Planned over done, at the right of a change. */
export function ChangeOutcome({
  planned,
  got,
  critical = false,
}: {
  planned?: string;
  got: string;
  /** Something missed: the word is red. */
  critical?: boolean;
}) {
  if (!got) return null;
  return (
    <span className="fc-change">
      {planned ? <span>{planned}</span> : null}
      <b className={critical ? "is-critical" : undefined}>{got}</b>
    </span>
  );
}

/**
 * One change: the whole line opens the session or meal beside the page. Reading
 * it changes nothing; the entry stays in the list. A removed log has nothing
 * left to open, so its line is only read.
 */
export function ChangeRow({
  event,
  day,
  relationshipId,
  clientName,
  clientTimezone,
  trainerTimezone,
}: {
  event: ActivityFeedEvent;
  /** The heading the row is under; the planned day is only named when it differs. */
  day: string;
  relationshipId: string;
  clientName: string | null;
  clientTimezone: string;
  trainerTimezone: string;
}) {
  const line = changeLine(event, relationshipId, clientName);
  if (!line) return null;
  const time = formatActivityTime(event.occurredAt, clientTimezone, trainerTimezone);
  // A missed session happened at no time of its own: only its day is told.
  const missed = event.type === "workout_missed";
  const sub = [
    line.date && (missed || line.date !== day) ? `Planned ${formatCivilDate(line.date)}` : null,
    line.detail,
  ].filter(Boolean);
  return (
    <li data-testid="activity-change-row" data-change-type={event.type}>
      <CardRow
        icon={line.icon}
        tone={line.tone}
        title={line.title}
        sub={
          <>
            {missed ? null : (
              <time dateTime={event.occurredAt} title={time.title}>
                {time.label}
              </time>
            )}
            {missed || sub.length === 0 ? null : " · "}
            {sub.join(" · ")}
            {line.quote ? <q className="fc-quote">{line.quote}</q> : null}
          </>
        }
        end={line.got ? <ChangeOutcome planned={line.planned} got={line.got} critical={missed} /> : undefined}
        {...(line.to ? { to: line.to } : {})}
      />
    </li>
  );
}
