import { useContext, useId, useState, type FormEvent } from "react";
import { userFacingMessage } from "@fitbud/api-client";
import { Link } from "react-router-dom";
import type { ActivitySetChange, MealAssignment } from "@fitbud/contracts";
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
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { LinkedMedia } from "../LinkedMedia";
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

function mealTitleLine(
  item: WorkspaceActivityItem,
  assignment: MealAssignment | undefined,
): string {
  if (!assignment) return item.title;
  const compliance = assignment.compliance;
  const logged = compliance?.loggedItems ?? [];
  const planKcal = planEnergyKcal(assignment.prescription.items);
  if (logged.length > 0) {
    const names = logged
      .slice(0, 2)
      .map((row) =>
        row.servingLabel ? `${row.name}, ${row.servingLabel}` : row.name,
      )
      .join(", ");
    const kcal =
      compliance?.loggedTotals?.energyKcal != null
        ? compliance.loggedTotals.energyKcal
        : planKcal;
    return `${item.title} · ${names} · ${formatKcal(kcal)}`;
  }
  if (planKcal > 0) {
    const pending =
      item.state === "pending" || item.state === "overdue"
        ? ` · ${formatKcal(planKcal)} planned`
        : ` · ${formatKcal(planKcal)}`;
    return `${item.title}${pending}`;
  }
  return item.title;
}

/** The row’s leading tile: the kind of entry, tinted by the status tone. */
const TYPE_ICON: Record<WorkspaceActivityItem["type"], LucideIcon> = {
  meal: UtensilsCrossed,
  workout: Dumbbell,
  checkin: ClipboardCheck,
};

/** TM-09e: a client removed a meal log. A quiet row with a neutral "Removed" tag. */
/** "10 × 12 kg", "10 reps" or "12 kg"; "No target" when the side has neither. */
export function formatSetValue(value: { reps: number | null; load: string | null }): string {
  if (value.reps != null && value.load) return `${value.reps} × ${value.load}`;
  if (value.reps != null) return `${value.reps} reps`;
  return value.load ?? "No target";
}

/**
 * One set the client logged differently from its assigned target: planned
 * next to logged, and a direct path to the session. Reading it changes nothing;
 * the entry stays in the list.
 */
export function SetChangeRow({
  relationshipId,
  change,
  occurredAt,
  clientTimezone,
  trainerTimezone,
  readOnly = false,
  onView,
}: {
  relationshipId: string;
  change: ActivitySetChange;
  occurredAt: string;
  clientTimezone: string;
  trainerTimezone: string;
  /** Ended clients are read-only: no feedback. */
  readOnly?: boolean;
  onView: (assignmentId: string) => void;
}) {
  const time = formatActivityTime(occurredAt, clientTimezone, trainerTimezone);
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      // Optional feedback is a note shared with the client, anchored to this
      // set. It reaches the client's updates; the entry itself is unchanged.
      await apiClient.createTrainerNote(
        relationshipId,
        {
          body,
          visibility: "client",
          subjectType: "workout_set",
          subjectId: change.setExecutionId,
        },
        createIdempotencyKey(),
      );
      setSent(true);
      setOpen(false);
      setText("");
    } catch (err) {
      // The text stays so a failed send loses nothing.
      setError(userFacingMessage(err, { fallback: "Could not send feedback." }));
    } finally {
      setSending(false);
    }
  }

  return (
    <li className="activity-feed-row" data-testid="activity-set-change-row">
      <time className="activity-feed-time" dateTime={occurredAt} title={time.title}>
        {time.label}
      </time>
      <span className="activity-tile is-neutral" aria-hidden="true">
        <Dumbbell size={20} strokeWidth={1.75} />
      </span>
      <div className="activity-feed-main">
        <p className="activity-feed-title">
          {change.exerciseName} · set {change.setOrder}
        </p>
        <p className="activity-feed-detail">
          <span>Planned {formatSetValue(change.planned)}</span>
          {" · "}
          <span>Logged {formatSetValue(change.logged)}</span>
        </p>
        {sent ? (
          <p className="activity-feed-detail" role="status">
            Feedback sent to the client.
          </p>
        ) : null}
        {open ? (
          <form onSubmit={(event) => void send(event)} className="activity-set-feedback">
            <label htmlFor={fieldId}>
              Feedback for {change.exerciseName}, set {change.setOrder}
            </label>
            <textarea
              id={fieldId}
              value={text}
              maxLength={4000}
              rows={3}
              onChange={(event) => setText(event.target.value)}
            />
            {error ? <p role="alert">{error}</p> : null}
            <div className="activity-set-feedback-actions">
              <Button type="submit" disabled={sending || text.trim() === ""}>
                {sending ? "Sending…" : "Send feedback"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={sending}
                onClick={() => {
                  setOpen(false);
                  setError(null);
                }}
              >
                Close
              </Button>
            </div>
          </form>
        ) : null}
      </div>
      <div className="activity-feed-trail">
        {!readOnly && !open ? (
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
            {sent ? "Send more feedback" : "Feedback"}
          </Button>
        ) : null}
        {!readOnly ? (
          <Link
            className="button-secondary"
            to={`/clients/${relationshipId}/plan?adjust=${encodeURIComponent(change.workoutDayId)}`}
          >
            Adjust plan
          </Link>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          aria-label={`View workout: ${change.exerciseName}, set ${change.setOrder}`}
          onClick={() => onView(change.assignmentId)}
        >
          View workout
        </Button>
      </div>
    </li>
  );
}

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
    <li className="activity-feed-row" data-testid="activity-removed-row">
      <time className="activity-feed-time" dateTime={occurredAt} title={time.title}>
        {time.label}
      </time>
      <span className="activity-tile is-neutral" aria-hidden="true">
        <Trash2 size={20} strokeWidth={1.75} />
      </span>
      <div className="activity-feed-main">
        <p className="activity-feed-title">
          {mealRemovedActivityLine({ clientName, summary, mealDate, previousKcal })}
        </p>
      </div>
      <div className="activity-feed-trail">
        <span className="activity-status activity-status-neutral" data-testid="removed-tag">
          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Removed</span>
        </span>
      </div>
    </li>
  );
}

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
  const time = formatActivityTime(
    item.occurredAt,
    clientTimezone,
    trainerTimezone,
  );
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
  const TileIcon = TYPE_ICON[item.type];

  const rawDetail = item.type === "meal" ? mealDetailLine(mealAssignment) : "";
  // mealDetailLine falls back to the deviation kind with underscores swapped
  // for spaces ("portion adjustment"); show the shared label instead (Z5-3).
  const deviationKind = mealAssignment?.compliance?.deviationKind;
  const detail =
    deviationKind && rawDetail === deviationKind.replaceAll("_", " ")
      ? labelFor("meal_deviation_kind", deviationKind)
      : rawDetail;
  // When the title already carries food · kcal, keep detail for notes / skip only.
  const showDetail =
    item.type !== "meal" ||
    (Boolean(detail) &&
      !detail.startsWith("Ate:") &&
      detail !== "Awaiting log" &&
      detail !== "Not logged yet");

  const photoId =
    item.type === "meal" ? mealAssignment?.compliance?.mediaAssetId : null;

  const clientEdited = isClientEdited(mealAssignment?.compliance);
  const unreadEntries = useContext(UnreadLogEditsContext);
  const editUnread =
    clientEdited && unreadEntries.has(mealAssignment?.compliance?.id ?? "");
  const showNudge = !readOnly && canNudgeItem(item, now);
  const title =
    item.type === "meal" ? mealTitleLine(item, mealAssignment) : item.title;

  return (
    <li className="activity-feed-row" data-testid="activity-row">
      <time className="activity-feed-time" dateTime={item.occurredAt} title={time.title}>
        {time.label}
      </time>
      <span className={`activity-tile is-${tone}`} aria-hidden="true">
        <TileIcon size={20} strokeWidth={1.75} />
      </span>
      <div className="activity-feed-main">
        <p className="activity-feed-title">{title}</p>
        {showDetail && detail ? (
          <p className="activity-feed-detail">{detail}</p>
        ) : null}
        {photoId ? (
          <div className="activity-feed-thumb">
            <LinkedMedia mediaAssetId={photoId} label={`${item.title} photo`} />
          </div>
        ) : null}
      </div>
      <div className="activity-feed-trail">
        <span
          className={`activity-status activity-status-${tone}`}
          data-kind={item.type}
          data-value={chipValueForActivity(item)}
        >
          <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{chipText}</span>
        </span>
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
      </div>
      <div className="activity-feed-actions">
        {showNudge ? (
          nudge?.kind === "sent" ? (
            <Button type="button" variant="quiet" size="sm" disabled>
              Sent {nudge.label}
            </Button>
          ) : nudge?.kind === "limited" ? (
            <>
              <span
                className="muted activity-nudge-note"
                role="status"
                data-testid="remind-limit-note"
              >
                {nudge.message}
              </span>
              <Button type="button" variant="quiet" size="sm" disabled>
                Remind
              </Button>
            </>
          ) : (
            <>
              {nudge?.kind === "failed" ? (
                <span className="muted activity-nudge-note" role="status">
                  {nudge.message}
                </span>
              ) : null}
              <Button
                type="button"
                variant="quiet"
                size="sm"
                disabled={!online || nudging}
                onClick={onNudge}
              >
                {nudging ? "Reminding…" : "Remind"}
              </Button>
            </>
          )
        ) : null}
        <Button type="button" variant="quiet" size="sm" onClick={onView}>
          View
        </Button>
      </div>
    </li>
  );
}
