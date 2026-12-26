import type { MouseEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ClientDirectoryItem, RecentDaysItem } from "@fitbud/contracts";
import { formatCivilDate, formatPersonName } from "@fitbud/core";
import { ChevronRight } from "lucide-react";
import { ClientDayTracks } from "./day-marks/AttentionSignals";
import type { RecentDaysStatus } from "./day-marks/useRecentDays";
import { StatusChip } from "./StatusChip";
import { directoryWorkspaceHref, onboardingStepText } from "../lib/clients";
import { checkinDueText, localToday } from "../lib/checkinDue";
import { lastLoggedText } from "../lib/lastLogged";
import { clientToneClass } from "../lib/avatar";

function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^A-Za-z0-9]/g, ""))
    .filter(Boolean);
  const first = words[0];
  const second = words[1];
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase() || "CL";
  }
  return ((words[0] ?? "").slice(0, 2) || "CL").toUpperCase();
}

type Props = {
  item: ClientDirectoryItem;
  selected?: boolean;
  layout?: "row" | "card";
  /** Ended segment: Client, Status, Coached, Last plan. */
  variant?: "current" | "ended";
  /** The client's last 7 days, and the dates that head the columns. */
  recent?: RecentDaysItem | undefined;
  recentStatus?: RecentDaysStatus;
  dates?: readonly string[];
};

function NeutralChip({ value, children }: { value: string; children: ReactNode }) {
  return (
    <span className="status-chip status-chip-neutral" data-kind="lifecycle" data-value={value}>
      <span>{children}</span>
    </span>
  );
}

/**
 * One client. The row is the link (D-WEB-21): no button that changes its name
 * from row to row. A click anywhere opens the client; the name is a real link for
 * the keyboard, a new tab and a screen reader.
 */
export function ClientRow({
  item,
  selected = false,
  layout = "row",
  variant = "current",
  recent,
  recentStatus = "loading",
  dates = [],
}: Props) {
  const navigate = useNavigate();
  const today = localToday();
  const name = formatPersonName(item.traineeDisplayName);
  const href = directoryWorkspaceHref(item);
  const goal = item.goalShort?.trim() || null;
  const planTitle = item.effectivePlan?.title?.trim() || null;
  // Z10-21: trainer-zone civil dates from the API; the UTC slice is only a
  // fallback for payloads that predate the fields.
  const endedOn = item.endedOn ?? item.endedAt?.slice(0, 10) ?? null;
  const startedOn = item.startedOn ?? item.startedAt?.slice(0, 10) ?? null;
  const active = item.status === "active";
  const step = onboardingStepText(item.status);

  // One chip says where the client stands: their stage until coaching starts, then
  // how it is going. "Active" beside "On track" said the same thing twice.
  const status = item.pausedAt ? (
    <NeutralChip value="paused">Paused</NeutralChip>
  ) : active && item.adherenceState !== "not_available" ? (
    <StatusChip kind="adherence" value={item.adherenceState} />
  ) : (
    <StatusChip
      kind="lifecycle"
      value={item.status}
      {...(item.status === "ended" && endedOn
        ? { label: `Ended ${formatCivilDate(endedOn)}` }
        : {})}
    />
  );
  const logged = active ? lastLoggedText(item.lastLoggedOn, today) : null;

  // The range end and the chip always agree. Shown only when both ends are known.
  const coached =
    item.status === "ended" && startedOn && endedOn
      ? `${formatCivilDate(startedOn)} – ${formatCivilDate(endedOn)}`
      : null;

  const checkin = !item.nextCheckin ? null : item.nextCheckin.status === "submitted" ? (
    <b className="roster-ready">Ready to review</b>
  ) : (
    checkinDueText(item.nextCheckin.localDate, today)
  );
  const renewal =
    item.renewalState === "upcoming" ||
    item.renewalState === "due" ||
    item.renewalState === "expired" ? (
      <StatusChip kind="renewal" value={item.renewalState} />
    ) : null;

  const week = step ? (
    <span className="roster-step">{step}</span>
  ) : (
    <ClientDayTracks item={recent} dates={dates} status={recentStatus} />
  );

  function open(event: MouseEvent<HTMLElement>) {
    // The name is its own link; dragging over text to copy it is not a click.
    if ((event.target as HTMLElement).closest("a")) return;
    if (window.getSelection()?.toString()) return;
    if (href) navigate(href);
  }

  const person = (
    <div className="roster-person">
      <span className={`av ${clientToneClass(name)}`} aria-hidden="true">
        {initials(name)}
      </span>
      <div className="roster-person-copy">
        <p className="client-name" title={name}>
          {href ? <Link to={href}>{name}</Link> : name}
        </p>
        {goal ? (
          <p className="client-subtitle muted" title={goal}>
            {goal}
          </p>
        ) : null}
      </div>
    </div>
  );
  const chevron = <ChevronRight className="roster-chev" size={18} aria-hidden />;
  const none = <span className="muted-dash">—</span>;

  if (layout === "card") {
    return (
      <article
        className={`client-card${selected ? " is-selected" : ""}`}
        data-client-row
        onClick={open}
      >
        <div className="client-card-top">
          {person}
          {status}
          {chevron}
        </div>
        {variant === "ended" ? (
          <p className="client-card-meta">
            {[coached, planTitle].filter(Boolean).join(" · ") || "No plan"}
          </p>
        ) : (
          <>
            {week}
            {active ? (
              <p className="client-card-meta">
                {logged ? <span>{logged}</span> : null}
                {checkin ? <span>Check-in: {checkin}</span> : null}
                {renewal ? <span>Renewal: {renewal}</span> : null}
              </p>
            ) : null}
          </>
        )}
      </article>
    );
  }

  const planCell = planTitle ? (
    <span className="roster-plan" title={planTitle}>
      {planTitle}
    </span>
  ) : (
    none
  );

  return (
    <tr className={selected ? "is-selected" : undefined} data-client-row onClick={open}>
      <td className="col-client">{person}</td>
      <td className="col-status">
        {status}
        {logged ? <span className="client-logged">{logged}</span> : null}
      </td>
      {variant === "ended" ? (
        <>
          <td className="col-coached">
            {coached ? (
              <span className="roster-coached" title={coached}>
                {coached}
              </span>
            ) : null}
          </td>
          <td className="col-plan">{planCell}</td>
        </>
      ) : (
        <>
          <td className="col-week">{week}</td>
          <td className="col-checkin">{checkin ?? none}</td>
          <td className="col-plan">{planCell}</td>
          <td className="col-renewal">{renewal ?? none}</td>
        </>
      )}
      <td className="col-go">{chevron}</td>
    </tr>
  );
}
