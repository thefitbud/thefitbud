import { useMemo } from "react";
import { DayTrack, DayTrackHead, DayTrackSkeleton } from "../day-marks/DayMarks";
import { lastSevenDates } from "../day-marks/marks";
import { useRecentDays } from "../day-marks/useRecentDays";

/** The client's last 7 days, so an item is read in its week. A failed read leaves it out. */
export function PanelWeek({ relationshipId }: { relationshipId: string }) {
  const ids = useMemo(() => [relationshipId], [relationshipId]);
  const { byClient, status } = useRecentDays(ids);
  const week = byClient.get(relationshipId);
  if (!week) {
    return status === "loading" ? (
      <div className="sp-week is-loading" aria-hidden>
        <DayTrackSkeleton />
        <DayTrackSkeleton />
      </div>
    ) : null;
  }
  const dates = lastSevenDates(week.today);
  return (
    <section className="sp-week" aria-label="Last 7 days">
      <DayTrackHead dates={dates} today={week.today} />
      <DayTrack domain="workouts" days={week.days} dates={dates} today={week.today} />
      <DayTrack domain="meals" days={week.days} dates={dates} today={week.today} />
    </section>
  );
}
