import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, MessageCircle } from "lucide-react";
import type { CoachAsk } from "@fitbud/contracts";
import {
  formatCivilDate,
  formatClockTime,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import { useAuth } from "../../auth/AuthProvider";
import { CoachAskDrawer } from "../../components/CoachAskDrawer";
import { askItemLabel, isPain, sortAsks } from "../../lib/coachAskOrder";
import { stage1Api } from "../../lib/stage1-api";
import {
  loadClientNames,
  daysUntil,
  useVisiblePoll,
} from "./RenewalsViewPage";
import { HomeView, ViewEmpty, ViewError, ViewSkeleton, ViewStale } from "./HomeView";

/** "Asked about Lunch · Wed 4 Nov" (the same facts Home's ask row shows). */
export function askLine(ask: CoachAsk): string {
  const date = ask.itemDate ? ` · ${formatCivilDate(ask.itemDate)}` : "";
  return `Asked about ${askItemLabel(ask)}${date}`;
}

/** The ask line with the date kept on one line when it wraps. */
function AskLineText({ ask }: { ask: CoachAsk }) {
  return (
    <>
      Asked about {askItemLabel(ask)}
      {ask.itemDate ? (
        <>
          {" · "}
          <span className="hv-nowrap">{formatCivilDate(ask.itemDate)}</span>
        </>
      ) : null}
    </>
  );
}

/** "Today, 8:12 am", "Yesterday, 9:05 pm", else "Sun 1 Nov". */
export function askedWhen(iso: string, timeZone: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const day = formatLocalDate(at, timeZone);
  const today = formatLocalDate(now, timeZone);
  const ago = -daysUntil(day, today);
  if (ago <= 0) return `Today, ${formatClockTime(at, timeZone)}`;
  if (ago === 1) return `Yesterday, ${formatClockTime(at, timeZone)}`;
  return formatCivilDate(day, { now });
}

/**
 * D13 full view: every open "Ask coach on WhatsApp" item (DS1). A row opens
 * the same ask drawer Home's ask rows open, with the client's name.
 */
export function AsksViewPage() {
  const { me } = useAuth();
  const timeZone =
    me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";

  const [params, setParams] = useSearchParams();
  const drawerAskId = params.get("ask");

  const [asks, setAsks] = useState<CoachAsk[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<{ reason: unknown } | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const loadedRef = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const answeredRef = useRef<string | null>(null);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    const quiet = opts?.quiet === true;
    if (!quiet) setError(null);
    const [open, clients] = await Promise.allSettled([
      stage1Api.listCoachAsks({ status: "open" }),
      loadClientNames(),
    ]);
    if (clients.status === "fulfilled") setNames(clients.value);
    if (open.status === "fulfilled") {
      loadedRef.current = true;
      setAsks(open.value.items);
      setRefreshError(false);
      setError(null);
      return;
    }
    if (loadedRef.current) {
      if (!quiet) setRefreshError(true);
      return;
    }
    setError({ reason: open.reason });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useVisiblePoll(() => void load({ quiet: true }));

  const rows = useMemo(() => (asks ? sortAsks(asks) : []), [asks]);
  const hasPain = rows.some(isPain);

  function nameFor(ask: CoachAsk): string {
    return names.get(ask.relationshipId) ?? "Client";
  }

  function openAsk(id: string) {
    // Replace, so Back (and the Home link) still return to Home.
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set("ask", id);
        return p;
      },
      { replace: true },
    );
  }

  const onAskChanged = useCallback(() => {
    const id = drawerAskId;
    answeredRef.current = id;
    if (id) setAsks((prev) => prev?.filter((a) => a.id !== id) ?? prev);
    void load({ quiet: true });
  }, [drawerAskId, load]);

  const closeDrawer = useCallback(() => {
    const id = drawerAskId;
    const answered = id != null && answeredRef.current === id;
    answeredRef.current = null;
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete("ask");
        return p;
      },
      { replace: true },
    );
    // Focus the row the trainer came from, or its neighbour once answered.
    const ids = rows.map((a) => a.id);
    const idx = id ? ids.indexOf(id) : -1;
    const candidates: string[] = [];
    if (id && !answered) candidates.push(id);
    if (idx >= 0) {
      candidates.push(...ids.slice(idx + 1), ...ids.slice(0, idx).reverse());
    }
    window.requestAnimationFrame(() => {
      for (const cid of candidates) {
        const el = document.querySelector<HTMLButtonElement>(
          `button[data-ask-row="${CSS.escape(cid)}"]`,
        );
        if (el) {
          el.focus();
          return;
        }
      }
      titleRef.current?.focus();
    });
  }, [drawerAskId, rows, setParams]);

  const loading = asks === null && !error;
  const empty = asks !== null && rows.length === 0;
  // Keep the name once the answered ask leaves the list under the drawer.
  const drawerNameRef = useRef<{ id: string; name: string } | null>(null);
  const drawerAsk = drawerAskId
    ? (asks ?? []).find((a) => a.id === drawerAskId)
    : undefined;
  if (drawerAsk && names.has(drawerAsk.relationshipId)) {
    drawerNameRef.current = { id: drawerAsk.id, name: nameFor(drawerAsk) };
  }
  const drawerName =
    drawerNameRef.current && drawerNameRef.current.id === drawerAskId
      ? drawerNameRef.current.name
      : drawerAsk
        ? nameFor(drawerAsk)
        : "";

  return (
    <HomeView
      testId="screen-home-asks"
      title="Asked you on WhatsApp"
      count={rows.length}
      countLabel={`${rows.length} open ${rows.length === 1 ? "question" : "questions"}`}
      sub={
        empty
          ? "Questions clients sent from the app."
          : "Questions clients sent from the app. Open one to reply on WhatsApp or mark it answered."
      }
      titleRef={titleRef}
    >
      {error ? (
        <ViewError
          title="Couldn't load asked-coach items"
          reason={error.reason}
          onRetry={() => void load()}
        />
      ) : null}

      {loading ? <ViewSkeleton label="Loading questions" /> : null}

      {empty ? (
        <ViewEmpty
          icon={<MessageCircle size={28} strokeWidth={1.75} aria-hidden />}
          title="No open questions"
        >
          When a client taps “Ask coach on WhatsApp”, the question shows here until you mark it
          answered.
        </ViewEmpty>
      ) : null}

      {asks !== null && rows.length > 0 ? (
        <>
          <div className="hv-card is-list">
            {refreshError ? <ViewStale what="questions" onRetry={() => void load()} /> : null}
            <ul className="hv-list" aria-label="Open questions">
              {rows.map((ask) => {
                const name = nameFor(ask);
                const line = askLine(ask);
                const topic = labelFor("coach_ask_topic", ask.topic);
                const when = askedWhen(ask.askedAt, timeZone);
                const open = ask.id === drawerAskId;
                return (
                  <li key={ask.id}>
                    <button
                      type="button"
                      className={`hv-row hv-row-ask${open ? " is-open" : ""}`}
                      data-ask-row={ask.id}
                      aria-haspopup="dialog"
                      aria-current={open ? "true" : undefined}
                      aria-label={`${name}. ${line}. ${topic}. ${when}. Open the ask.`}
                      onClick={() => openAsk(ask.id)}
                    >
                      <b>{name}</b>
                      <span data-part="what">
                        <AskLineText ask={ask} />
                      </span>
                      <span data-part="topic" className={isPain(ask) ? "is-critical" : undefined}>
                        {topic}
                      </span>
                      <span data-part="far">{when}</span>
                      <ChevronRight size={18} strokeWidth={1.75} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          {hasPain ? (
            <p className="hv-note">
              Pain questions are marked red and stay at the top until you answer them.
            </p>
          ) : null}
        </>
      ) : null}

      {drawerAskId ? (
        <CoachAskDrawer
          key={drawerAskId}
          askId={drawerAskId}
          clientName={drawerName}
          onClose={closeDrawer}
          onChanged={onAskChanged}
        />
      ) : null}
    </HomeView>
  );
}
