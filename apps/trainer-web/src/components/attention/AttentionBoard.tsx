import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  isDeliberatePointerDown,
  isEditableTarget,
  useRowShortcutGuard,
} from "../../hooks/useRowShortcutGuard";
import { issueLine, type AttentionGroup } from "../../lib/attentionIssueLine";
import { attentionReasons } from "../../lib/attentionReasons";
import { formatOpenFor, oldestOpenMinutes, openForSentence } from "../../lib/attentionRow";
import { quietSinceText } from "../../lib/lastLogged";
import {
  ClientDayTrack,
  DOMAIN_REASON,
  ReasonLine,
  SignalsHead,
} from "../day-marks/AttentionSignals";
import { DayDomainSwitch, useDayDomain } from "../day-marks/DayDomainSwitch";
import { DayMarkLegend, DayTrackSkeleton } from "../day-marks/DayMarks";
import { lastSevenDates } from "../day-marks/marks";
import { useRecentDays } from "../day-marks/useRecentDays";
import { OverflowMenu } from "../OverflowMenu";
import type { AttentionRow } from "./attentionRows";
import "./attention-board.css";

const SEVERITY_NAME = { critical: "Critical", attention: "Attention" } as const;

export type AttentionBoardHandle = {
  /** The panel closed: put the focus back on its row without arming the row shortcuts. */
  panelClosed: () => void;
  /** Something else closed: ignore the row shortcuts for a moment. */
  disarm: () => void;
};

type Props = {
  rows: AttentionRow[];
  /** The trainer's own date, for the day columns and "no logs" reasons. */
  today: string;
  /** Left of the Workouts / Nutrition switch: a title, or filters. */
  head: ReactNode;
  /** Under the head: a failed refresh. */
  notice?: ReactNode;
  /** Right of the legend. */
  foot?: ReactNode;
  /** In place of the rows when there are none. */
  empty?: ReactNode;
  loading?: boolean;
  /** How many placeholder rows stand in for the list. */
  loadingRows?: number;
  /** How many reasons a row names before "and 2 more". */
  reasons?: number;
  /** The client whose panel is open; that row stays marked. */
  openId: string | null;
  online: boolean;
  /** Takes the focus when no row is left to take it. */
  fallbackFocus: RefObject<HTMLElement | null>;
  onOpen: (relationshipId: string) => void;
  onNoted: (exceptionId: string) => void;
  onRemind: (relationshipId: string, exceptionId: string) => void;
  onSay: (message: string) => void;
  ref?: Ref<AttentionBoardHandle>;
};

/** Clicks and Enter on a row's own buttons stay on that control (Z7-2). */
function isRowControlTarget(target: EventTarget | null): boolean {
  const el =
    target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!el) return false;
  return Boolean(
    el.closest("button, a, input, textarea, select, [role='menu'], [role='menuitem']"),
  );
}

/**
 * Keep Enter/Space on a row's own control. Clicks are not stopped here: the
 * row's onClick already skips controls (isRowControlTarget), and stopping the
 * click would also hide it from the grid's touch-select handler (HM5).
 */
function stopRowControl(event: ReactKeyboardEvent): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.stopPropagation();
}

/**
 * The Needs attention list, on Home and as a page of its own (D-WEB-42): one row per
 * client with why, their last 7 days and how long it has been open. A click opens the
 * client's panel; ⋯ holds the rest.
 */
export function AttentionBoard({
  rows,
  today,
  head,
  notice,
  foot,
  empty,
  loading = false,
  loadingRows = 8,
  reasons = 2,
  openId,
  online,
  fallbackFocus,
  onOpen,
  onNoted,
  onRemind,
  onSay,
  ref,
}: Props) {
  const navigate = useNavigate();
  const [domain, setDomain] = useDayDomain();
  const visibleIds = rows.map((row) => row.group.relationshipId);
  const visibleKey = visibleIds.join("|");
  const recentDays = useRecentDays(visibleIds, rows);
  const dates = useMemo(() => lastSevenDates(today), [today]);

  // HM5: the selected row is held by relationshipId (the row key), not by index, so a
  // poll or a re-sort keeps the same client selected. null = nothing picked yet; the
  // first row is selected implicitly.
  const [selectedRid, setSelectedRid] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  // HM4 F1 / HM5: mirror of selectedRid, and a flag that tells the selection
  // effect not to move focus when the selection followed focus the trainer
  // already moved (or that the removal hand-off placed itself).
  const selectedRidRef = useRef<string | null>(null);
  const skipRowFocusRef = useRef(false);
  // HM5 R2-2: the row that holds DOM focus, and the row order last rendered,
  // so a removed focused row can hand focus to its neighbour.
  const focusedRidRef = useRef<string | null>(null);
  const prevVisibleIdsRef = useRef<string[]>([]);
  // HM5 R2-3: pointer type of the last pointerdown in the grid.
  const lastPointerTypeRef = useRef("");
  const {
    onGridFocus,
    onGridPointerDown,
    armFromKeyboard,
    noteDrawerClosed,
    focusWithoutArming,
    allowRowShortcut,
  } = useRowShortcutGuard();

  // Index of the selected client in the current order (-1: none on screen).
  const focusIdx = selectedRid == null ? 0 : visibleIds.indexOf(selectedRid);

  const panelClosed = useCallback(() => {
    noteDrawerClosed();
    const rid = visibleKey.split("|")[focusIdx];
    // Restored focus must not arm the a / n / o row shortcuts (HM4). With no
    // rows left, focus goes to the page title, not <body> (HM5 QA F2).
    focusWithoutArming((rid && rowRefs.current.get(rid)) || fallbackFocus.current);
  }, [fallbackFocus, focusIdx, focusWithoutArming, noteDrawerClosed, visibleKey]);
  useImperativeHandle(ref, () => ({ panelClosed, disarm: noteDrawerClosed }), [
    noteDrawerClosed,
    panelClosed,
  ]);

  function onGridKey(ev: ReactKeyboardEvent<HTMLDivElement>) {
    const max = rows.length - 1;
    if (max < 0) return;
    if (isEditableTarget(ev.target)) return;
    const key = ev.key.toLowerCase();
    // Arrow / Home / End are deliberate navigation and arm the row shortcuts;
    // j / k move too but don't arm them (they could be stray typing).
    if (ev.key.startsWith("Arrow") || key === "home" || key === "end") {
      armFromKeyboard();
    }
    if ((key === "a" || key === "n" || key === "o") && !allowRowShortcut(ev)) {
      return;
    }
    const cur = Math.max(0, focusIdx);
    if (key === "arrowdown" || key === "j") {
      ev.preventDefault();
      selectIdx(Math.min(max, cur + 1));
    } else if (key === "arrowup" || key === "k") {
      ev.preventDefault();
      selectIdx(Math.max(0, cur - 1));
    } else if (key === "home") {
      ev.preventDefault();
      selectIdx(0);
    } else if (key === "end") {
      ev.preventDefault();
      selectIdx(max);
    } else if (key === "enter") {
      // Buttons keep their own Enter. The row opens that client's panel (Z7-2).
      if (isRowControlTarget(ev.target)) return;
      ev.preventDefault();
      const rid = ridFromTarget(ev.target) ?? rows[focusIdx]?.group.relationshipId;
      if (rid) onOpen(rid);
    } else if (key === "a") {
      ev.preventDefault();
      const row = rows[focusIdx];
      if (online && row) onNoted(row.primary.id);
    } else if (key === "o") {
      ev.preventDefault();
      const row = rows[focusIdx];
      if (row) navigate(`/clients/${row.group.relationshipId}`);
    } else if (key === "n") {
      ev.preventDefault();
      const row = rows[focusIdx];
      if (online && row) onRemind(row.group.relationshipId, row.primary.id);
    }
  }

  /** Keyboard navigation: select the row at idx; the effect focuses it. */
  function selectIdx(idx: number) {
    const rid = visibleIds[idx];
    if (!rid) return;
    selectedRidRef.current = rid;
    setSelectedRid(rid);
  }

  function ridFromTarget(target: EventTarget | null): string | null {
    if (!target || typeof (target as Element).closest !== "function") return null;
    const rowEl = (target as Element).closest('[role="row"]');
    if (!rowEl) return null;
    for (const [rid, el] of rowRefs.current) {
      if (el === rowEl) return visibleIds.includes(rid) ? rid : null;
    }
    return null;
  }

  // HM4 F1: when focus (click, Tab, Shift+Tab) lands inside a row, that row
  // becomes the selected one, so a / n / o act on the row that has focus.
  function selectRowFromTarget(target: EventTarget | null) {
    const rid = ridFromTarget(target);
    if (!rid || rid === selectedRidRef.current) return;
    selectedRidRef.current = rid;
    skipRowFocusRef.current = true;
    setSelectedRid(rid);
  }

  function onGridFocusIn(ev: ReactFocusEvent<HTMLDivElement>) {
    focusedRidRef.current = ridFromTarget(ev.target);
    selectRowFromTarget(ev.target);
    onGridFocus();
  }

  function onGridFocusOut(ev: ReactFocusEvent<HTMLDivElement>) {
    const next = ev.relatedTarget as Node | null;
    if (next ? !ev.currentTarget.contains(next) : ev.target.isConnected) {
      // Focus left the grid (a removed row keeps its id for the hand-off).
      focusedRidRef.current = null;
    }
  }

  // HM5 R2-3: only a primary-button mouse / pen press selects and arms on
  // pointerdown. Right / middle clicks and touches (which may start a scroll)
  // don't; a touch tap selects and arms when it ends as a click.
  function onGridPointerDownIn(ev: ReactPointerEvent<HTMLDivElement>) {
    lastPointerTypeRef.current = ev.pointerType;
    if (!isDeliberatePointerDown(ev)) return;
    selectRowFromTarget(ev.target);
    onGridPointerDown();
  }

  function onGridClickIn(ev: ReactMouseEvent<HTMLDivElement>) {
    if (ev.button !== 0 || ev.detail === 0) return; // keyboard-made clicks
    const native = ev.nativeEvent as MouseEvent & { pointerType?: string };
    const pointerType = native.pointerType || lastPointerTypeRef.current;
    if (pointerType !== "touch") return;
    selectRowFromTarget(ev.target);
    onGridPointerDown();
  }

  useEffect(() => {
    selectedRidRef.current = selectedRid;
    if (skipRowFocusRef.current) {
      // Focus is already inside this row (maybe on its button); keep it there.
      skipRowFocusRef.current = false;
      return;
    }
    if (selectedRid) rowRefs.current.get(selectedRid)?.focus();
  }, [selectedRid]);

  // HM5 R2-2: when the selected client leaves the list (acknowledged, resolved
  // or pushed past the cap), select the next row, or the previous one if it
  // was last. If it held focus, focus follows (unarmed); with no rows left,
  // focus goes to the page title. Reorders and insertions change nothing here.
  useLayoutEffect(() => {
    const prev = prevVisibleIdsRef.current;
    prevVisibleIdsRef.current = visibleIds;
    const rid = selectedRidRef.current;
    if (rid == null || visibleIds.includes(rid)) return;
    const at = prev.indexOf(rid);
    let next: string | null = null;
    if (at >= 0) {
      next =
        prev.slice(at + 1).find((id) => visibleIds.includes(id)) ??
        [...prev.slice(0, at)].reverse().find((id) => visibleIds.includes(id)) ??
        null;
    }
    if (next == null && visibleIds.length > 0) {
      next = visibleIds[Math.min(Math.max(at, 0), visibleIds.length - 1)]!;
    }
    const active = document.activeElement;
    const hadFocus =
      focusedRidRef.current === rid && (active == null || active === document.body);
    selectedRidRef.current = next;
    if (next != null) skipRowFocusRef.current = true;
    setSelectedRid(next);
    if (hadFocus) {
      focusedRidRef.current = next;
      focusWithoutArming(next != null ? rowRefs.current.get(next) : fallbackFocus.current);
    }
    // Runs when the rendered row order changes; visibleKey encodes visibleIds.
  }, [visibleKey]);

  const first = rows[0]?.primary.severity;
  // The rows come sorted by severity. They stay in one flat list, so a client who turns
  // critical moves up without losing the focus, and the name of the next group stands
  // above its first row.
  const nextGroup = rows.findIndex((row) => row.primary.severity !== first);
  const waiting = loading && rows.length === 0;

  function renderRow({ group, primary }: AttentionRow) {
    const rid = group.relationshipId;
    const name = group.traineeDisplayName;
    const issue = issueLine(group, primary);
    const minutes = oldestOpenMinutes(group);
    const quiet = quietSinceText(group.lastLoggedOn, today);
    const said = quiet ? `${issue.text} · ${quiet}` : issue.text;
    return (
      <div
        key={rid}
        className={`dm-row home-row${visibleIds[focusIdx] === rid ? " is-focused" : ""}${openId === rid ? " is-open" : ""}`}
        role="row"
        tabIndex={-1}
        aria-current={openId === rid ? "true" : undefined}
        ref={(el) => {
          if (el) rowRefs.current.set(rid, el);
          else rowRefs.current.delete(rid);
        }}
        aria-label={`${name}. ${SEVERITY_NAME[primary.severity]}. ${said}${issue.more ? `, plus ${issue.more} more` : ""}, ${openForSentence(minutes)}. Press Enter to review.`}
        onClick={(event) => {
          if (event.button !== 0 || isRowControlTarget(event.target)) return;
          onOpen(rid);
        }}
      >
        <div className="dm-who" role="gridcell">
          <b>{name}</b>
          <ReasonLine
            reasons={attentionReasons(group, today, DOMAIN_REASON[domain])}
            max={reasons}
          />
        </div>
        <div role="gridcell" data-part="tracks">
          <ClientDayTrack
            domain={domain}
            item={recentDays.byClient.get(rid)}
            dates={dates}
            status={recentDays.status}
          />
        </div>
        <div role="gridcell" data-part="age" title={`Oldest item ${openForSentence(minutes)}`}>
          {formatOpenFor(minutes)}
        </div>
        <div role="gridcell" data-part="end" onKeyDown={stopRowControl}>
          <OverflowMenu label={`More actions for ${name}`} items={rowActions(group, primary.id)} />
        </div>
      </div>
    );
  }

  function rowActions(group: AttentionGroup, exceptionId: string) {
    return [
      {
        id: "ack",
        label: "Noted, keep open",
        disabled: !online,
        onSelect: () => onNoted(exceptionId),
      },
      {
        id: "nudge",
        label: "Remind",
        disabled: !online,
        onSelect: () => onRemind(group.relationshipId, exceptionId),
      },
      {
        id: "open",
        label: "Open client",
        onSelect: () => navigate(`/clients/${group.relationshipId}`),
      },
      {
        id: "wa",
        label: "WhatsApp",
        onSelect: () => {
          const digits = (group.clientWhatsappE164 ?? "").replace(/\D/g, "");
          if (!digits) {
            onSay("No WhatsApp number on file");
            return;
          }
          window.open(`https://wa.me/${digits}`, "_blank", "noopener,noreferrer");
        },
      },
    ];
  }

  return (
    <section className="ab dm-list" aria-busy={waiting || undefined} data-tour="attention">
      <div className="ab-h">
        {head}
        {rows.length > 0 || waiting ? (
          <DayDomainSwitch value={domain} onChange={setDomain} />
        ) : null}
      </div>
      {notice}
      {recentDays.status === "failed" && rows.length > 0 ? (
        <p className="ab-note" role="status">
          Couldn&apos;t load the last 7 days ·{" "}
          <button type="button" className="text-link" onClick={recentDays.retry}>
            Retry
          </button>
        </p>
      ) : null}

      {waiting ? (
        <div role="status">
          <span className="sr-only">Loading needs attention</span>
          <SignalsHead dates={dates} today={today} />
          <div className="home-rows" aria-hidden>
            {Array.from({ length: loadingRows }, (_, i) => (
              <div key={i} className="dm-row home-row is-skel">
                <div className="dm-who">
                  <span className="ui-skel" />
                  <span className="ui-skel" />
                </div>
                <div data-part="tracks">
                  <DayTrackSkeleton />
                </div>
                <div data-part="age">
                  <span className="ui-skel" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {rows.length > 0 && first ? (
        <>
          <SignalsHead
            dates={dates}
            today={today}
            lead={
              <>
                <b className={`is-${first}`}>{SEVERITY_NAME[first]}</b>, most urgent first
              </>
            }
          />
          <div
            className="home-rows"
            role="grid"
            aria-label="Needs attention"
            tabIndex={0}
            onKeyDown={onGridKey}
            onFocus={onGridFocusIn}
            onBlur={onGridFocusOut}
            onPointerDown={onGridPointerDownIn}
            onClick={onGridClickIn}
          >
            {rows.flatMap((row, i) =>
              i === nextGroup
                ? [
                    <p key="next-group" className="ab-sev" aria-hidden>
                      {SEVERITY_NAME[row.primary.severity]}
                    </p>,
                    renderRow(row),
                  ]
                : [renderRow(row)],
            )}
          </div>
          <div className="dm-foot">
            <DayMarkLegend domain={domain} />
            {foot}
          </div>
        </>
      ) : null}

      {!waiting && rows.length === 0 ? empty : null}
    </section>
  );
}
