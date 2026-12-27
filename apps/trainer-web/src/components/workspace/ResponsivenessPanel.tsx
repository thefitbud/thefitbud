import { userFacingMessage } from "@fitbud/api-client";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import type {
  ResponsivenessCategoryCounts,
  ResponsivenessResponse,
} from "@fitbud/contracts";
import {
  formatCivilDate,
  formatHhMmTime,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import { stage1Api } from "../../lib/stage1-api";
import { clientWhatsappHref } from "../../lib/whatsapp";
import { LoadingBlock } from "../StatePanels";
import { Button, ErrorState } from "../ui";
import { WorkspaceDialog } from "./WorkspaceModals";
import "./ResponsivenessPanel.css";

/** The API's responsiveness window, in days (`?days=` on the request). */
export const RESPONSIVENESS_WINDOW_DAYS = 14;

export function labelTitle(
  label: ResponsivenessResponse["label"],
): string {
  return labelFor("responsiveness_label", label);
}

export function summaryCounts(data: ResponsivenessResponse): string {
  const { sent, opened, loggedAfter, loggedBefore } = data.counts;
  switch (data.label) {
    case "logs_on_own":
      return `Logged ${loggedBefore} of ${Math.max(sent, loggedBefore + loggedAfter)} before a reminder`;
    case "responds":
      return `Logged ${loggedAfter} of ${sent} after a reminder · ${opened} opened`;
    case "often_misses":
      return `${sent} reminders sent · ${opened} opened · ${loggedAfter} logged after`;
    case "reminders_paused":
      return data.pausedUntil
        ? `Paused until ${formatCivilDate(data.pausedUntil.slice(0, 10))}`
        : "Paused for this client";
    case "notifications_off":
      return sent > 0 ? `${sent} sent · push off` : "Push notifications off";
    case "not_enough_data":
      return sent > 0 ? `${sent} sent · need more history` : "Fewer than 5 reminders in 14 days";
    default:
      return labelTitle(data.label);
  }
}

function lowerFirst(text: string): string {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

export function quietHoursText(
  data: Pick<ResponsivenessResponse, "quietHoursStart" | "quietHoursEnd">,
): string | null {
  if (!data.quietHoursStart || !data.quietHoursEnd) return null;
  return `${formatHhMmTime(data.quietHoursStart)} – ${formatHhMmTime(data.quietHoursEnd)}`;
}

export function compactHeadline(
  data: ResponsivenessResponse,
  // Kept so callers (ExceptionDrawer, out of scope for H2) still compile; drop it with that file.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _pronoun?: string,
): string {
  return `${labelTitle(data.label)} · ${summaryCounts(data)}`;
}

function formatOpened(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return String(value);
}

/** "7:00 pm · set by Rohan" — the time and where it came from (frame 181). */
export function preferredWorkoutText(
  data: ResponsivenessResponse,
  firstName: string,
): string | null {
  if (!data.preferredWorkoutTime) return null;
  const time = formatHhMmTime(data.preferredWorkoutTime);
  if (data.preferredWorkoutTimeSource === "set") return `${time} · set by ${firstName}`;
  if (data.preferredWorkoutTimeSource === "learned") {
    return `${time} · learned from ${firstName}'s logs`;
  }
  return time;
}

type Kind = keyof NonNullable<ResponsivenessResponse["categories"]>;

const KINDS: ReadonlyArray<{ key: Kind; label: string }> = [
  { key: "workouts", label: "Workouts" },
  { key: "meals", label: "Meals" },
  { key: "checkins", label: "Check-ins" },
];

/** One row per count, one column per kind, so the three can be compared (frame 181). */
function CountsTable({ data }: { data: Record<Kind, ResponsivenessCategoryCounts> }) {
  const counts: Array<{
    label: string;
    help?: string;
    value: (row: ResponsivenessCategoryCounts) => string;
    /** Listed only when there is something to count. */
    skip?: boolean;
  }> = [
    { label: "Sent", value: (row) => String(row.sent) },
    { label: "Opened", value: (row) => formatOpened(row.opened) },
    { label: "Logged after reminder", value: (row) => String(row.loggedAfter) },
    { label: "Logged on own", value: (row) => String(row.loggedOnOwn) },
    {
      label: "Not logged",
      value: (row) => String(row.notLogged),
      skip: KINDS.every(({ key }) => data[key].notLogged === 0),
    },
    {
      label: "Held back",
      help: "Quiet hours or already logged",
      value: (row) => String(row.suppressed),
      skip: KINDS.every(({ key }) => data[key].suppressed === 0),
    },
  ];
  return (
    <table className="rem-counts">
      <caption className="rem-title">What happened to each reminder</caption>
      <thead>
        <tr>
          <td />
          {KINDS.map(({ key, label }) => (
            <th key={key} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {counts
          .filter((count) => !count.skip)
          .map((count) => (
            <tr key={count.label}>
              <th scope="row">
                {count.label}
                {count.help ? <small>{count.help}</small> : null}
              </th>
              {KINDS.map(({ key }) => (
                <td key={key}>{count.value(data[key])}</td>
              ))}
            </tr>
          ))}
      </tbody>
    </table>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>
        {label}
        {/* Read as one line by assistive tech: "Quiet hours · 10:00 pm – 7:00 am". */}
        <span className="sr-only"> · </span>
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

export function ResponsivenessPanel({
  relationshipId,
  compact = false,
  // `gender` stays in the props for callers; the panel no longer words anything by it.
  traineeFirstName = "Client",
  clientWhatsappE164,
  refreshEpoch = 0,
  ended = false,
}: {
  relationshipId: string;
  compact?: boolean;
  gender?: string | null;
  traineeFirstName?: string;
  clientWhatsappE164?: string | null;
  /** Workspace refresh counter: the panel refetches on a refresh, keeping its data on screen. */
  refreshEpoch?: number;
  /** Ended coaching: reminders stay off (D-W7-7). Active clients keep the Configure footer. */
  ended?: boolean;
}) {
  const [data, setData] = useState<ResponsivenessResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void stage1Api
      .getResponsiveness(relationshipId, RESPONSIVENESS_WINDOW_DAYS)
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(userFacingMessage(err, { fallback: "Could not load reminders data." }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [relationshipId, refreshEpoch]);

  // A failed background refresh keeps the data already on screen.
  if (error && !data) return <ErrorState>{error}</ErrorState>;
  if (!data) return <LoadingBlock label="Loading reminder responsiveness…" />;

  const quiet = quietHoursText(data);
  const preferred = preferredWorkoutText(data, traineeFirstName);

  const waSuggestHref =
    data.label === "notifications_off"
      ? clientWhatsappHref({
          phoneE164: clientWhatsappE164,
          name: traineeFirstName,
          onboardingStatus: "active",
        })
      : null;

  if (compact) {
    // Frame 03c: the label, then the 14-day counts and quiet hours on one line.
    return (
      <div className="responsiveness-line">
        <div className="ov-big">{labelTitle(data.label)}</div>
        <div className="ov-sub">
          Last {RESPONSIVENESS_WINDOW_DAYS} days · {lowerFirst(summaryCounts(data))}
          {quiet ? ` · quiet hours ${quiet}` : ""}
        </div>
        {ended ? (
          <p className="ov-sub muted">Reminders are off while coaching is ended.</p>
        ) : data.label === "notifications_off" ? (
          <p className="ov-sub muted">
            Ask {traineeFirstName} to turn on notifications · WhatsApp
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="ui-form rem">
      <div className="rem-summary">
        <p className="responsiveness-summary">{labelTitle(data.label)}</p>
        <p>{summaryCounts(data)}</p>
      </div>
      {data.label === "notifications_off" && !ended ? (
        <p className="ui-help">
          {waSuggestHref ? (
            <a href={waSuggestHref} target="_blank" rel="noreferrer">
              Ask {traineeFirstName} to turn on notifications · WhatsApp
            </a>
          ) : (
            <>Ask {traineeFirstName} to turn on notifications · WhatsApp</>
          )}
        </p>
      ) : null}

      {data.categories ? <CountsTable data={data.categories} /> : null}

      <section aria-label={`${traineeFirstName}'s settings`}>
        <h3 className="rem-title">{traineeFirstName}&apos;s settings</h3>
        <dl className="rem-settings">
          {preferred ? <SettingRow label="Workout time" value={preferred} /> : null}
          {quiet ? <SettingRow label="Quiet hours" value={quiet} /> : null}
          <SettingRow label="WhatsApp reminders" value="Coming soon" />
        </dl>
      </section>

      <p className="ui-help">
        {ended
          ? "Reminders are off while coaching is ended."
          : `Reminders are timed by FitBud and respect ${traineeFirstName}'s settings and meal times. Switch categories on or off in Settings › Reminders.`}
      </p>
    </div>
  );
}

/**
 * Reminders details (was frame 181's drawer), now the shared centred modal (D-TWF2-4), over the client Overview, opened from
 * the Reminders card's Details. The opener restores focus after `onClose`.
 */
export function RemindersDrawer({
  relationshipId,
  traineeName,
  gender,
  clientWhatsappE164,
  timeZone,
  refreshEpoch = 0,
  ended = false,
  openedFrom,
  onClose,
}: {
  relationshipId: string;
  traineeName: string;
  gender?: string | null;
  clientWhatsappE164?: string | null;
  /** Trainee timezone, for the civil dates of the 14-day window. */
  timeZone: string;
  refreshEpoch?: number;
  ended?: boolean;
  /**
   * Where the drawer was opened from, for the footer line. Left out, the line
   * reads "Overview › Reminders › Details" only when the drawer really is the
   * Overview's (the client Overview with no review open); from the review
   * panel's Signals › Details it is left out (FLOW §6 item 4). `null` hides it.
   */
  openedFrom?: string | null;
  onClose: () => void;
}) {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const onOverview =
    !searchParams.has("exception") &&
    new RegExp(`^/clients/${relationshipId}(/overview)?/?$`).test(pathname);
  const openedFromLine =
    openedFrom !== undefined
      ? openedFrom
      : onOverview
        ? "Overview › Reminders › Details"
        : null;
  const firstName = traineeName.trim().split(/\s+/)[0] ?? traineeName;

  // The API window is the last 14 × 24 h, so it starts on the civil day 14 days back.
  const [range] = useState(() => {
    const now = Date.now();
    const from = formatLocalDate(
      new Date(now - RESPONSIVENESS_WINDOW_DAYS * 86_400_000),
      timeZone,
    );
    const to = formatLocalDate(new Date(now), timeZone);
    return `${formatCivilDate(from)} — ${formatCivilDate(to)}`;
  });

  return (
    <WorkspaceDialog
      screenId="screen-TW-31"
      title={`Reminders · ${firstName}`}
      subtitle={`Last ${RESPONSIVENESS_WINDOW_DAYS} days · ${range}`}
      onClose={onClose}
      footer={
        <>
          {openedFromLine ? (
            <p className="ui-modal-note">Opened from {openedFromLine}</p>
          ) : null}
          {/* Kept as built (D-W13-13): the Overview test owns this link; the
              old route redirects into Settings (D-W13-15). */}
          <Link
            className="ui-btn ui-btn-secondary"
            to={`/clients/${relationshipId}/configure`}
          >
            {ended ? "View coaching setup" : "Open coaching setup"}
          </Link>
          <Button onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <ResponsivenessPanel
        relationshipId={relationshipId}
        gender={gender}
        traineeFirstName={firstName}
        clientWhatsappE164={clientWhatsappE164}
        refreshEpoch={refreshEpoch}
        ended={ended}
      />
    </WorkspaceDialog>
  );
}
