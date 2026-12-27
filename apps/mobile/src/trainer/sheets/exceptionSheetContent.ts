import type { ExceptionDetail, ResolveExceptionRequest } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName } from "@fitbud/core";
import { labelFor } from "../labels";

/** Frame 33 outcome chips, in frame order. Values are the API `outcome` enum. */
export const RESOLVE_OUTCOMES: ReadonlyArray<{
  value: Exclude<NonNullable<ResolveExceptionRequest["outcome"]>, "other">;
  label: string;
}> = [
  { value: "talked", label: "Talked to client" },
  { value: "plan_adjusted", label: "Plan adjusted" },
  { value: "no_action", label: "No action needed" },
];

export function firstNameOf(displayName: string | null | undefined): string {
  const full = formatPersonName(displayName);
  return full.split(" ")[0] ?? "";
}

function detailString(
  details: ExceptionDetail["details"] | undefined,
  key: string,
): string | null {
  const raw = details?.[key];
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

/** "Lunch" / "Lower body A", from the exception's own source details. */
export function exceptionSourceName(
  detail: { details?: ExceptionDetail["details"] | undefined },
): string | null {
  return (
    detailString(detail.details, "mealName") ??
    detailString(detail.details, "workoutDayName")
  );
}

/** "Thu 15 Oct", or null when the exception carries no civil date. */
export function exceptionDateLabel(
  detail: { details?: ExceptionDetail["details"] | undefined },
  now?: Date,
): string | null {
  const localDate = detailString(detail.details, "localDate");
  return localDate ? formatCivilDate(localDate, { now }) : null;
}

/** "Lunch not logged · Thu 15 Oct · Meera" (TM-04d subtitle: item, then first name). */
export function resolveSheetSubtitle(
  detail: Pick<ExceptionDetail, "type" | "details">,
  traineeDisplayName: string,
  now?: Date,
): string {
  const source = exceptionSourceName(detail);
  const kind = labelFor("exception_type", detail.type);
  const head =
    source &&
    (detail.type === "overdue_meal" || detail.type === "skipped_meal")
      ? `${source} not logged`
      : kind;
  return [head, exceptionDateLabel(detail, now), firstNameOf(traineeDisplayName)]
    .filter(Boolean)
    .join(" · ");
}

export function resolveLockLine(traineeDisplayName: string): string {
  const name = firstNameOf(traineeDisplayName) || "your client";
  return `Resolving locks this item, so ${name} can't log it late any more.`;
}

/** Frame 36 limit. The note contract allows more; the frame says 1,000. */
export const NOTE_MAX_LENGTH = 1000;

/** TM-04k: the line under the toggle says what Off means. */
export function notePrivateLine(): string {
  return "Off: only you can see it";
}
