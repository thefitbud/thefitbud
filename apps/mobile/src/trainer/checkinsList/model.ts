import type { TrainerCheckinInboxItem } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName, formatRelative } from "@fitbud/core";
import { localDateInTimezone } from "../../lib/dates";
import { checkinQuote } from "../clientStatus/checkinQuote";

/** The page's sections, top to bottom: what waits for the coach comes first. */
export type CheckinSection = "to_review" | "open" | "upcoming" | "reviewed";

export type CheckinRow = {
  id: string;
  relationshipId: string;
  name: string;
  firstName: string;
  /** Under the name: the client's own words, or the date it is about. */
  line: string;
  /** To review: how long it has waited. Overdue: "4 d late". */
  age: string | null;
  item: TrainerCheckinInboxItem;
};

export type CheckinListModel = Record<CheckinSection, CheckinRow[]>;

/** Whole civil days from `from` to `to` ("YYYY-MM-DD"), never negative. */
export function civilDaysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function sentAgo(submittedAt: string | null, nowIso: string): string | null {
  if (!submittedAt) return null;
  const relative = formatRelative(submittedAt, nowIso);
  return relative === "yesterday" ? "1 d ago" : relative;
}

function dueLine(localDate: string, today: string): string {
  return localDate === today ? "Due today" : `Due ${formatCivilDate(localDate)}`;
}

function upcomingLine(localDate: string, today: string): string {
  const day = formatCivilDate(localDate);
  return civilDaysBetween(today, localDate) === 1 ? `Tomorrow · ${day}` : day;
}

function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sorts each check-in into its section by its own status: a submitted one
 * waits for the coach, a due or overdue one waits for the client.
 */
export function buildCheckinListModel(
  items: readonly TrainerCheckinInboxItem[],
  {
    trainerZone,
    today,
    nowIso = new Date().toISOString(),
  }: { trainerZone: string; today: string; nowIso?: string },
): CheckinListModel {
  const of = (...statuses: string[]) =>
    items.filter((item) => statuses.includes(item.checkin.status));
  const row = (
    item: TrainerCheckinInboxItem,
    line: string,
    age: string | null = null,
  ): CheckinRow => {
    const name = formatPersonName(item.traineeDisplayName ?? "Client") || "Client";
    return {
      id: item.checkin.id,
      relationshipId: item.coachingRelationshipId,
      name,
      firstName: name.split(" ")[0] ?? name,
      line,
      age,
      item,
    };
  };

  return {
    // The one that has waited longest leads.
    to_review: of("submitted")
      .sort((a, b) =>
        byText(
          a.checkin.submittedAt ?? a.checkin.localDate,
          b.checkin.submittedAt ?? b.checkin.localDate,
        ),
      )
      .map((item) => {
        const quote = checkinQuote(item.checkin);
        return row(
          item,
          quote ? `“${quote}”` : `Check-in for ${formatCivilDate(item.checkin.localDate)}`,
          sentAgo(item.checkin.submittedAt, nowIso),
        );
      }),
    open: of("overdue", "due")
      .sort((a, b) => byText(a.checkin.localDate, b.checkin.localDate))
      .map((item) => {
        const late =
          item.checkin.status === "overdue"
            ? civilDaysBetween(item.checkin.localDate, today)
            : null;
        return row(
          item,
          dueLine(item.checkin.localDate, today),
          late == null ? null : late > 0 ? `${late} d late` : "Late",
        );
      }),
    upcoming: of("scheduled")
      .sort((a, b) => byText(a.checkin.localDate, b.checkin.localDate))
      .map((item) => row(item, upcomingLine(item.checkin.localDate, today))),
    reviewed: of("reviewed")
      .sort((a, b) =>
        byText(
          b.checkin.review?.createdAt ?? b.checkin.localDate,
          a.checkin.review?.createdAt ?? a.checkin.localDate,
        ),
      )
      .map((item) => {
        const { review } = item.checkin;
        const day = formatCivilDate(
          review
            ? localDateInTimezone(trainerZone, new Date(review.createdAt))
            : item.checkin.localDate,
        );
        // The client reads the review's words, so they count as shared.
        return row(item, `${review?.notes?.trim() ? "Feedback shared" : "Reviewed"} · ${day}`);
      }),
  };
}

/** Coaching week from relationship start (same formula as ClientStatusScreen). */
export function coachingWeekAt(
  startedAt: string | null | undefined,
  untilMs: number,
): number | null {
  if (!startedAt) return null;
  const elapsed = untilMs - Date.parse(startedAt);
  if (!Number.isFinite(elapsed) || elapsed < 0) return 1;
  return Math.max(1, Math.floor(elapsed / (7 * 24 * 60 * 60 * 1000)) + 1);
}
