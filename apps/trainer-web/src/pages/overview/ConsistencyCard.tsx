import { useState } from "react";
import {
  addDaysToLocalDate,
  formatLocalDate,
} from "@fitbud/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "../../components/card/Card";
import { DayMarkLegend } from "../../components/day-marks/DayMarks";
import { DayPanel, dayRange } from "../../components/day-marks/DayPanel";
import { useClientWeek } from "../../components/day-marks/useClientWeek";
import { WeekBoard, WeekBoardSkeleton } from "../../components/day-marks/WeekBoard";
import { Button } from "../../components/ui";

/**
 * How the client is keeping to the plan: 7 days as marks, the same days and
 * counts as Home and the Clients list, and the chosen day in words underneath.
 */
export function ConsistencyCard({
  relationshipId,
  timeZone,
  startedOn,
  refreshKey,
}: {
  relationshipId: string;
  timeZone: string;
  /** First day of coaching; there is nothing to page back to before it. */
  startedOn: string | null;
  refreshKey?: unknown;
}) {
  const today = formatLocalDate(new Date(), timeZone);
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const end = addDaysToLocalDate(today, -7 * back);
  const start = addDaysToLocalDate(end, -6);
  const { week, failed, retry } = useClientWeek(relationshipId, end, refreshKey);

  const selected = picked && picked >= start && picked <= end ? picked : end;
  const day = week?.days.find((d) => d.date === selected);
  const nutrition = week?.todayNutrition;
  const page = (by: number) => {
    setBack((n) => Math.max(0, n + by));
    setPicked(null);
  };

  return (
    <Card
      title="Consistency"
      testId="ov-consistency"
      action={
        <span className="ov-pager" role="group" aria-label="Which 7 days">
          {back > 0 ? (
            <button type="button" className="fc-link" onClick={() => page(-back)}>
              Last 7 days
            </button>
          ) : null}
          <button
            type="button"
            className="ov-page"
            aria-label="Earlier 7 days"
            disabled={startedOn !== null && start <= startedOn}
            onClick={() => page(1)}
          >
            <ChevronLeft size={17} aria-hidden />
          </button>
          <span className="ov-range" aria-live="polite">
            {dayRange(start, end)}
          </span>
          <button
            type="button"
            className="ov-page"
            aria-label="Later 7 days"
            disabled={back === 0}
            onClick={() => page(-1)}
          >
            <ChevronRight size={17} aria-hidden />
          </button>
        </span>
      }
    >
      {failed ? (
        <p className="fc-none" role="alert">
          Couldn&apos;t load these days.{" "}
          <Button variant="ghost" size="sm" onClick={retry}>
            Retry
          </Button>
        </p>
      ) : (
        <div className="fc-body">
          {week ? (
            <WeekBoard
              days={week.days}
              today={today}
              label={`Consistency, ${dayRange(start, end)}`}
              selected={selected}
              onSelect={setPicked}
            />
          ) : (
            <WeekBoardSkeleton />
          )}
          <DayMarkLegend />
        </div>
      )}
      {day ? (
        <DayPanel
          relationshipId={relationshipId}
          day={day}
          today={today}
          nutrition={nutrition}
          testId="ov-day"
        />
      ) : null}
    </Card>
  );
}
