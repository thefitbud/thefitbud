import type { Checkin, ClientWorkspace, PlanVersion, TrainerNote } from "@fitbud/contracts";
import { formatCivilDate, formatClockTime, formatLocalDate, formatRelative, labelFor } from "@fitbud/core";
import { CalendarClock, ClipboardCheck, Dumbbell, Plus, Utensils } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardLink, CardRow } from "../../components/card/Card";
import { OverflowMenu } from "../../components/OverflowMenu";
import { nutritionFacts, trainingFacts } from "../../components/plan-view/planView";
import { checkinDueText, daysUntil, isCheckinPastDue } from "../../lib/checkinDue";
import { checkinExcerpt } from "../../lib/checkinExcerpt";

/** A check-in the client has sent: the first thing to do on this page. */
export function CheckinToReviewCard({
  checkin,
  relationshipId,
  timeZone,
}: {
  checkin: Checkin;
  relationshipId: string;
  timeZone: string;
}) {
  const words = checkinExcerpt(checkin.answers);
  const sent = checkin.submittedAt
    ? `${formatCivilDate(formatLocalDate(new Date(checkin.submittedAt), timeZone))}, ${formatClockTime(checkin.submittedAt, timeZone)}`
    : formatCivilDate(checkin.localDate);
  return (
    <section className="fc fc-focus" data-testid="ov-checkin">
      <div className="fc-focus-h">
        <ClipboardCheck size={18} strokeWidth={1.9} aria-hidden />
        <h2>Check-in to review</h2>
        <span>Sent {sent}</span>
      </div>
      {words && words.length > 3 ? (
        <blockquote>“{words}”</blockquote>
      ) : (
        <p className="fc-focus-say">
          See the answers next to that week&apos;s workouts and meals.
        </p>
      )}
      <Link
        className="ui-btn ui-btn-secondary"
        to={`/clients/${relationshipId}/check-ins/${checkin.id}`}
      >
        Review check-in
      </Link>
    </section>
  );
}

export function NextCheckinCard({
  checkin,
  relationshipId,
  today,
}: {
  checkin: Checkin;
  relationshipId: string;
  today: string;
}) {
  const late = isCheckinPastDue(checkin.localDate, today);
  const days = daysUntil(checkin.localDate, today) ?? 0;
  return (
    <Card title={late ? "Check-in" : "Next check-in"} testId="ov-checkin">
      <CardRow
        icon={CalendarClock}
        tone={late ? "attention" : "checkin"}
        title={checkinDueText(checkin.localDate, today)}
        sub={
          late
            ? "Not sent yet"
            : days > 1
              ? `In ${days} days`
              : formatCivilDate(checkin.localDate)
        }
        to={`/clients/${relationshipId}/check-ins`}
      />
    </Card>
  );
}

export function PlanCard({
  title,
  version,
  relationshipId,
  timeZone,
  customMealTimes,
}: {
  title: string;
  version: PlanVersion;
  relationshipId: string;
  timeZone: string;
  customMealTimes: boolean;
}) {
  const { content } = version;
  const from = version.effectiveFrom;
  const later = from != null && Date.parse(from) > Date.now();
  const to = `/clients/${relationshipId}/plan`;
  return (
    <Card
      title="Plan"
      testId="ov-plan"
      sub={[
        title,
        `version ${version.versionNumber}`,
        from
          ? `${later ? "starts" : "since"} ${formatCivilDate(formatLocalDate(new Date(from), timeZone))}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      action={<CardLink to={to}>Open plan</CardLink>}
    >
      {content.workoutDays.length > 0 ? (
        <CardRow
          icon={Dumbbell}
          tone="workout"
          title="Training"
          sub={trainingFacts(content).join(" · ")}
          to={to}
        />
      ) : null}
      {content.mealPrescriptions.length > 0 ? (
        <CardRow
          icon={Utensils}
          tone="meal"
          title="Nutrition"
          sub={[...nutritionFacts(content), customMealTimes ? "own meal times" : null]
            .filter(Boolean)
            .join(" · ")}
          to={`${to}?part=nutrition`}
        />
      ) : null}
    </Card>
  );
}

export function NoPlanCard({ relationshipId }: { relationshipId: string }) {
  return (
    <Card title="Plan" testId="ov-plan">
      <p className="fc-none">No plan yet.</p>
      <div className="fc-body">
        <Link className="ui-btn ui-btn-secondary" to={`/clients/${relationshipId}/plan`}>
          Set up plan
        </Link>
      </div>
    </Card>
  );
}

export function RenewalCard({
  state,
  renewsOn,
  relationshipId,
}: {
  state: NonNullable<ClientWorkspace["header"]["renewalState"]>;
  renewsOn: string | null | undefined;
  relationshipId: string;
}) {
  return (
    <Card title="Renewal" testId="ov-renewal">
      <CardRow
        icon={CalendarClock}
        tone={state === "upcoming" ? "neutral" : "attention"}
        title={labelFor("renewal_state", state)}
        sub={renewsOn ? formatCivilDate(renewsOn) : undefined}
        to={`/clients/${relationshipId}/configure`}
      />
    </Card>
  );
}

/** The coach's latest notes. What can be done to one is in its own menu. */
export function NotesList({
  notes,
  busyId,
  online,
  onEdit,
  onMakePrivate,
  onDelete,
}: {
  notes: TrainerNote[];
  busyId: string | null;
  online: boolean;
  onEdit: (note: TrainerNote) => void;
  onMakePrivate: (note: TrainerNote) => void;
  onDelete: (note: TrainerNote) => void;
}) {
  return (
    <ul className="fc-list ov-notes">
      {notes.map((note) => {
        const disabled = !online || busyId === note.id;
        return (
          <li key={note.id}>
            <div>
              <p>{note.body}</p>
              <span className="ov-note-meta">
                {labelFor("trainer_note_visibility", note.visibility)} ·{" "}
                <time dateTime={note.createdAt}>{formatRelative(note.createdAt)}</time>
              </span>
            </div>
            <OverflowMenu
              label={`More actions for the note “${note.body.slice(0, 40)}”`}
              items={[
                { id: "edit", label: "Edit", disabled, onSelect: () => onEdit(note) },
                ...(note.visibility === "client"
                  ? [
                      {
                        id: "private",
                        label: "Make private",
                        disabled,
                        onSelect: () => onMakePrivate(note),
                      },
                    ]
                  : []),
                {
                  id: "delete",
                  label: "Delete",
                  destructive: true,
                  disabled,
                  onSelect: () => onDelete(note),
                },
              ]}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function AddNoteButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="fc-link" disabled={disabled} onClick={onClick}>
      <Plus size={15} strokeWidth={2} aria-hidden />
      Add note
    </button>
  );
}
