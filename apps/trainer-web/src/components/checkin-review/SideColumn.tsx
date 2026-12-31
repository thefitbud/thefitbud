import { useState } from "react";
import { Link } from "react-router-dom";
import type {
  CheckinReviewContext,
  CheckinReviewOutcome,
  ClientWorkspace,
} from "@fitbud/contracts";
import { formatCivilDate, formatInstant, formatLocalDate, labelFor } from "@fitbud/core";
import { AlertTriangle } from "lucide-react";
import { Card, CardLink, CardLoading, CardRow } from "../card/Card";
import {
  WEEK_ORDER,
  exerciseLine,
  weekdayLong,
  weekdayShort,
  workoutsOn,
} from "../plan-view/planView";
import { Button, InfoTip, Seg } from "../ui";
import { Checkbox } from "../ui/Field";
import { WhatsAppGlyph } from "../WhatsAppGlyph";
import type { CheckinReviewState } from "./useCheckinReview";

const OUTCOMES: Array<{ value: CheckinReviewOutcome; label: string }> = [
  { value: "acknowledged", label: "Acknowledged" },
  { value: "needs_follow_up", label: "Needs follow-up" },
  { value: "adjust_coaching", label: "Adjust coaching" },
];

export type ClientPlanState = {
  workspace: ClientWorkspace | null;
  failed: boolean;
  retry: () => void;
};

function ReviewCard({
  review,
  firstName,
  trainerTimeZone,
  whatsapp,
}: {
  review: CheckinReviewState;
  firstName: string;
  trainerTimeZone: string;
  whatsapp: string | null;
}) {
  const { context, form, change, writing, noteOwed, acting, online } = review;
  const { checkin, previousNotes } = context!;
  const saved = checkin.review;
  // The client reads a review's own notes; a private one is kept as a coach note.
  const privateNote = saved?.notes
    ? null
    : previousNotes.find((note) => note.checkinId === checkin.id && note.visibility === "private");

  function openWhatsApp() {
    if (!whatsapp) return;
    const text = encodeURIComponent(
      saved || writing
        ? `Hi ${firstName}, I've reviewed your check-in. You can read it in FitBud.`
        : `Hi ${firstName}, your check-in for ${formatCivilDate(checkin.localDate)} is waiting for you in FitBud.`,
    );
    window.open(
      `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${text}`,
      "_blank",
      "noopener,noreferrer",
    );
  }
  const whatsappButton = (
    <Button variant="secondary" disabled={!whatsapp} onClick={openWhatsApp}>
      <WhatsAppGlyph />
      Message on WhatsApp
    </Button>
  );
  const scheduleButton = (
    <Button
      variant="ghost"
      disabled={acting || !online}
      onClick={() => void review.scheduleNext()}
    >
      Schedule next
    </Button>
  );

  return (
    <Card
      title="Your review"
      tip={
        writing && !noteOwed ? (
          <InfoTip label="About the outcomes" more="check-ins#outcomes">
            Acknowledged: read, all fine. Needs follow-up: you want to talk to them. Adjust coaching:
            the plan or the setup has to change. It is for your own record.
          </InfoTip>
        ) : undefined
      }
      testId="review-action-bar"
      className="ckr-review"
    >
      {!saved && !writing ? (
        <div className="fc-body">
          <p className="ckr-meta">
            You can review this once {firstName} sends the answers.
          </p>
          <div className="ckr-buttons">{whatsappButton}</div>
        </div>
      ) : saved && !writing ? (
        <div className="fc-body">
          <p className="ckr-meta">
            Reviewed by you · {formatInstant(saved.createdAt, trainerTimeZone)}
          </p>
          <p className="ckr-outcome">{labelFor("checkin_review_outcome", saved.outcome)}</p>
          {saved.notes || privateNote ? (
            <>
              <p className="ckr-saved-note">{saved.notes || privateNote?.body}</p>
              <p className="ckr-meta">
                {saved.notes ? `${firstName} can see this note.` : "Only you can see this note."}
              </p>
            </>
          ) : (
            <p className="ckr-meta">No note saved.</p>
          )}
          <div className="ckr-buttons">
            {whatsappButton}
            {scheduleButton}
          </div>
        </div>
      ) : (
        <>
          <div className="fc-body ckr-form">
            {noteOwed ? null : (
              <Seg
                aria-label="Outcome"
                full
                options={OUTCOMES}
                value={form.outcome}
                onChange={(outcome) => change({ outcome })}
              />
            )}
            <label className="ckr-note">
              <span>{form.visible ? `Note to ${firstName}` : "Note"}</span>
              <textarea
                rows={3}
                value={form.note}
                readOnly={acting}
                onChange={(e) => change({ note: e.target.value })}
                maxLength={2000}
                placeholder="Optional note"
              />
            </label>
            {noteOwed ? null : (
              <div className="ckr-visible">
                <Checkbox checked={form.visible} onChange={(visible) => change({ visible })}>
                  {firstName} can see this note
                </Checkbox>
              </div>
            )}
            <p className="ckr-meta">
              {form.visible
                ? `${firstName} sees this in the app with a push notification.`
                : noteOwed
                  ? "Only you can see this note."
                  : `Private unless you mark it visible to ${firstName}.`}
            </p>
            {noteOwed ? null : (
              <p className="ckr-meta">Saving closes this check-in in Needs attention.</p>
            )}
          </div>
          <div className="ckr-bar" data-testid="checkin-review-bar">
            <Button disabled={acting || !online} onClick={() => void review.save()}>
              {acting ? "Saving…" : noteOwed ? "Save note" : "Save review"}
            </Button>
            {whatsappButton}
            {scheduleButton}
          </div>
        </>
      )}
    </Card>
  );
}

/** 0 is Sunday, from a civil date. */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

function WorkoutCard({ plan, ended, relationshipId, timeZone }: {
  plan: ClientPlanState;
  ended: boolean;
  relationshipId: string;
  timeZone: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const to = `/clients/${relationshipId}/plan`;
  const { workspace } = plan;
  const effective = workspace?.plan;

  if (!workspace || !effective?.plan || !effective.version) {
    return (
      <Card title="Current workout" testId="ckr-workout">
        {plan.failed ? (
          <p className="fc-none" role="alert">
            Couldn&apos;t load the plan.{" "}
            <button type="button" className="fc-link" onClick={plan.retry}>
              Retry
            </button>
          </p>
        ) : !workspace ? (
          <CardLoading lines={3} />
        ) : (
          <p className="fc-none">
            No plan yet. <CardLink to={to}>Open plan</CardLink>
          </p>
        )}
      </Card>
    );
  }

  const { content } = effective.version;
  const today = weekdayOf(formatLocalDate(new Date(), timeZone));
  const from = WEEK_ORDER.indexOf(today as (typeof WEEK_ORDER)[number]);
  const nextTraining = WEEK_ORDER.map((_, i) => WEEK_ORDER[(from + i) % 7]!).find(
    (weekday) => workoutsOn(content, weekday).length > 0,
  );
  const selected = picked ?? nextTraining ?? today;
  const workouts = workoutsOn(content, selected);

  return (
    <Card
      title="Current workout"
      testId="ckr-workout"
      sub={`${effective.plan.title} · version ${effective.version.versionNumber}`}
      action={<CardLink to={to}>Plan</CardLink>}
    >
      <div className="ckr-wk">
        <div className="ckr-days" role="group" aria-label="Day of the week">
          {WEEK_ORDER.map((weekday) => {
            const trains = workoutsOn(content, weekday).length > 0;
            return (
              <button
                key={weekday}
                type="button"
                className={weekday === selected ? "is-on" : undefined}
                aria-pressed={weekday === selected}
                aria-label={`${weekdayLong(weekday)}, ${trains ? "training day" : "rest day"}`}
                onClick={() => setPicked(weekday)}
              >
                {weekdayShort(weekday)}
                <i className={trains ? "is-training" : undefined} aria-hidden="true" />
              </button>
            );
          })}
        </div>
        {workouts.length === 0 ? (
          <p className="ckr-rest">{weekdayLong(selected)} · Rest day</p>
        ) : (
          workouts.map((workout) => (
            <div key={workout.id} className="ckr-session">
              <h3>
                {weekdayLong(selected)} · {workout.name}
              </h3>
              <ul>
                {[...workout.exercises]
                  .sort((a, b) => a.order - b.order)
                  .map((exercise) => (
                    <li key={exercise.id}>
                      <b>{exercise.name}</b>
                      <span>{exerciseLine(exercise)}</span>
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}
        {workouts[0] && !ended ? (
          <Link
            className="ui-btn ui-btn-secondary"
            to={`${to}?adjust=${encodeURIComponent(workouts[0]!.id)}`}
          >
            Adjust {weekdayLong(selected)}
          </Link>
        ) : null}
      </div>
    </Card>
  );
}

function AlsoOpen({ context }: { context: CheckinReviewContext }) {
  const { checkin } = context;
  // The item raised for this very check-in is what the trainer is doing now.
  const open = context.activeExceptions.filter((item) => item.sourceEntityId !== checkin.id);
  if (open.length === 0) return null;
  return (
    <Card title="Also open" testId="ckr-open">
      <ul className="fc-list">
        {open.slice(0, 3).map((item) => (
          <li key={item.id}>
            <CardRow
              icon={AlertTriangle}
              tone={item.severity === "critical" ? "critical" : "attention"}
              title={item.summary}
              sub={`${labelFor("exception_severity", item.severity)} · since ${formatCivilDate(item.detectedAt.slice(0, 10))}`}
              to={`/clients/${checkin.coachingRelationshipId}?exception=${item.id}`}
            />
          </li>
        ))}
      </ul>
      {open.length > 3 ? <p className="fc-none">+{open.length - 3} more open</p> : null}
    </Card>
  );
}

/** What the trainer does, beside what they read: review, plan, other open items. */
export function SideColumn({
  review,
  plan,
  clientName,
  timeZone,
  trainerTimeZone,
  ended = false,
}: {
  review: CheckinReviewState;
  plan: ClientPlanState;
  clientName: string;
  timeZone: string;
  trainerTimeZone: string;
  ended?: boolean;
}) {
  const context = review.context!;
  const firstName = clientName.trim().split(/\s+/)[0] || "Client";
  return (
    <>
      <ReviewCard
        review={review}
        firstName={firstName}
        trainerTimeZone={trainerTimeZone}
        whatsapp={plan.workspace?.header.clientWhatsappE164 ?? null}
      />
      <WorkoutCard
        key={context.checkin.id}
        plan={plan}
        ended={ended || Boolean(plan.workspace?.header.endedAt)}
        relationshipId={context.checkin.coachingRelationshipId}
        timeZone={timeZone}
      />
      <AlsoOpen context={context} />
    </>
  );
}
