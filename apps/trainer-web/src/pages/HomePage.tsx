import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CircleCheck, UserPlus } from "lucide-react";
import { formatCivilDate, formatLocalDate, formatRelative } from "@fitbud/core";
import type { ClientDirectoryItem } from "@fitbud/contracts";
import { useAuth } from "../auth/AuthProvider";
import { AttentionBoard, type AttentionBoardHandle } from "../components/attention/AttentionBoard";
import { ClientPanel } from "../components/attention/ClientPanel";
import { notedGroups, openAttentionRows } from "../components/attention/attentionRows";
import { useAttentionActions } from "../components/attention/useAttentionActions";
import { useClientPanel } from "../components/attention/useClientPanel";
import { useUndoToast } from "../components/attention/useUndoToast";
import { Card, CardLink, CardRow } from "../components/card/Card";
import { InfoTip } from "../components/ui";
import { CoachAskDrawer } from "../components/CoachAskDrawer";
import { useOnlineStatus } from "../components/OfflineBanner";
import { apiClient } from "../lib/api";
import { readHomeUpdates } from "../lib/homePrefs";
import { HomeTile, asksNote, renewalsNote, whoLine } from "./home/HomeTiles";
import {
  GettingStartedAction,
  ReengageAction,
  ResolveNoted,
  SIDE_ROWS,
  SideList,
  SideRow,
  notedLine,
  quietFor,
} from "./home/SideLists";
import { useHomeSections } from "./home/useHomeSections";

/** Rows of Needs attention on Home: a screenful. "View all" has the rest. */
const ATTENTION_CAP = 8;
const CHANGES_CAP = 5;
const SECTIONS_WITHOUT_CHANGES = [
  "attention",
  "asks",
  "checkins",
  "renewals",
  "gettingStarted",
  "reengage",
] as const;
/** All-clear next-due read is refreshed when older than this. */
const NEXT_DUE_STALE_MS = 5 * 60_000;

/**
 * All-clear "Next due" (frame 135): the earliest upcoming check-in among
 * coached clients, from the directory's nextCheckin. null when there is none
 * or the list is incomplete (more pages), so the copy never guesses.
 */
export function nextCheckinDue(
  items: ClientDirectoryItem[],
  today: string,
  complete: boolean,
): { firstName: string; localDate: string } | null {
  if (!complete) return null;
  let best: { name: string; localDate: string } | null = null;
  for (const row of items) {
    if (!row.relationshipId || row.endedAt) continue;
    if (row.status !== "active" && row.status !== "coaching_ready") continue;
    const next = row.nextCheckin;
    if (!next) continue;
    if (next.status !== "scheduled" && next.status !== "due") continue;
    if (next.localDate < today) continue;
    if (
      !best ||
      next.localDate < best.localDate ||
      (next.localDate === best.localDate &&
        row.traineeDisplayName.localeCompare(best.name) < 0)
    ) {
      best = { name: row.traineeDisplayName, localDate: next.localDate };
    }
  }
  if (!best) return null;
  const firstName = best.name.split(" ").filter(Boolean)[0] ?? best.name;
  return { firstName, localDate: best.localDate };
}

/** The trainer's day: four numbers, who needs attention first, and what waits on the side. */
export function HomePage() {
  const { me } = useAuth();
  const showRecentChanges = readHomeUpdates(me?.userId ?? "anonymous");
  const online = useOnlineStatus();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const today = formatLocalDate(new Date(), timeZone);
  const [params, setParams] = useSearchParams();
  const askId = params.get("ask");

  const home = useHomeSections({
    timeZone,
    only: showRecentChanges ? undefined : SECTIONS_WITHOUT_CHANGES,
  });
  const {
    groups,
    coachAsks,
    reengage,
    renewals,
    checkins,
    activity,
    gettingStarted,
    nameByRid,
    lastLogged,
    loading,
    sectionLoading,
    sectionErrors,
    refreshSection,
    mutateSection,
  } = home;

  const titleRef = useRef<HTMLHeadingElement>(null);
  const board = useRef<AttentionBoardHandle>(null);
  const { toast, say, clear } = useUndoToast();
  const { noted, remind } = useAttentionActions({
    hold: home.holdException,
    release: home.releaseException,
    clearHold: home.clearHold,
    refresh: () => refreshSection("attention"),
    say,
    clearToast: clear,
  });

  const openRows = useMemo(() => openAttentionRows(groups), [groups]);
  const boardRows = useMemo(() => openRows.slice(0, ATTENTION_CAP), [openRows]);
  const notedRows = useMemo(() => notedGroups(groups), [groups]);
  const allRows = useMemo(() => groups.map((group) => ({ group })), [groups]);
  const panel = useClientPanel(openRows);
  const { close: closePanel, openClient } = panel;

  /** The button in Noted that opened a client's panel; the board keeps its own rows. */
  const notedFrom = useRef<{ clientId: string; button: HTMLElement } | null>(null);
  const openRow = useCallback(
    (id: string) => {
      notedFrom.current = null;
      openClient(id);
    },
    [openClient],
  );
  const openClientId = panel.clientId;
  const closePanelWithFocus = useCallback(() => {
    closePanel();
    const from = notedFrom.current;
    if (from?.clientId === openClientId && from?.button.isConnected) from.button.focus();
    else if (board.current) board.current.panelClosed();
    else titleRef.current?.focus();
  }, [closePanel, openClientId]);

  const closeAsk = useCallback(() => {
    board.current?.disarm();
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("ask");
      return next;
    });
    // The page title, not a row, so stray typing cannot hit the row shortcuts.
    titleRef.current?.focus();
  }, [setParams]);

  const askAnswered = useCallback(() => {
    if (!askId) return;
    // The panel already saved the answer. Hide the question, then refetch questions only.
    void mutateSection(
      "asks",
      (prev) => prev.filter((ask) => ask.id !== askId),
      () => Promise.resolve(),
    );
  }, [askId, mutateSection]);

  // Z7-4 / frame 135: nothing in any "needs you" list. Getting started and
  // Noted, still open can still show beside it; a failed section never reads
  // as all clear.
  const listsLoading =
    sectionLoading.attention ||
    sectionLoading.asks ||
    sectionLoading.checkins ||
    sectionLoading.renewals ||
    sectionLoading.reengage;
  const anyFailed = Object.keys(sectionErrors).some((key) => key !== "gettingStarted");
  const allClear =
    !listsLoading &&
    !anyFailed &&
    openRows.length === 0 &&
    coachAsks.length === 0 &&
    reengage.length === 0 &&
    renewals.length === 0 &&
    checkins.length === 0;

  // Next check-in due for the all-clear card (frame 135), from the client
  // directory's nextCheckin. Read on mount and on a new day, and again when
  // Home turns all clear with a read older than NEXT_DUE_STALE_MS, so a
  // mutation that empties Home does not refetch other sections (Z7-1).
  const [directory, setDirectory] = useState<{
    items: ClientDirectoryItem[];
    complete: boolean;
    at: number;
  } | null>(null);
  const directoryReqRef = useRef(0);
  const loadDirectory = useCallback(() => {
    const req = ++directoryReqRef.current;
    apiClient
      .listClients({ limit: 100 })
      .then((res) => {
        if (req !== directoryReqRef.current) return;
        setDirectory({
          items: res.items,
          complete: !res.nextCursor,
          at: Date.now(),
        });
      })
      // Optional copy: on failure the next-due part is left out and the card
      // still reads "No check-ins waiting." (no cause is claimed).
      .catch(() => {
        if (req === directoryReqRef.current) setDirectory(null);
      });
  }, []);
  useEffect(() => {
    loadDirectory();
    return () => {
      directoryReqRef.current += 1;
    };
  }, [loadDirectory, today]);
  const directoryAt = directory?.at ?? null;
  useEffect(() => {
    if (!allClear || directoryAt == null) return;
    if (Date.now() - directoryAt > NEXT_DUE_STALE_MS) loadDirectory();
  }, [allClear, directoryAt, loadDirectory]);
  // A new trainer has nobody to be "all clear" about: show the first step.
  const noClientsYet =
    allClear &&
    directory !== null &&
    directory.complete &&
    directory.items.length === 0 &&
    groups.length === 0 &&
    gettingStarted.length === 0;
  const nextDue = directory ? nextCheckinDue(directory.items, today, directory.complete) : null;

  const count = openRows.length;
  const firstNames = openRows
    .slice(0, 2)
    .map((row) => row.group.traineeDisplayName.split(" ")[0])
    .filter(Boolean);
  // A failed attention request leaves the list unknown, so no summary is shown; another
  // failed section with nothing needing attention must not read as caught up either.
  const summaryUnknown = Boolean(sectionErrors.attention) || (count === 0 && anyFailed);
  const summary = summaryUnknown
    ? null
    : loading || (listsLoading && count === 0)
      ? "Loading your day…"
      : noClientsYet
        ? "Your clients will show up here."
        : allClear
          ? "Nobody needs you right now."
          : count === 0
            ? "You're all caught up. Nothing needs your attention right now."
            : `${count} client${count === 1 ? " needs" : "s need"} you.${
                firstNames.length ? ` ${firstNames.join(" and ")} first.` : ""
              }`;

  const critical = openRows.filter((row) => row.primary.severity === "critical").length;
  const tile = (section: "attention" | "asks" | "checkins" | "renewals", n: number) =>
    sectionErrors[section] && n === 0
      ? ("failed" as const)
      : sectionLoading[section] && n === 0
        ? ("loading" as const)
        : ("ready" as const);
  const nameOf = (relationshipId: string) => nameByRid.get(relationshipId);

  const retryAttention = (
    <button
      type="button"
      className="text-link"
      onClick={() => void refreshSection("attention")}
    >
      Try again
    </button>
  );

  return (
    <div className="home-triage" data-testid="screen-TW-04">
      <header className="home-hdr">
        <h1 className="home-title" ref={titleRef} tabIndex={-1}>
          Today
        </h1>
        {summary ? <p className="home-summary">{summary}</p> : null}
        <p className="home-date">{formatCivilDate(today)}</p>
      </header>

      <div className="home-tiles" role="group" aria-label="Open a full list" data-tour="counts">
        <HomeTile
          label="Needs attention"
          count={count}
          note={
            critical > 0
              ? { text: `${critical} critical`, bad: true }
              : whoLine(openRows.map((row) => row.group.traineeDisplayName))
          }
          href="/home/attention"
          state={tile("attention", count)}
          onRetry={() => void refreshSection("attention")}
        />
        <HomeTile
          label="Check-ins to review"
          count={checkins.length}
          note={whoLine(
            checkins
              .map((row) => nameOf(row.coachingRelationshipId))
              .filter((name): name is string => Boolean(name)),
          )}
          href="/checkins?tab=to-review"
          state={tile("checkins", checkins.length)}
          onRetry={() => void refreshSection("checkins")}
        />
        <HomeTile
          label="Renewals due"
          count={renewals.length}
          note={renewalsNote(renewals)}
          href="/home/renewals"
          state={tile("renewals", renewals.length)}
          onRetry={() => void refreshSection("renewals")}
        />
        <HomeTile
          label="Asked you"
          count={coachAsks.length}
          note={asksNote(coachAsks, nameOf)}
          href="/home/asks"
          state={tile("asks", coachAsks.length)}
          onRetry={() => void refreshSection("asks")}
        />
      </div>

      {/* The tiles say it in short; a screen reader hears which list and why. */}
      <p className="sr-only" role="alert">
        {[sectionErrors.checkins, sectionErrors.renewals, sectionErrors.asks]
          .filter(Boolean)
          .join(". ")}
      </p>

      {noClientsYet ? (
        <section className="fc home-first" aria-labelledby="first" data-tour="first-client">
          <UserPlus size={28} strokeWidth={1.75} aria-hidden />
          <h2 id="first">Add your first client</h2>
          <p>
            Send them a link on WhatsApp or email. They join, fill the intake, and you take it
            from there.
          </p>
          <div className="home-first-acts">
            <Link className="button-primary" to="/clients/add">
              Add client
            </Link>
            <Link className="button-secondary" to="/templates">
              Look at the templates
            </Link>
          </div>
        </section>
      ) : (
        <div className="home-grid">
          <AttentionBoard
            ref={board}
            rows={boardRows}
            today={today}
            loading={loading}
            openId={panel.clientId}
            online={online}
            fallbackFocus={titleRef}
            onOpen={openRow}
            onNoted={noted}
            onRemind={(rid, id) => void remind(rid, id)}
            onSay={say}
            head={
              <div className="ab-ttl">
                <h2>Needs attention</h2>
                {loading || (sectionErrors.attention && count === 0) ? null : <span>{count}</span>}
                <InfoTip label="What goes on this list" more="needs-attention#critical">
                  Critical is a required workout missed, or a required meal skipped or never logged.
                  Attention is a skip on purpose, a change, a late log or an overdue check-in.
                </InfoTip>
              </div>
            }
            notice={
              sectionErrors.attention && count > 0 ? (
                <p className="ab-note" role="alert">
                  {sectionErrors.attention} · {retryAttention}
                </p>
              ) : null
            }
            foot={
              <CardLink to="/home/attention" label="View all clients who need attention">
                View all {count}
              </CardLink>
            }
            empty={
              sectionErrors.attention ? (
                <div className="ab-empty" role="alert">
                  <h3>{sectionErrors.attention}</h3>
                  <p>{retryAttention}</p>
                </div>
              ) : (
                <div className="ab-empty" role="status" data-tour="all-clear">
                  <CircleCheck size={28} strokeWidth={1.75} aria-hidden />
                  <h3>{allClear ? "All clear" : "Nobody needs attention"}</h3>
                  <p>
                    New items appear here as clients log or miss a log. Noted items that are
                    still open stay in their own list.
                  </p>
                  {allClear ? (
                    <p>
                      No check-ins waiting.
                      {nextDue
                        ? ` Next due: ${nextDue.firstName} on ${formatCivilDate(nextDue.localDate)}.`
                        : ""}
                    </p>
                  ) : null}
                </div>
              )
            }
          />

          <div className="home-rail">
            <SideList
              title="Getting started"
              count={gettingStarted.length}
              to="/home/getting-started"
              loading={sectionLoading.gettingStarted}
              error={sectionErrors.gettingStarted}
              onRetry={() => void refreshSection("gettingStarted")}
              empty="No invites or intakes are waiting."
            >
              {gettingStarted.slice(0, SIDE_ROWS).map((row) => (
                <SideRow
                  key={row.id}
                  name={row.name}
                  sub={row.subtitle}
                  action={<GettingStartedAction row={row} />}
                />
              ))}
            </SideList>

            <SideList
              title="Re-engage on WhatsApp"
              count={reengage.length}
              to="/home/re-engage"
              loading={sectionLoading.reengage}
              error={sectionErrors.reengage}
              onRetry={() => void home.refreshReengage()}
              empty="Nobody has gone quiet."
            >
              {reengage.slice(0, SIDE_ROWS).map((item) => (
                <SideRow
                  key={item.relationshipId}
                  name={item.traineeDisplayName}
                  sub={`${quietFor(lastLogged.get(item.relationshipId), today)}, reminders unanswered`}
                  action={
                    <ReengageAction item={item} onOpened={() => say("Opened WhatsApp · today")} />
                  }
                />
              ))}
            </SideList>

            <SideList
              title="Noted, still open"
              tip={
                <InfoTip label="Why these are here" more="needs-attention#noted">
                  You have seen these and kept them open. They wait here until you resolve them.
                </InfoTip>
              }
              count={notedRows.length}
              to="/home/noted"
              loading={sectionLoading.attention}
              error={sectionErrors.attention && "Couldn't load noted items"}
              onRetry={() => void refreshSection("attention")}
              empty="Items you note and keep open stay here."
            >
              {notedRows.slice(0, SIDE_ROWS).map(({ group, items }) => (
                <SideRow
                  key={group.relationshipId}
                  name={group.traineeDisplayName}
                  sub={notedLine(items)}
                  action={
                    <ResolveNoted
                      name={group.traineeDisplayName}
                      online={online}
                      onOpen={(button) => {
                        notedFrom.current = { clientId: group.relationshipId, button };
                        openClient(group.relationshipId, items[0]!.id);
                      }}
                    />
                  }
                />
              ))}
            </SideList>

            {showRecentChanges && activity.length > 0 ? (
              <Card
                className="home-changes"
                title="Recent changes"
                action={
                  <CardLink
                    to="/clients?updates=1"
                    label="View all clients with updates"
                    testId="home-view-all-changes"
                  >
                    View all
                  </CardLink>
                }
              >
                <ul className="fc-list">
                  {activity.slice(0, CHANGES_CAP).map((ev) => (
                    <li key={ev.id}>
                      <CardRow
                        title={ev.traineeDisplayName ?? "Client"}
                        sub={ev.summary}
                        end={formatRelative(ev.occurredAt)}
                      />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        </div>
      )}

      <ClientPanel
        panel={panel}
        rows={allRows}
        onClose={closePanelWithFocus}
        onChanged={() => void refreshSection("attention")}
      />

      {askId ? (
        <CoachAskDrawer
          askId={askId}
          clientName={
            nameOf(coachAsks.find((ask) => ask.id === askId)?.relationshipId ?? "") ?? ""
          }
          onClose={closeAsk}
          onChanged={askAnswered}
        />
      ) : null}

      {toast}
    </div>
  );
}
