import { CalendarOff, ClipboardList, Dumbbell, Utensils } from "lucide-react";
import type { RecentDaysItem } from "@fitbud/contracts";
import type { AttentionReason, ReasonIcon } from "../../lib/attentionReasons";
import { DayTrack, DayTrackHead, DayTrackSkeleton } from "./DayMarks";
import type { RecentDaysStatus } from "./useRecentDays";
import "./day-marks.css";

const ICON: Record<ReasonIcon, typeof Dumbbell> = {
  workout: Dumbbell,
  meal: Utensils,
  checkin: ClipboardList,
  quiet: CalendarOff,
};

/** Reasons as chips. Past `max` the rest is a count, and the tooltip names them. */
export function ReasonChips({ reasons, max = 3 }: { reasons: AttentionReason[]; max?: number }) {
  const shown = reasons.length > max ? reasons.slice(0, max - 1) : reasons;
  const rest = reasons.slice(shown.length);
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
        <span className="dm-reason is-neutral" title={rest.map((r) => r.text).join("; ")}>
          +{rest.length} more
        </span>
      ) : null}
    </span>
  );
}

/** A client's workouts and meals for the week, one under the other. */
export function ClientDayTracks({
  item,
  dates,
  status,
}: {
  item: RecentDaysItem | undefined;
  dates: readonly string[];
  status: RecentDaysStatus;
}) {
  if (!item) {
    if (status !== "loading") return <span className="dm-tracks" />;
    return (
      <span className="dm-tracks">
        <DayTrackSkeleton domain="workouts" />
        <DayTrackSkeleton domain="meals" />
      </span>
    );
  }
  return (
    <span className="dm-tracks">
      <DayTrack domain="workouts" days={item.days} dates={dates} today={item.today} />
      <DayTrack domain="meals" days={item.days} dates={dates} today={item.today} />
    </span>
  );
}

/** The one header line over a list of `ClientDayTracks` rows. */
export function SignalsHead({ dates, today }: { dates: readonly string[]; today: string }) {
  return (
    <div className="dm-row dm-row-head">
      <span>Client</span>
      <DayTrackHead dates={dates} today={today} />
      <span>Why</span>
      <span />
    </div>
  );
}
