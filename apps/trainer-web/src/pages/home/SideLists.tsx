import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ReengagementCandidatesResponse } from "@fitbud/contracts";
import { formatCivilDate, labelFor } from "@fitbud/core";
import { Button } from "../../components/Button";
import { Card, CardLink } from "../../components/card/Card";
import { daysUntil } from "../../lib/checkinDue";
import type { AttentionItem } from "../../lib/attentionIssueLine";
import type { GettingStartedRow } from "./useHomeSections";

type ReengagementCandidate = ReengagementCandidatesResponse["items"][number];

/** How many clients a list on Home's side names; "View all" has the rest. */
export const SIDE_ROWS = 2;

/** One of the three lists beside Needs attention. It is always there, so Home never jumps. */
export function SideList({
  title,
  tip,
  count,
  to,
  loading,
  error,
  onRetry,
  empty,
  children,
}: {
  title: string;
  tip?: ReactNode;
  count: number;
  to: string;
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  empty: string;
  children: ReactNode;
}) {
  const waiting = loading && count === 0;
  return (
    <Card
      className="home-side"
      title={title}
      tip={tip}
      count={waiting || error ? undefined : count}
      action={
        count > 0 ? (
          <CardLink to={to} label={`View all, ${title}`}>
            View all
          </CardLink>
        ) : null
      }
    >
      {waiting ? (
        <div className="home-side-rows" role="status" aria-busy="true">
          <span className="sr-only">Loading {title}</span>
          {Array.from({ length: SIDE_ROWS }, (_, i) => (
            <div key={i} className="home-li is-skel" aria-hidden>
              <div className="home-li-tx">
                <span className="ui-skel" />
                <span className="ui-skel" />
              </div>
              <span className="ui-skel" />
            </div>
          ))}
        </div>
      ) : count === 0 ? (
        <p className="home-side-none" role={error ? "alert" : undefined}>
          {error ?? empty}
          {error && onRetry ? (
            <>
              {" "}
              ·{" "}
              <button type="button" className="text-link" onClick={onRetry}>
                Try again
              </button>
            </>
          ) : null}
        </p>
      ) : (
        <ul className="home-side-rows">{children}</ul>
      )}
    </Card>
  );
}

/** A client, one line about them, one thing to do. */
export function SideRow({
  name,
  sub,
  action,
}: {
  name: string;
  sub: ReactNode;
  action: ReactNode;
}) {
  return (
    <li className="home-li">
      <div className="home-li-tx">
        <b>{name}</b>
        <span>{sub}</span>
      </div>
      {action}
    </li>
  );
}

export function GettingStartedAction({ row }: { row: GettingStartedRow }) {
  const intake = row.kind === "intake" && row.href;
  return (
    <Link
      className="button-tinted"
      to={intake ? row.href! : `/invitations/${row.inviteId}`}
      aria-label={`${intake ? "Review intake" : "Resend invite"}, ${row.name}`}
    >
      {intake ? "Review intake" : "Resend invite"}
    </Link>
  );
}

/** "No logs for 15 days", or what the API says about every one of them. */
export function quietFor(lastLoggedOn: string | null | undefined, today: string): string {
  if (lastLoggedOn === null) return "Nothing logged yet";
  const days = lastLoggedOn === undefined ? null : daysUntil(lastLoggedOn, today);
  return days === null || days >= -1 ? "No logs recently" : `No logs for ${-days} days`;
}

export function ReengageAction({
  item,
  onOpened,
}: {
  item: ReengagementCandidate;
  onOpened: () => void;
}) {
  return (
    <a
      className="button-tinted"
      href={item.waMeUrl}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open WhatsApp, ${item.traineeDisplayName}`}
      onClick={onOpened}
    >
      Open WhatsApp
    </a>
  );
}

/** What an item is, in the words the list uses: "Missed lunch, Sun 27 Dec". */
export function itemLine(item: AttentionItem): string {
  const what = item.summary?.trim() || labelFor("exception_type", item.type);
  const day = item.details?.localDate;
  return typeof day === "string" ? `${what}, ${formatCivilDate(day)}` : what;
}

/** "Missed lunch, Sun 27 Dec", then how many more were noted for the same client. */
export function notedLine(items: readonly AttentionItem[]): string {
  const first = items[0];
  if (!first) return "";
  const more = items.length - 1;
  return `${itemLine(first)}${more > 0 ? ` and ${more} more` : ""}`;
}

export function ResolveNoted({
  name,
  online,
  onOpen,
}: {
  name: string;
  online: boolean;
  onOpen: (button: HTMLElement) => void;
}) {
  return (
    <Button
      variant="tinted"
      disabled={!online}
      aria-label={`Resolve, ${name}`}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      Resolve
    </Button>
  );
}
