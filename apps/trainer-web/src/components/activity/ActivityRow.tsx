import { useContext } from "react";
import type { MealAssignment } from "@fitbud/contracts";
import type { WorkspaceActivityItem } from "@fitbud/contracts";
import { formatKcal, labelFor, mealRemovedActivityLine } from "@fitbud/core";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Dumbbell,
  Info,
  Pencil,
  Trash2,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { CardRow } from "../card/Card";
import { Button } from "../ui";
import {
  activityChipTone,
  canNudgeItem,
  chipValueForActivity,
  formatActivityTime,
  isNotYetDue,
  activityMealChipLabel,
  isClientEdited,
  mealDetailLine,
  planEnergyKcal,
  workoutChipLabel,
  type ActivityChipTone,
} from "./activityUtils";
import { UnreadLogEditsContext } from "./unreadLogEdits";

export type NudgeUiState =
  | { kind: "ready" }
  | { kind: "sent"; label: string }
  | { kind: "limited"; message: string }
  /** Unexpected failure: inline note, Remind stays available to retry. */
  | { kind: "failed"; message: string };

type Props = {
  item: WorkspaceActivityItem;
  clientTimezone: string;
  trainerTimezone: string;
  mealAssignment?: MealAssignment;
  nudge?: NudgeUiState;
  nudging?: boolean;
  online: boolean;
  /** When true, hide mutating actions (TW-30 ended workspace). */
  readOnly?: boolean;
  onNudge: () => void;
  onView: () => void;
};

const TONE_ICON: Record<ActivityChipTone, LucideIcon> = {
  positive: CheckCircle2,
  info: Info,
  attention: AlertTriangle,
  critical: AlertOctagon,
  neutral: CircleDashed,
};

/** "Rajma chawal, 1 plate · 640 kcal" once logged, "520 kcal planned" while it waits. */
function mealFoodLine(
  item: WorkspaceActivityItem,
  assignment: MealAssignment | undefined,
): string | null {
  if (!assignment) return null;
  const compliance = assignment.compliance;
  const logged = compliance?.loggedItems ?? [];
  const planKcal = planEnergyKcal(assignment.prescription.items);
  if (logged.length > 0) {
    const names = logged
      .slice(0, 2)
      .map((row) => (row.servingLabel ? `${row.name}, ${row.servingLabel}` : row.name))
      .join(", ");
    return `${names} · ${formatKcal(compliance?.loggedTotals?.energyKcal ?? planKcal)}`;
  }
  if (planKcal <= 0) return null;
  return item.state === "pending" || item.state === "overdue"
    ? `${formatKcal(planKcal)} planned`
    : formatKcal(planKcal);
}

/** The row’s leading tile: the kind of entry. */
const TYPE_ICON: Record<WorkspaceActivityItem["type"], LucideIcon> = {
  meal: Utensils,
  workout: Dumbbell,
  checkin: ClipboardCheck,
};

/** TM-09e: a client removed a meal log. A quiet row with a neutral "Removed" tag. */
export function ActivityRemovedRow({
  clientName,
  summary,
  mealDate,
  previousKcal,
  occurredAt,
  clientTimezone,
  trainerTimezone,
}: {
  clientName: string | null;
  summary: string;
  mealDate: string | null;
  previousKcal: number | null;
  occurredAt: string;
  clientTimezone: string;
  trainerTimezone: string;
}) {
  const time = formatActivityTime(occurredAt, clientTimezone, trainerTimezone);
  return (
    <li data-testid="activity-removed-row">
      <CardRow
        icon={Trash2}
        title={mealRemovedActivityLine({ clientName, summary, mealDate, previousKcal })}
        sub={
          <time dateTime={occurredAt} title={time.title}>
            {time.label}
          </time>
        }
        end={
          <span className="activity-status activity-status-neutral" data-testid="removed-tag">
            <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Removed</span>
          </span>
        }
      />
    </li>
  );
}

/**
 * One entry of the full log. The whole line opens it; "Remind" is the only
 * separate button, and only while the entry is still waiting for the client.
 */
export function ActivityRow({
  item,
  clientTimezone,
  trainerTimezone,
  mealAssignment,
  nudge,
  nudging,
  online,
  readOnly = false,
  onNudge,
  onView,
}: Props) {
  const time = formatActivityTime(item.occurredAt, clientTimezone, trainerTimezone);
  const now = new Date();
  const planned = isNotYetDue(item, now);
  const chipLabel = planned
    ? "Planned"
    : item.type === "meal"
      ? activityMealChipLabel(item.state)
      : item.type === "workout"
        ? workoutChipLabel(item.state)
        : undefined;
  const chipText =
    chipLabel ??
    (item.type === "meal"
      ? labelFor("meal_assignment_status", item.state)
      : item.type === "workout"
        ? labelFor("workout_assignment_status", item.state)
        : labelFor("checkin_status", item.state));
  const tone = activityChipTone(item, now);
  const Icon = TONE_ICON[tone];

  const rawDetail = item.type === "meal" ? mealDetailLine(mealAssignment) : "";
  // mealDetailLine falls back to the deviation kind with underscores swapped
  // for spaces ("portion adjustment"); show the shared label instead (Z5-3).
  const deviationKind = mealAssignment?.compliance?.deviationKind;
  const detail =
    deviationKind && rawDetail === deviationKind.replaceAll("_", " ")
      ? labelFor("meal_deviation_kind", deviationKind)
      : rawDetail;
  // The food line already says what was eaten; the detail is for notes and skips.
  const note =
    detail && !detail.startsWith("Ate:") && !/^(Awaiting log|Not logged yet|Skipped)$/.test(detail)
      ? detail
      : null;
  const food = item.type === "meal" ? mealFoodLine(item, mealAssignment) : null;
  const hasPhoto = item.type === "meal" && Boolean(mealAssignment?.compliance?.mediaAssetId);

  const clientEdited = isClientEdited(mealAssignment?.compliance);
  const unreadEntries = useContext(UnreadLogEditsContext);
  const editUnread =
    clientEdited && unreadEntries.has(mealAssignment?.compliance?.id ?? "");
  const showNudge = !readOnly && canNudgeItem(item, now);

  return (
    <li className="act-row" data-testid="activity-row">
      <CardRow
        icon={TYPE_ICON[item.type]}
        tone={item.type}
        title={item.title}
        onClick={onView}
        sub={
          <>
            <time dateTime={item.occurredAt} title={time.title}>
              {time.label}
            </time>
            {food ? ` · ${food}` : null}
            {note ? ` · ${note}` : null}
            {hasPhoto ? " · 1 photo" : null}
          </>
        }
        end={
          <span className="act-tags">
            {clientEdited ? (
              <span className="activity-status activity-status-neutral" data-testid="edited-tag">
                <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Edited</span>
                {editUnread ? (
                  <span
                    className="activity-unread-dot"
                    role="img"
                    aria-label="Unread"
                    data-testid="edited-unread-dot"
                  />
                ) : null}
              </span>
            ) : null}
            <span
              className={`activity-status activity-status-${tone}`}
              data-kind={item.type}
              data-value={chipValueForActivity(item)}
            >
              <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{chipText}</span>
            </span>
          </span>
        }
      />
      {showNudge ? (
        <div className="act-nudge">
          {nudge?.kind === "sent" ? (
            <Button type="button" variant="quiet" size="sm" disabled>
              Sent {nudge.label}
            </Button>
          ) : (
            <>
              {nudge?.kind === "limited" || nudge?.kind === "failed" ? (
                <span
                  className="muted activity-nudge-note"
                  role="status"
                  {...(nudge.kind === "limited" ? { "data-testid": "remind-limit-note" } : {})}
                >
                  {nudge.message}
                </span>
              ) : null}
              <Button
                type="button"
                variant="quiet"
                size="sm"
                disabled={nudge?.kind === "limited" || !online || nudging}
                aria-label={nudging ? undefined : `Remind about ${item.title}`}
                onClick={onNudge}
              >
                {nudging ? "Reminding…" : "Remind"}
              </Button>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}
