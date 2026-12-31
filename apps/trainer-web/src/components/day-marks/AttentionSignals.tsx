import type { ReactNode } from "react";
import type { RecentDaysItem } from "@fitbud/contracts";
import type { AttentionReason, ReasonIcon } from "../../lib/attentionReasons";
import { DayTrack, DayTrackHead, DayTrackSkeleton } from "./DayMarks";
import type { MarkDomain } from "./marks";
import type { RecentDaysStatus } from "./useRecentDays";
import "./day-marks.css";

/** The reasons that belong to each half of the week. */
export const DOMAIN_REASON: Record<MarkDomain, ReasonIcon> = {
  workouts: "workout",
  meals: "meal",
};

function lowerFirst(text: string): string {
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/**
 * Why a client is on the list, as one line of words: "2 workouts missed, workout
 * skipped and 4 more". At most `max` reasons; the rest is named in the tooltip.
 */
export function ReasonLine({ reasons, max = 2 }: { reasons: AttentionReason[]; max?: number }) {
  const shown = reasons.slice(0, max);
  const rest = reasons.slice(shown.length);
  return (
    <span
      className="dm-reasons"
      title={rest.length > 0 ? reasons.map((reason) => reason.text).join(", ") : undefined}
    >
      {shown.map((reason, i) => (i === 0 ? reason.text : lowerFirst(reason.text))).join(", ")}
      {rest.length > 0 ? ` and ${rest.length} more` : ""}
    </span>
  );
}

/** The same reasons one by one, for a client's own page. */
export function ReasonChips({ reasons, max = 3 }: { reasons: AttentionReason[]; max?: number }) {
  const shown = reasons.slice(0, max);
  const rest = reasons.slice(shown.length);
  const restNames = rest.map((reason) => reason.text).join(", ");
  return (
    <span className="dm-reason-list">
      {shown.map((reason) => (
        <span key={reason.key} className={`dm-reason is-${reason.tone}`}>
          {reason.text}
        </span>
      ))}
      {rest.length > 0 ? (
        <span className="dm-reason is-neutral" title={restNames}>
          {rest.length} more
        </span>
      ) : null}
    </span>
  );
}

/** A client's last 7 days in one row of marks: workouts or meals, whichever is chosen. */
export function ClientDayTrack({
  domain,
  item,
  dates,
  status,
}: {
  domain: MarkDomain;
  item: RecentDaysItem | undefined;
  dates: readonly string[];
  status: RecentDaysStatus;
}) {
  if (!item) return status === "loading" ? <DayTrackSkeleton /> : null;
  return (
    <DayTrack
      key={domain}
      domain={domain}
      days={item.days}
      dates={dates}
      today={item.today}
      label="none"
    />
  );
}

/** The one header line over a list of `ClientDayTrack` rows. `lead` names the first group. */
export function SignalsHead({
  dates,
  today,
  lead,
}: {
  dates: readonly string[];
  today: string;
  lead?: ReactNode;
}) {
  return (
    <div className="dm-row dm-row-head">
      <span>{lead}</span>
      <div data-part="tracks">
        <DayTrackHead dates={dates} today={today} label="none" />
      </div>
      <span data-part="age">Open for</span>
    </div>
  );
}
