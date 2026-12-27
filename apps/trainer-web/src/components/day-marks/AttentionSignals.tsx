import { CalendarOff, ClipboardList, Dumbbell, Utensils } from "lucide-react";
import type { RecentDaysItem } from "@fitbud/contracts";
import type { AttentionReason, ReasonIcon } from "../../lib/attentionReasons";
import { DayTrack, DayTrackHead, DayTrackSkeleton } from "./DayMarks";
import { domainTitle, type MarkDomain } from "./marks";
import type { RecentDaysStatus } from "./useRecentDays";
import "./day-marks.css";

/** The reasons that belong to each half of the week. */
export const DOMAIN_REASON: Record<MarkDomain, ReasonIcon> = {
  workouts: "workout",
  meals: "meal",
};

const ICON: Record<ReasonIcon, typeof Dumbbell> = {
  workout: Dumbbell,
  meal: Utensils,
  checkin: ClipboardList,
  quiet: CalendarOff,
};

/** Reasons as chips, at most `max`. The rest is a count with the kind of each, named in full for a tooltip or a screen reader. */
export function ReasonChips({ reasons, max = 3 }: { reasons: AttentionReason[]; max?: number }) {
  const shown = reasons.slice(0, max);
  const rest = reasons.slice(shown.length);
  const restNames = rest.map((reason) => reason.text).join("; ");
  const restIcons = [...new Set(rest.map((reason) => reason.icon))];
  return (
    <span className="dm-reasons">
      {shown.map((reason) => {
        const Icon = ICON[reason.icon];
        return (
          <span key={reason.key} className={`dm-reason is-${reason.tone}`}>
            <Icon size={13} strokeWidth={2} aria-hidden />
            {reason.text}
          </span>
        );
      })}
      {rest.length > 0 ? (
        <span className="dm-reason is-neutral" title={restNames}>
          <span aria-hidden>+{rest.length}</span>
          {restIcons.map((icon) => {
            const Icon = ICON[icon];
            return <Icon key={icon} size={13} strokeWidth={2} aria-hidden />;
          })}
          <span className="sr-only">and {restNames}</span>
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

/** The one header line over a list of `ClientDayTrack` rows. */
export function SignalsHead({
  domain,
  dates,
  today,
}: {
  domain: MarkDomain;
  dates: readonly string[];
  today: string;
}) {
  return (
    <div className="dm-row dm-row-head">
      <span>Client</span>
      <DayTrackHead dates={dates} today={today} label="none">
        {domainTitle(domain)}
      </DayTrackHead>
      <span>Why</span>
      <span />
    </div>
  );
}
