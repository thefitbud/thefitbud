import { useState, type ReactNode } from "react";
import type { CheckinReviewContext } from "@fitbud/contracts";
import { formatCivilDate, formatClockTime, formatLocalDate } from "@fitbud/core";
import { AlertTriangle, CheckCircle2, ClipboardCheck } from "lucide-react";
import { clientToneClass } from "../../lib/avatar";
import { CardLink } from "../card/Card";
import { LinkedMedia } from "../LinkedMedia";
import { Button } from "../ui";
import { Pill } from "../ui/Pill";
import { answerGroups, reviewAnswers, type ReviewAnswer } from "./answers";
import { WeekChanges, WeekSection } from "./WeekSection";
import "./checkin-review.css";

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
  return (words[0]?.slice(0, 2) ?? "CL").toUpperCase();
}

/** "Tue 22 Dec, 9:00 am" in the given zone. */
export function dayTime(iso: string, timeZone: string): string {
  return `${formatCivilDate(formatLocalDate(new Date(iso), timeZone))}, ${formatClockTime(iso, timeZone)}`;
}

function Flag() {
  return (
    <span className="ckr-flag">
      <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
      Review
    </span>
  );
}

function Answers({ answers }: { answers: ReviewAnswer[] }) {
  return (
    <>
      {answerGroups(answers).map((group) => (
        <dl key={group[0]!.fieldId} className={group[0]!.written ? "ckr-words" : "ckr-tiles"}>
          {group.map((answer) => (
            <div key={answer.fieldId} data-testid="ckr-answer">
              <dt>{answer.label}</dt>
              <dd>
                <span>{answer.text}</span>
                {answer.flag ? <Flag /> : null}
              </dd>
              {answer.change ? <dd className="ckr-since">{answer.change}</dd> : null}
            </div>
          ))}
        </dl>
      ))}
    </>
  );
}

function Photos({
  photos,
  heading: Heading,
}: {
  photos: CheckinReviewContext["photos"];
  heading: "h2" | "h3";
}) {
  const [compare, setCompare] = useState(false);
  if (photos.length === 0) return null;
  return (
    <section className="ckr-section" aria-labelledby="ckr-photos-h">
      <div className="ckr-section-h">
        <Heading id="ckr-photos-h">Photos</Heading>
        {photos.length >= 2 ? (
          <Button variant="secondary" aria-pressed={compare} onClick={() => setCompare((v) => !v)}>
            Compare with last
          </Button>
        ) : null}
      </div>
      <ul className="progress-photo-grid">
        {photos.map((photo) => (
          <li key={photo.id}>
            <LinkedMedia mediaAssetId={photo.id} label="Check-in photo" />
          </li>
        ))}
      </ul>
      {compare && photos.length >= 2 ? (
        <div className="progress-compare">
          <LinkedMedia mediaAssetId={photos[photos.length - 1]!.id} label="Latest" />
          <LinkedMedia mediaAssetId={photos[photos.length - 2]!.id} label="Previous" />
        </div>
      ) : null}
    </section>
  );
}

/**
 * One white card: what the client said, then the week it describes. `desk` names
 * the client; on the client's own page the check-in is named instead.
 */
export function ReadingColumn({
  context,
  clientName,
  timeZone,
  desk = false,
  refreshKey,
  notice,
}: {
  context: CheckinReviewContext;
  clientName: string;
  timeZone: string;
  desk?: boolean;
  refreshKey?: unknown;
  notice?: ReactNode;
}) {
  const { checkin } = context;
  const relationshipId = checkin.coachingRelationshipId;
  const firstName = clientName.trim().split(/\s+/)[0] || "Client";
  const answers = reviewAnswers(context, timeZone);
  // The client is an h2 on the desk; on their own page the check-in is the h1.
  const Heading = desk ? "h3" : "h2";
  const waiting =
    checkin.status === "due" || checkin.status === "overdue" || checkin.status === "scheduled";

  return (
    <article className="fc ckr-read" data-testid="checkin-answers-col">
      <header className="ckr-head">
        <span className={`ui-av ${clientToneClass(clientName)}`} aria-hidden="true">
          {initials(clientName)}
        </span>
        <div className="ckr-head-tx">
          {desk ? (
            <h2>{clientName}</h2>
          ) : (
            <h1>
              <span className="sr-only">Check-in review: </span>
              Weekly check-in · {formatCivilDate(checkin.localDate)}
            </h1>
          )}
          <p>
            {checkin.submittedAt
              ? `Sent ${dayTime(checkin.submittedAt, timeZone)}`
              : `Due ${formatCivilDate(checkin.localDate)}`}
          </p>
        </div>
        {checkin.review ? (
          <Pill tone="done" icon={<CheckCircle2 className="ui-i" aria-hidden="true" />}>
            Reviewed
          </Pill>
        ) : checkin.status === "submitted" ? (
          <Pill tone="warn" icon={<ClipboardCheck className="ui-i" aria-hidden="true" />}>
            To review
          </Pill>
        ) : null}
        {desk ? <CardLink to={`/clients/${relationshipId}/overview`}>View client</CardLink> : null}
      </header>
      {notice}

      <section className="ckr-section" aria-labelledby="ckr-said-h">
        <Heading id="ckr-said-h" className="sr-only">
          What {firstName} said
        </Heading>
        {waiting ? (
          <p className="ckr-none">Due by {formatCivilDate(checkin.localDate)}, 11:59 pm</p>
        ) : null}
        {answers.length > 0 ? (
          <Answers answers={answers} />
        ) : (
          <p className="ckr-none">
            {checkin.recordStatus === "draft" && checkin.answers
              ? `${firstName} has started but not submitted.`
              : "No answers submitted yet."}
          </p>
        )}
      </section>

      <WeekSection
        key={checkin.id}
        heading={Heading}
        relationshipId={relationshipId}
        endDate={checkin.localDate}
        timeZone={timeZone}
        refreshKey={refreshKey}
      />
      <WeekChanges
        heading={Heading}
        relationshipId={relationshipId}
        endDate={checkin.localDate}
        timeZone={timeZone}
        refreshKey={refreshKey}
      />
      <Photos photos={context.photos} heading={Heading} />
    </article>
  );
}
