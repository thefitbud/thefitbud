import { useCallback, useEffect, useMemo, useState } from "react";
import { Inbox } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { userFacingMessage } from "@fitbud/api-client";
import type { TrainerCheckinInboxItem } from "@fitbud/contracts";
import {
  addDaysToLocalDate,
  formatCivilDate,
  formatClockTime,
  formatLocalDate,
  whatsappHref,
} from "@fitbud/core";
import { Button } from "../components/Button";
import { StatusChip } from "../components/StatusChip";
import { Tabs } from "../components/ui";
import {
  ErrorState,
  LoadingBlock,
} from "../components/StatePanels";
import { apiClient } from "../lib/api";

type InboxTab = "to-review" | "due" | "overdue" | "upcoming" | "reviewed";

const PAGE_SIZE = 12;

function tabFromParam(raw: string | null): InboxTab {
  if (
    raw === "due" ||
    raw === "overdue" ||
    raw === "upcoming" ||
    raw === "reviewed"
  ) {
    return raw;
  }
  if (raw === "submitted" || raw === "to-review") return "to-review";
  return "to-review";
}

function apiTabParam(tab: InboxTab): string {
  if (tab === "to-review") return "submitted";
  return tab;
}

function relationshipInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]!.charAt(0)}${words[1]!.charAt(0)}`.toUpperCase();
  }
  return (words[0]?.slice(0, 2) ?? "CL").toUpperCase();
}

type Row = TrainerCheckinInboxItem & {
  traineeDisplayName: string;
  traineeTimezone: string;
  clientWhatsappE164: string | null;
  formLabel: string;
};

function avatarTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash + name.charCodeAt(i) * (i + 1)) % 8;
  }
  return `av-c${(hash % 8) + 1}`;
}

function whenLabel(row: Row): string {
  if (row.checkin.status === "submitted" && row.checkin.submittedAt) {
    const tz = row.traineeTimezone;
    // "Wed 21 Oct, 9:00 am"
    const day = formatCivilDate(
      formatLocalDate(new Date(row.checkin.submittedAt), tz),
    );
    return `${day}, ${formatClockTime(row.checkin.submittedAt, tz)}`;
  }
  return formatCivilDate(row.checkin.localDate);
}

export function CheckinsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabFromParam(
    searchParams.get("tab") ?? searchParams.get("view"),
  );
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [remindNotice, setRemindNotice] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [clients, inbox] = await Promise.all([
        apiClient.listClients({ limit: 100 }),
        // The Reviewed tab shows only reviewed rows, so it skips the
        // unsegmented read and takes one segment read below instead.
        tab === "reviewed"
          ? Promise.resolve(null)
          : apiClient.listTrainerCheckinInbox(),
      ]);
      const names = new Map<string, string>();
      // Ended comes from the relationship status the API returns, never names.
      const endedIds = new Set<string>();
      for (const row of clients.items) {
        if (!row.relationshipId) continue;
        if (row.status === "ended") endedIds.add(row.relationshipId);
        names.set(row.relationshipId, row.traineeDisplayName ?? "Client");
      }

      let inboxItems: TrainerCheckinInboxItem[] = inbox?.items ?? [];
      if (tab === "reviewed") {
        // One segment read (newest review first), last 14 days only; keep
        // paging while the page is full and still inside the window.
        const since = addDaysToLocalDate(
          formatLocalDate(new Date(), "UTC"),
          -14,
        );
        inboxItems = [];
        let cursor: string | undefined;
        for (;;) {
          const page = await apiClient.listTrainerCheckinInbox({
            segment: "reviewed",
            limit: 50,
            cursor,
          });
          inboxItems.push(...page.items);
          const last = page.items[page.items.length - 1];
          const lastReviewed = last?.checkin.review?.createdAt.slice(0, 10);
          if (
            !page.nextCursor ||
            (lastReviewed !== undefined && lastReviewed < since)
          ) {
            break;
          }
          cursor = page.nextCursor;
        }
        // A review is never earlier than its check-in's day, so this keeps
        // exactly the check-ins from the last 14 days.
        inboxItems = inboxItems.filter(
          (item) =>
            item.checkin.status === "reviewed" &&
            item.checkin.localDate >= since,
        );
      }

      if (tab === "upcoming") {
        // One segment read, soonest first, until the last page. The other tabs
        // keep their counts, so the unsegmented read stays and these rows join it.
        const upcoming: TrainerCheckinInboxItem[] = [];
        let cursor: string | undefined;
        for (let pages = 0; pages < 10; pages += 1) {
          const page = await apiClient.listTrainerCheckinInbox({
            segment: "upcoming",
            limit: 50,
            cursor,
          });
          upcoming.push(...page.items);
          if (!page.nextCursor) break;
          cursor = page.nextCursor;
        }
        const seen = new Set(inboxItems.map((item) => item.checkin.id));
        inboxItems = [
          ...inboxItems,
          ...upcoming.filter(
            (item) =>
              item.checkin.status === "scheduled" && !seen.has(item.checkin.id),
          ),
        ];
      }

      let rows: Row[] = inboxItems.map((item) => ({
        ...item,
        traineeDisplayName:
          item.traineeDisplayName ??
          names.get(item.coachingRelationshipId) ??
          "Client",
        traineeTimezone: item.traineeTimezone ?? "Asia/Kolkata",
        clientWhatsappE164: null,
        formLabel: "Weekly check-in",
      }));

      rows = rows.filter((row) => !endedIds.has(row.coachingRelationshipId));

      setItems(rows);
      setVisibleCount(PAGE_SIZE);
    } catch (err) {
      setError(
        userFacingMessage(err, { fallback: "Could not load check-ins." }),
      );
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  function setTab(next: InboxTab) {
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    params.delete("view");
    setSearchParams(params, { replace: true });
  }

  const filtered = useMemo(() => {
    if (tab === "reviewed") {
      return items.filter((row) => row.checkin.status === "reviewed");
    }
    if (tab === "upcoming") {
      return items.filter((row) => row.checkin.status === "scheduled");
    }
    const status = apiTabParam(tab);
    return items.filter((row) => row.checkin.status === status);
  }, [items, tab]);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = filtered.length > visibleCount;

  const counts = useMemo(() => {
    return {
      "to-review": items.filter((row) => row.checkin.status === "submitted")
        .length,
      due: items.filter((row) => row.checkin.status === "due").length,
      overdue: items.filter((row) => row.checkin.status === "overdue").length,
      reviewed: items.filter((row) => row.checkin.status === "reviewed").length,
      upcoming: items.filter((row) => row.checkin.status === "scheduled").length,
    };
  }, [items]);

  const ledeText =
    counts["to-review"] === 0 && counts.overdue === 0
      ? "Nothing to review"
      : [
          counts["to-review"] > 0 ? `${counts["to-review"]} to review` : null,
          counts.overdue > 0 ? `${counts.overdue} overdue` : null,
        ]
          .filter(Boolean)
          .join(" · ");

  // Earliest due date among loaded Due rows; every client due that day.
  const nextDue = useMemo(() => {
    const due = items.filter((row) => row.checkin.status === "due");
    if (due.length === 0) return null;
    const first = due.reduce(
      (min, row) => (row.checkin.localDate < min ? row.checkin.localDate : min),
      due[0]!.checkin.localDate,
    );
    const names = due
      .filter((row) => row.checkin.localDate === first)
      .map((row) => row.traineeDisplayName.split(/\s+/)[0] ?? "Client");
    const list =
      names.length <= 1
        ? (names[0] ?? "")
        : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return { list, date: formatCivilDate(first) };
  }, [items]);

  async function nudge(row: Row) {
    setNudgingId(row.checkin.id);
    setRemindNotice(null);
    const first = row.traineeDisplayName.split(/\s+/)[0] ?? "your client";
    try {
      const result = await apiClient.nudgeActivity(row.coachingRelationshipId, {
        activityType: "checkin",
        activityId: row.checkin.id,
      });
      setRemindNotice(
        result.deduped
          ? `Already reminded ${first} about this today.`
          : result.delivery === "inbox"
            ? `Reminder sent to ${first}'s inbox.`
            : `Reminder sent to ${first}.`,
      );
    } catch (err) {
      setRemindNotice(
        userFacingMessage(err, {
          fallback: "Could not send the reminder right now.",
        }),
      );
    } finally {
      setNudgingId(null);
    }
  }

  function renderActions(row: Row) {
    if (row.checkin.status === "submitted") {
      return (
        <Link
          className="button-tinted"
          to={`/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}?from=inbox`}
        >
          Review
        </Link>
      );
    }
    if (row.checkin.status === "overdue" || row.checkin.status === "due") {
      return (
        <>
          <Button
            type="button"
            variant="tinted"
            disabled={nudgingId === row.checkin.id}
            onClick={() => void nudge(row)}
          >
            Remind
          </Button>
          {row.clientWhatsappE164 ? (
            <a
              className="button-secondary"
              href={whatsappHref({
                phoneE164: row.clientWhatsappE164,
                draftText:
                  "Hi — your check-in is overdue. Please submit when you can.",
              })}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
          ) : null}
        </>
      );
    }
    if (row.checkin.status === "reviewed") {
      // Earlier feedback stays readable.
      return (
        <Link
          className="button-tinted"
          to={`/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}?from=inbox`}
        >
          View
        </Link>
      );
    }
    if (row.checkin.status === "scheduled") {
      return (
        <Link
          className="button-tinted"
          to={`/clients/${row.coachingRelationshipId}/check-ins`}
        >
          Open
        </Link>
      );
    }
    return <span className="muted">—</span>;
  }

  return (
    <section className="page checkins-page" data-testid="screen-TW-22">
      <header className="page-header">
        <div>
          <h1>Check-ins</h1>
          {!loading && !error ? (
            <p className="lede muted">{ledeText}</p>
          ) : null}
        </div>
      </header>

      <Tabs
        aria-label="Check-in inbox tabs"
        value={tab}
        onChange={(id) => setTab(id as InboxTab)}
        items={[
          { id: "to-review", label: "To review", count: counts["to-review"] },
          { id: "due", label: "Due", count: counts.due },
          { id: "overdue", label: "Overdue", count: counts.overdue },
          {
            id: "upcoming",
            label: "Upcoming",
            ...(tab === "upcoming" ? { count: counts.upcoming } : {}),
          },
          { id: "reviewed", label: "Reviewed", count: counts.reviewed },
        ]}
      />

      {remindNotice ? (
        <p className="inbox-notice" role="status" data-testid="inbox-remind-notice">
          {remindNotice}
        </p>
      ) : null}

      <div className="roster-card">
        {loading ? <LoadingBlock label="Loading check-ins…" /> : null}
        {error && items.length === 0 ? (
          <ErrorState
            message={error}
            onRetry={() => void load()}
            screenId="TW-22"
          />
        ) : null}
        {!loading && tab === "to-review" && filtered.length === 0 ? (
          <div
            className="state-panel is-empty"
            data-testid="empty-state"
            style={{ textAlign: "center" }}
          >
            <span
              className="av av-c6"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 48,
                height: 48,
                borderRadius: 12,
                margin: "0 auto 8px",
              }}
              aria-hidden="true"
            >
              <Inbox size={24} strokeWidth={1.75} />
            </span>
            <h2>No check-ins waiting</h2>
            {nextDue ? (
              <div className="state-panel-body">
                {`You're up to date. Next due: ${nextDue.list} on ${nextDue.date}.`}
              </div>
            ) : null}
          </div>
        ) : null}
        {!loading && filtered.length > 0 ? (
          <>
            <div className="roster-scroll inbox-table-wrap">
              <table className="roster-table inbox-table" aria-label="Check-ins inbox">
                <thead>
                  <tr>
                    <th scope="col">Client</th>
                    <th scope="col">Form</th>
                    <th scope="col">When</th>
                    <th scope="col">Status</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.checkin.id}>
                      <td>
                        <div className="roster-person">
                          <span className={`av ${avatarTone(row.traineeDisplayName)}`} aria-hidden="true">
                            {relationshipInitials(row.traineeDisplayName)}
                          </span>
                          <span className="client-name">
                            {row.traineeDisplayName}
                          </span>
                        </div>
                      </td>
                      <td>{row.formLabel}</td>
                      <td>{whenLabel(row)}</td>
                      <td>
                        <StatusChip
                          kind="checkin"
                          value={row.checkin.status}
                        />
                      </td>
                      <td className="inbox-actions">{renderActions(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="inbox-card-list" aria-label="Check-ins inbox">
              {visible.map((row) => (
                <li key={row.checkin.id} className="inbox-card">
                  <div className="inbox-card-top">
                    <div className="roster-person">
                      <span className={`av ${avatarTone(row.traineeDisplayName)}`} aria-hidden="true">
                        {relationshipInitials(row.traineeDisplayName)}
                      </span>
                      <div>
                        <p className="client-name">{row.traineeDisplayName}</p>
                        <p className="muted">{row.formLabel}</p>
                      </div>
                    </div>
                    <StatusChip kind="checkin" value={row.checkin.status} />
                  </div>
                  <p className="inbox-card-when">{whenLabel(row)}</p>
                  <div className="inbox-actions">{renderActions(row)}</div>
                </li>
              ))}
            </ul>

            {hasMore ? (
              <div className="inbox-more">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                >
                  Show more ({filtered.length - visibleCount} left)
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
