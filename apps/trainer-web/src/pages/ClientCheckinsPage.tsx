import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { Check, ClipboardCheck, Info, Plus } from "lucide-react";
import { userFacingMessage } from "@fitbud/api-client";
import type {
  Checkin,
  CheckinCadence,
  CheckinFormTemplateSummary,
} from "@fitbud/contracts";
import {
  GLOBAL_CHECKIN_FORM_FIELDS,
  GLOBAL_CHECKIN_FORM_TEMPLATE_ID,
  GLOBAL_CHECKIN_FORM_V1_VERSION_ID,
  GLOBAL_CHECKIN_FORM_V2_FIELDS,
  GLOBAL_CHECKIN_FORM_V2_VERSION_ID,
  checkinAnswerEntries,
  checkinWindowForLocalDate,
  formatCivilDate,
  formatClockTime,
  labelFor,
} from "@fitbud/core";
import { useAuth } from "../auth/AuthProvider";
import { apiClient } from "../lib/api";
import { createIdempotencyKey } from "../lib/idempotency";
import { whatsappHref } from "../lib/whatsapp";
import { Button } from "../components/Button";
import { WhatsAppGlyph } from "../components/WhatsAppGlyph";
import { TimezoneBadge } from "../components/workspace/TimezoneBadge";
import { ErrorState, LoadingBlock } from "../components/StatePanels";
import type { WorkspaceOutletContext } from "./workspaceContext";
import { Card, CardColumns, CardRow } from "../components/card/Card";
import { DayMarkCell } from "../components/day-marks/DayMarks";
import type { DayMark } from "../components/day-marks/marks";
import { EmptyState } from "../components/ui";
import { checkinDueText } from "../lib/checkinDue";
import { checkinExcerpt } from "../lib/checkinExcerpt";
import "./client-checkins.css";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 30;
/** Safety cap on paging (1,500 check-ins). */
const MAX_PAGES = 50;
/** Rows before "Show … older". */
const FIRST_ROWS = 12;
/** Check-ins in the strip beside the list. */
const STRIP_LENGTH = 8;

/** Row state shown on the Check-ins tab (frames 162, 162c). */
export type CheckinRowState =
  | "upcoming"
  | "due"
  | "to_review"
  | "reviewed"
  | "overdue"
  | "missed";

export type CheckinFilter = "all" | "to_review" | "overdue" | "reviewed" | "missed";

const FILTERS: Array<{ id: CheckinFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "to_review", label: "To review" },
  { id: "overdue", label: "Overdue" },
  { id: "reviewed", label: "Reviewed" },
  { id: "missed", label: "Missed" },
];

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Tab state from the server-derived status. The API has no missed status, so
 * an active client's overdue check-in always reads Overdue. Once coaching has
 * ended (persisted on the relationship) an unsubmitted check-in can no longer
 * come in, so it reads Missed (frame 162c).
 */
export function checkinRowState(
  item: Pick<Checkin, "status">,
  input: { ended: boolean },
): CheckinRowState {
  switch (item.status) {
    case "scheduled":
      return "upcoming";
    case "due":
      return "due";
    case "submitted":
      return "to_review";
    case "reviewed":
      return "reviewed";
    case "overdue":
      return input.ended ? "missed" : "overdue";
    default:
      return "due";
  }
}

function localDateIn(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** "Sun 18 Oct, 9:12 pm" in the given zone. */
function formatDayTime(iso: string, timeZone: string, now: Date): string {
  return `${formatCivilDate(localDateIn(iso, timeZone), { now })}, ${formatClockTime(iso, timeZone)}`;
}

function wholeDays(fromMs: number, toMs: number): number {
  return Math.floor((toMs - fromMs) / DAY_MS);
}

/** Whole days past the end of its window, for a submitted check-in. */
function daysLate(item: Pick<Checkin, "submittedAt" | "windowEndsAt">): number {
  if (!item.submittedAt) return 0;
  return wholeDays(Date.parse(item.windowEndsAt), Date.parse(item.submittedAt));
}

function monthKey(localDate: string): string {
  return localDate.slice(0, 7);
}

function monthHeading(localDate: string, now: Date): string {
  const year = Number(localDate.slice(0, 4));
  const month = MONTHS[Number(localDate.slice(5, 7)) - 1] ?? "";
  return year === now.getFullYear() ? month : `${month} ${year}`;
}

function formatKg(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)} kg`;
}

function isGlobalPin(versionId: string): boolean {
  return (
    versionId === GLOBAL_CHECKIN_FORM_V1_VERSION_ID ||
    versionId === GLOBAL_CHECKIN_FORM_V2_VERSION_ID
  );
}

/** Weight and waist from the answers, read through the pinned global form. */
function keyMeasurements(item: Checkin): { weightKg: number | null; waistCm: number | null } {
  const answers = item.answers;
  if (!answers) return { weightKg: null, waistCm: null };
  let weightKg = typeof answers.bodyWeightKg === "number" ? answers.bodyWeightKg : null;
  let waistCm: number | null = null;
  if (isGlobalPin(item.checkinFormVersionId)) {
    const fields =
      item.checkinFormVersionId === GLOBAL_CHECKIN_FORM_V2_VERSION_ID
        ? GLOBAL_CHECKIN_FORM_V2_FIELDS
        : GLOBAL_CHECKIN_FORM_FIELDS;
    for (const entry of checkinAnswerEntries(fields, answers)) {
      if (typeof entry.value !== "number") continue;
      const id = entry.key ?? entry.fieldId;
      if ((id === "weight" || id === "body_weight") && weightKg === null) {
        weightKg = entry.value;
      }
      if (id === "waist") waistCm = entry.value;
    }
  }
  return { weightKg, waistCm };
}

type Row = {
  item: Checkin;
  state: CheckinRowState;
  formName: string;
  /** When it opens, is due or was sent. */
  when: string;
  measurements: string | null;
  /** The client's own words. */
  words: string | null;
  /** What the trainer answered in the review. */
  reply: string | null;
  chip: string;
};

/** A check-in as one mark: sent, sent late, or not sent. */
function checkinMark(item: Checkin): DayMark {
  if (!item.submittedAt) return { kind: "missed", label: "Not submitted" };
  const late = daysLate(item);
  return late >= 1
    ? { kind: "done", label: `Submitted ${late} d late` }
    : { kind: "done", label: "Submitted on time" };
}

function chipTone(state: CheckinRowState): string {
  switch (state) {
    case "upcoming":
      return "brand-selected";
    case "due":
      return "info";
    case "to_review":
      return "attention";
    case "reviewed":
      return "positive";
    case "overdue":
      return "critical";
    default:
      return "neutral";
  }
}

export function ClientCheckinsPage() {
  const { me } = useAuth();
  const trainerTz =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const { relationshipId = "" } = useParams();
  const {
    workspace,
    online,
    ended,
    refreshEpoch = 0,
  } = useOutletContext<WorkspaceOutletContext>();

  const clientTz = workspace?.header.traineeTimezone ?? trainerTz;
  const clientName = workspace?.header.traineeDisplayName ?? "Client";
  const firstName = clientName.trim().split(/\s+/)[0] || clientName;
  const configuration = workspace?.configuration?.configuration ?? null;
  // Scheduling needs an active configuration (API: NO_ACTIVE_CONFIGURATION).
  const configurationActive = configuration?.status === "active";
  const cadence: CheckinCadence | null = configuration?.checkin.cadence ?? null;
  const dueWindowHours = configuration?.checkin.dueWindowHours ?? null;
  const preferredVersionId = configuration?.checkin.formVersionId ?? null;
  const clientPhone = workspace?.header.clientWhatsappE164 ?? null;
  const endedAt = workspace?.header.endedAt ?? null;

  const [items, setItems] = useState<Checkin[]>([]);
  const [loading, setLoading] = useState(true);
  /** True only if the page cap was hit with more pages left: counts are then hidden. */
  const [partial, setPartial] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [forms, setForms] = useState<CheckinFormTemplateSummary[]>([]);
  /** "" sends no form: the API pins the client's preferred form, else the global default. */
  const [formVersionId, setFormVersionId] = useState<string>("");
  const [filter, setFilter] = useState<CheckinFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Counts and "This month" need the whole history, so every page is loaded
  // before the list shows.
  const load = useCallback(
    async () => {
      if (!relationshipId) return;
      setLoading(true);
      setError(null);
      try {
        const all: Checkin[] = [];
        let cursor: string | null = null;
        let pages = 0;
        do {
          const result = await apiClient.listCheckins(relationshipId, {
            cursor: cursor ?? undefined,
            limit: PAGE_SIZE,
          });
          all.push(...result.items);
          cursor = result.nextCursor;
          pages += 1;
        } while (cursor && pages < MAX_PAGES);
        setItems(all);
        setPartial(Boolean(cursor));
        setNowMs(Date.now());
      } catch (err) {
        setError(
          userFacingMessage(err, { fallback: "Could not load check-ins." }),
        );
      } finally {
        setLoading(false);
      }
    },
    [relationshipId],
  );

  useEffect(() => {
    void load();
  }, [load, refreshEpoch]);

  useEffect(() => {
    void apiClient.listCheckinFormTemplates({ limit: 50, scope: "all" }).then(
      (result) => setForms(result.items),
      () => setForms([]),
    );
  }, []);

  const formNameFor = useCallback(
    (versionId: string | null): string | null => {
      if (!versionId) return null;
      const templateId = isGlobalPin(versionId)
        ? GLOBAL_CHECKIN_FORM_TEMPLATE_ID
        : null;
      const match = forms.find(
        (form) =>
          form.latestVersionId === versionId ||
          (templateId !== null && form.id === templateId),
      );
      return match?.name ?? null;
    },
    [forms],
  );

  const defaultFormName = useMemo(() => {
    if (preferredVersionId) return formNameFor(preferredVersionId);
    return formNameFor(GLOBAL_CHECKIN_FORM_V2_VERSION_ID);
  }, [formNameFor, preferredVersionId]);

  const now = useMemo(() => new Date(nowMs), [nowMs]);

  const rows: Row[] = useMemo(() => {
    const sorted = [...items].sort((a, b) =>
      a.localDate === b.localDate
        ? b.createdAt.localeCompare(a.createdAt)
        : b.localDate.localeCompare(a.localDate),
    );
    const built: Row[] = [];
    sorted.forEach((item, index) => {
      const state = checkinRowState(item, { ended });
      // Ended: no upcoming or open rows (frame 162c).
      if (ended && (state === "upcoming" || state === "due")) return;
      const overdueDays = Math.max(0, wholeDays(Date.parse(item.windowEndsAt), nowMs));
      const { weightKg, waistCm } = keyMeasurements(item);
      let measurements: string | null = null;
      if (weightKg !== null) {
        const parts = [`Weight ${formatKg(weightKg)}`];
        const previous = sorted
          .slice(index + 1)
          .map((older) => keyMeasurements(older).weightKg)
          .find((value) => value !== null);
        if (previous !== undefined && previous !== null) {
          const delta = Math.round((weightKg - previous) * 10) / 10;
          parts.push(
            delta === 0
              ? "no change"
              : `${delta < 0 ? "down" : "up"} ${formatKg(Math.abs(delta))}`,
          );
        }
        if (waistCm !== null) parts.push(`waist ${waistCm} cm`);
        measurements = parts.join(" · ");
      } else if (waistCm !== null) {
        measurements = `Waist ${waistCm} cm`;
      }

      let when = "";
      let chip = "";
      const dueDate = formatCivilDate(item.localDate, { now });
      switch (state) {
        case "upcoming":
          when = `Opens ${formatDayTime(item.windowStartsAt, clientTz, now)}`;
          chip = "Upcoming";
          break;
        case "due":
          when = `Due ${formatDayTime(item.windowEndsAt, clientTz, now)} · not submitted yet`;
          chip = labelFor("checkin_status", "due");
          break;
        case "overdue":
          when = `Due ${dueDate} · not submitted yet`;
          chip = overdueDays >= 1 ? `Overdue · ${overdueDays} d` : "Overdue";
          break;
        case "missed":
          when = "Not submitted";
          chip = "Missed";
          break;
        case "to_review":
          chip = "To review";
          break;
        case "reviewed":
          chip = item.review
            ? `Reviewed · ${labelFor("checkin_review_outcome", item.review.outcome)}`
            : labelFor("checkin_status", "reviewed");
          break;
      }
      if (item.submittedAt) {
        const late = daysLate(item);
        when = `Submitted ${formatDayTime(item.submittedAt, clientTz, now)}${
          late >= 1 ? ` · ${late} d late` : ""
        }`;
      }

      built.push({
        item,
        state,
        formName: formNameFor(item.checkinFormVersionId) ?? "Check-in",
        when,
        measurements,
        words: item.submittedAt ? checkinExcerpt(item.answers) : null,
        reply: item.review?.notes?.trim() || null,
        chip,
      });
    });
    return built;
  }, [items, nowMs, ended, clientTz, now, formNameFor]);

  const counts = useMemo(() => {
    const result: Record<CheckinFilter, number> = {
      all: rows.length,
      to_review: 0,
      overdue: 0,
      reviewed: 0,
      missed: 0,
    };
    for (const row of rows) {
      if (row.state === "to_review") result.to_review += 1;
      else if (row.state === "overdue") result.overdue += 1;
      else if (row.state === "reviewed") result.reviewed += 1;
      else if (row.state === "missed") result.missed += 1;
    }
    return result;
  }, [rows]);

  // Only the states this client has: a row of zeros says nothing.
  const visibleFilters = FILTERS.filter(
    (entry) => entry.id === "all" || counts[entry.id] > 0,
  );
  const activeFilter = visibleFilters.some((entry) => entry.id === filter) ? filter : "all";
  const filtered =
    activeFilter === "all"
      ? rows
      : rows.filter((row) => row.state === activeFilter);
  const shown = showAll ? filtered : filtered.slice(0, FIRST_ROWS);
  // The form's name is said once beside the schedule; a row names it only when it differs.
  const usualForm = defaultFormName ?? rows[0]?.formName ?? null;

  const groups = useMemo(() => {
    const result: Array<{ key: string; heading: string; rows: Row[] }> = [];
    for (const row of shown) {
      const key = monthKey(row.item.localDate);
      const last = result[result.length - 1];
      if (last && last.key === key) last.rows.push(row);
      else
        result.push({
          key,
          heading: monthHeading(row.item.localDate, now),
          rows: [row],
        });
    }
    return result;
  }, [shown, now]);

  // Summary (frame 162). Every value comes from the configuration or the list.
  const nextCheckin = useMemo(() => {
    const today = localDateIn(new Date(nowMs).toISOString(), clientTz);
    const upcoming = items
      .filter((item) => item.status === "scheduled" || item.status === "due")
      .filter((item) => item.localDate >= today)
      .sort((a, b) => a.localDate.localeCompare(b.localDate));
    return upcoming[0] ?? (ended ? null : workspace?.overview?.nextCheckin) ?? null;
  }, [items, nowMs, clientTz, workspace, ended]);

  const thisMonth = useMemo(() => {
    const month = monthKey(localDateIn(new Date(nowMs).toISOString(), clientTz));
    let expected = 0;
    let submitted = 0;
    for (const item of items) {
      if (monthKey(item.localDate) !== month) continue;
      if (item.status === "scheduled" || item.status === "due") continue;
      expected += 1;
      if (item.status === "submitted" || item.status === "reviewed") submitted += 1;
    }
    return { expected, submitted };
  }, [items, nowMs, clientTz]);

  // What waits for a review, else the last one that came in.
  const latest =
    rows.find((row) => row.state === "to_review") ??
    rows.find((row) => row.item.submittedAt) ??
    null;

  /** The last check-ins that were expected, oldest first. */
  const strip = useMemo(
    () =>
      rows
        .filter((row) => row.state !== "upcoming" && row.state !== "due")
        .slice(0, STRIP_LENGTH)
        .reverse()
        .map((row) => ({
          id: row.item.id,
          localDate: row.item.localDate,
          late: daysLate(row.item),
          mark: checkinMark(row.item),
        })),
    [rows],
  );

  const cadenceValue = configurationActive && cadence
    ? [labelFor("checkin_cadence", cadence), defaultFormName]
        .filter(Boolean)
        .join(" · ")
    : null;

  // "weekly" / "monthly" from the configuration's cadence label (frame 162b).
  const cadenceWord =
    cadence && cadence !== "biweekly"
      ? `${labelFor("checkin_cadence", cadence).toLowerCase()} `
      : "";

  // Same window rule as the server, shown to its last open minute.
  const preview = useMemo(() => {
    if (!scheduleDate || !dueWindowHours) return null;
    const { windowEndsAt } = checkinWindowForLocalDate({
      localDate: scheduleDate,
      timeZone: clientTz,
      dueWindowHours,
    });
    const last = new Date(Date.parse(windowEndsAt) - 60_000).toISOString();
    const now = new Date(nowMs);
    const closes = formatDayTime(last, clientTz, now);
    const yours = formatDayTime(last, trainerTz, now);
    return `Opens ${formatCivilDate(scheduleDate, { now })}, closes ${closes}${
      yours === closes ? "" : ` for ${firstName} (${yours} for you)`
    }.`;
  }, [scheduleDate, dueWindowHours, firstName, clientTz, trainerTz, nowMs]);

  // On a phone the form opens below the fold: bring its first field into view.
  const scheduleDateRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (showSchedule) scheduleDateRef.current?.focus();
  }, [showSchedule]);

  function openSchedule() {
    setShowSchedule(true);
    setMessage(null);
    if (!scheduleDate) {
      setScheduleDate(localDateIn(new Date().toISOString(), clientTz));
    }
  }

  async function scheduleCheckin() {
    if (!relationshipId || !scheduleDate || !online || ended) return;
    setScheduling(true);
    setError(null);
    setMessage(null);
    try {
      const result = await apiClient.scheduleCheckin(
        relationshipId,
        {
          localDate: scheduleDate,
          ...(formVersionId ? { checkinFormVersionId: formVersionId } : {}),
        },
        createIdempotencyKey(),
      );
      setMessage(
        result.created
          ? `Scheduled check-in for ${formatCivilDate(result.checkin.localDate)}.`
          : `Check-in for ${formatCivilDate(result.checkin.localDate)} already exists.`,
      );
      setShowSchedule(false);
      await load();
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Could not schedule check-in." }),
      );
    } finally {
      setScheduling(false);
    }
  }

  function reminderHref(row: Row): string | null {
    if (!clientPhone) return null;
    return whatsappHref({
      phoneE164: clientPhone,
      draftText: `Hi ${firstName}, a quick reminder: your check-in for ${formatCivilDate(row.item.localDate, { now })} is still open. Send it when you can.`,
    });
  }

  const canSchedule = !ended && configurationActive;
  const endedLabel = endedAt
    ? formatCivilDate(localDateIn(endedAt, clientTz), { now })
    : null;
  const reviewHref = (row: Row) => `/clients/${relationshipId}/check-ins/${row.item.id}`;

  function statusChip(row: Row) {
    return (
      <span className={`status-chip status-chip-${chipTone(row.state)}`} data-value={row.state}>
        {row.state === "reviewed" ? (
          <Check size={14} strokeWidth={2} aria-hidden="true" />
        ) : null}
        <span>{row.chip}</span>
      </span>
    );
  }

  const latestCard = latest ? (
    <Card
      title="Latest submission"
      sub={`${formatCivilDate(latest.item.localDate, { now })} · ${latest.when}`}
      action={statusChip(latest)}
      testId="checkins-latest"
    >
      <div className="fc-body ck-latest">
        {latest.words ? <blockquote>{latest.words}</blockquote> : null}
        {latest.measurements ? <p className="ck-measure">{latest.measurements}</p> : null}
        {!latest.words && !latest.measurements ? (
          <p className="ck-measure">{firstName} answered the questions without a written note.</p>
        ) : null}
        {latest.reply ? (
          <p className="ck-reply">
            <b>Your reply</b> {latest.reply}
          </p>
        ) : null}
        {latest.state === "to_review" && !ended ? (
          <Link className="ui-btn ui-btn-primary" to={reviewHref(latest)}>
            Review check-in
          </Link>
        ) : (
          <Link className="ui-btn ui-btn-secondary" to={reviewHref(latest)}>
            Open check-in
          </Link>
        )}
      </div>
    </Card>
  ) : null;

  const listCard = (
    <Card
      title="All check-ins"
      testId="checkins-list"
      action={
        visibleFilters.length > 2 ? (
          <div className="ui-seg ck-filter" role="group" aria-label="Filter check-ins">
            {visibleFilters.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={activeFilter === entry.id ? "is-on" : undefined}
                aria-pressed={activeFilter === entry.id}
                onClick={() => {
                  setFilter(entry.id);
                  setShowAll(false);
                }}
              >
                {entry.label}
                {!partial ? (
                  <>
                    {" "}
                    <span className="ck-count">{counts[entry.id]}</span>
                  </>
                ) : null}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {groups.map((group) => (
        <section key={group.key} aria-label={group.heading}>
          <h3 className="ck-month">{group.heading}</h3>
          <ul className="fc-list">
            {group.rows.map((row) => {
              const remind = row.state === "overdue" ? reminderHref(row) : null;
              return (
                <li key={row.item.id} className="ck-row" data-state={row.state}>
                  <CardRow
                    to={reviewHref(row)}
                    title={formatCivilDate(row.item.localDate, { now })}
                    sub={
                      <>
                        {row.formName !== usualForm ? `${row.formName} · ` : ""}
                        {row.when}
                        {row.measurements ? (
                          <span className="ck-measure">{row.measurements}</span>
                        ) : null}
                        {row.words ? <span className="ck-words">“{row.words}”</span> : null}
                        {row.reply ? <span className="ck-words">You: “{row.reply}”</span> : null}
                      </>
                    }
                    end={statusChip(row)}
                  />
                  {remind ? (
                    <a
                      className="button-tinted ck-remind"
                      href={remind}
                      target="_blank"
                      rel="noreferrer"
                      title="Opens WhatsApp with a draft. You press Send."
                      aria-label={`Remind on WhatsApp about ${formatCivilDate(row.item.localDate, { now })}`}
                    >
                      <WhatsAppGlyph />
                      <span>Remind</span>
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {filtered.length > shown.length ? (
        <div className="ck-more">
          <button type="button" className="fc-link" onClick={() => setShowAll(true)}>
            Show {filtered.length - shown.length} older
          </button>
        </div>
      ) : null}
    </Card>
  );

  const nextCard = !ended ? (
    <Card title="Next check-in" testId="checkins-next">
      <div className="fc-body ck-next">
        <p className="ck-next-day">
          {nextCheckin
            ? checkinDueText(
                nextCheckin.localDate,
                localDateIn(new Date(nowMs).toISOString(), clientTz),
              )
            : "None scheduled"}
        </p>
        {nextCheckin ? (
          <p>Opens {formatDayTime(nextCheckin.windowStartsAt, clientTz, now)}</p>
        ) : null}
        {cadenceValue ? <p>{cadenceValue}</p> : null}
        {showSchedule ? (
          <div className="ck-schedule" role="group" aria-labelledby="schedule-heading">
            <h3 id="schedule-heading">Schedule another check-in</h3>
            <TimezoneBadge
              traineeName={clientName}
              traineeTimezone={clientTz}
              trainerTimezone={trainerTz}
            />
            <label className="field">
              <span>Date</span>
              <input
                ref={scheduleDateRef}
                type="date"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Form</span>
              <select value={formVersionId} onChange={(e) => setFormVersionId(e.target.value)}>
                <option value="">
                  {defaultFormName
                    ? `${firstName}'s default form (${defaultFormName})`
                    : `${firstName}'s default form`}
                </option>
                {forms.map((form) => (
                  <option key={form.id} value={form.latestVersionId}>
                    {form.name}
                  </option>
                ))}
              </select>
            </label>
            {preview ? <p data-testid="schedule-preview">{preview}</p> : null}
            <div className="ck-next-actions">
              <Button
                variant="primary"
                disabled={scheduling || !scheduleDate || !online}
                onClick={() => void scheduleCheckin()}
              >
                {scheduling ? "Scheduling…" : "Schedule"}
              </Button>
              <Button variant="tertiary" onClick={() => setShowSchedule(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : canSchedule ? (
          <div className="ck-next-actions">
            <Button
              variant={rows.length === 0 ? "primary" : "secondary"}
              disabled={!online}
              onClick={() => openSchedule()}
            >
              <Plus size={16} aria-hidden="true" />
              Schedule check-in
            </Button>
            <Link className="fc-link" to={`/clients/${relationshipId}/configure`}>
              Change schedule
            </Link>
          </div>
        ) : null}
      </div>
    </Card>
  ) : null;

  const stripCard = strip.length ? (
    <Card
      title={strip.length === 1 ? "Last check-in" : `Last ${strip.length} check-ins`}
      sub={
        !partial && !ended && thisMonth.expected > 0
          ? `${thisMonth.submitted} of ${thisMonth.expected} submitted this month`
          : undefined
      }
      testId="checkins-strip"
    >
      <ol className="fc-body ck-strip">
        {strip.map((entry) => {
          const day = formatCivilDate(entry.localDate, { now, includeWeekday: false });
          return (
            <li key={entry.id}>
              <DayMarkCell mark={entry.mark} title={`${day} · ${entry.mark.label}`} />
              <span aria-hidden="true">{day}</span>
              {entry.late >= 1 ? <i aria-hidden="true">{entry.late} d late</i> : null}
              <span className="sr-only">
                {day}. {entry.mark.label}.
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  ) : null;

  return (
    <div className="workspace-page client-checkins" data-testid="screen-TW-19">
      <h1 className="sr-only">Check-ins</h1>

      {!online ? (
        <p className="offline-banner" role="status">
          You&apos;re offline. Scheduling is unavailable.
        </p>
      ) : null}

      {ended ? (
        <p className="client-checkins-ended" role="note">
          <Info size={16} aria-hidden="true" />
          <span>
            {endedLabel
              ? `Coaching with ${firstName} ended ${endedLabel}. `
              : `Coaching with ${firstName} has ended. `}
            {firstName}&apos;s check-ins are read-only.
          </span>
        </p>
      ) : null}

      {error ? (
        <ErrorState message={error} screenId="TW-19" onRetry={() => void load()} />
      ) : null}
      {message ? <p className="form-success" role="status">{message}</p> : null}

      {loading ? <LoadingBlock label="Loading check-ins…" /> : null}

      {!loading ? (
        <CardColumns
          main={
            rows.length > 0 ? (
              <>
                {latestCard}
                {listCard}
              </>
            ) : !error ? (
              <section className="fc" data-testid="empty-state">
                <EmptyState
                  icon={<ClipboardCheck size={20} strokeWidth={1.75} aria-hidden />}
                  title="No check-ins yet"
                  meta={
                    ended
                      ? `${firstName} has no check-ins from this coaching.`
                      : `${
                          nextCheckin
                            ? `${firstName}'s first ${cadenceWord}check-in opens ${formatCivilDate(nextCheckin.localDate, { now })}.`
                            : configurationActive
                              ? `${firstName}'s first ${cadenceWord}check-in shows here once it's scheduled.`
                              : `Check-ins start once coaching setup is active.`
                        } Submitted check-ins show up here, newest first.`
                  }
                />
              </section>
            ) : null
          }
          side={
            <>
              {nextCard}
              {stripCard}
            </>
          }
        />
      ) : null}
    </div>
  );
}
