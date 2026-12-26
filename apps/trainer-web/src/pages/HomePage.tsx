import { userFacingMessage } from "@fitbud/api-client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  UserPlus,
  Wallet,
  ArrowUpRight,
  CircleCheck,
  ClipboardCheck,
  Info,
  ChevronRight,
  MessageCircle,
  OctagonAlert,
} from "lucide-react";
import {
  addDaysToLocalDate,
  formatCivilDate,
  formatLocalDate,
  formatRelative,
  labelFor,
} from "@fitbud/core";
import type { ClientDirectoryItem, CoachAsk } from "@fitbud/contracts";
import { useAuth } from "../auth/AuthProvider";
import { readHomeUpdates } from "../lib/homePrefs";
import { Button } from "../components/Button";
import { ExceptionDrawer } from "../components/ExceptionDrawer";
import { CoachAskDrawer } from "../components/CoachAskDrawer";
import { OverflowMenu } from "../components/OverflowMenu";
import { useOnlineStatus } from "../components/OfflineBanner";
import { StatusChip } from "../components/StatusChip";
import {
  ClientDayTracks,
  ReasonChips,
  SignalsHead,
} from "../components/day-marks/AttentionSignals";
import { DayMarkLegend } from "../components/day-marks/DayMarks";
import { useRecentDays } from "../components/day-marks/useRecentDays";
import { attentionReasons } from "../lib/attentionReasons";
import { ErrorState } from "../components/StatePanels";
import { apiClient } from "../lib/api";
import {
  issueLine,
  type AttentionGroup,
} from "../lib/attentionIssueLine";
import {
  formatOpenFor,
  leadItem,
  oldestOpenMinutes,
  openForSentence,
  severityRank,
} from "../lib/attentionRow";
import { quietSinceText } from "../lib/lastLogged";
import { createIdempotencyKey } from "../lib/idempotency";
import {
  isEditableTarget,
  isDeliberatePointerDown,
  useRowShortcutGuard,
} from "../hooks/useRowShortcutGuard";
import { useHomeSections } from "./home/useHomeSections";
import { clientToneClass } from "../lib/avatar";

const ATTENTION_CAP = 8;
const SECTION_CAP = 5;
/** All-clear next-due read is refreshed when older than this. */
const NEXT_DUE_STALE_MS = 5 * 60_000;

/** Clicks and Enter on a row's own buttons stay on that control (Z7-2). */
function isRowControlTarget(target: EventTarget | null): boolean {
  const el =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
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

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}

function avatarClass(name: string): string {
  return `home-av ${clientToneClass(name)}`;
}

function askItemLabel(ask: CoachAsk): string {
  return (
    ask.itemLabel?.trim() ||
    labelFor("coach_ask_item_type", ask.itemType) ||
    "an item"
  );
}

function askDateLabel(ask: CoachAsk): string | null {
  if (ask.itemDate) return formatCivilDate(ask.itemDate);
  return null;
}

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

function CountCard({
  label,
  count,
  href,
  pending,
  tone,
  icon,
}: {
  label: string;
  count: number;
  href: string;
  pending: boolean;
  tone: "crit" | "brand" | "warn" | "done";
  icon: ReactNode;
}) {
  const zero = !pending && count <= 0;
  const quiet = pending || zero;
  const body = (
    <>
      <span
        className={`ui-tile ${quiet ? "is-neutral" : `is-${tone}`}`}
      >
        {icon}
      </span>
      <span className="home-tile-copy">
        <span className="home-tile-num">{pending ? "—" : String(count)}</span>
        <span className="home-tile-lbl">{label}</span>
      </span>
      {zero ? (
        <span className="home-tile-zero">Nothing new</span>
      ) : pending ? null : (
        <ArrowUpRight
          className="home-tile-arrow"
          size={18}
          strokeWidth={1.75}
          aria-hidden
        />
      )}
    </>
  );
  // Zero and still-loading cards are not links and stay out of tab order (DS4).
  // A disabled button keeps the count readable for the existing count assertion.
  if (quiet) {
    return (
      <button
        type="button"
        className={`home-tile${zero ? " is-zero" : ""}`}
        disabled
      >
        {body}
      </button>
    );
  }
  return (
    <Link className="home-tile" to={href}>
      {body}
    </Link>
  );
}

/**
 * Placeholder for one Home section that has no rows yet: its own skeleton
 * while its request is out, or its own inline error with Try again.
 */
function SectionStatus({
  label,
  loading,
  error,
  onRetry,
}: {
  label: string;
  loading: boolean;
  error: string | undefined;
  onRetry?: () => void;
}) {
  if (loading) {
    return (
      <section
        className="home-card"
        aria-busy="true"
        aria-label={`Loading ${label}`}
      >
        <div className="home-card-h">
          <div className="home-skel home-skel-title" />
        </div>
        <div className="home-list">
          <div className="home-li">
            <div className="home-skel home-skel-av" />
            <div className="home-li-tx">
              <div className="home-skel home-skel-line" />
              <div className="home-skel home-skel-sub" />
            </div>
          </div>
        </div>
      </section>
    );
  }
  if (!error) return null;
  return (
    <p className="form-error" role="alert">
      {error}
      {onRetry ? (
        <>
          {" "}
          ·{" "}
          <button type="button" className="text-link" onClick={onRetry}>
            Try again
          </button>
        </>
      ) : null}
    </p>
  );
}

export function HomePage() {
  const { me } = useAuth();
  const showRecentChanges = readHomeUpdates(me?.userId ?? "anonymous");
  const online = useOnlineStatus();
  const timeZone =
    me?.timezone ??
    Intl.DateTimeFormat().resolvedOptions().timeZone ??
    "UTC";
  const todayLocal = formatLocalDate(new Date(), timeZone);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const drawerExceptionId = params.get("exception");
  const drawerAskId = params.get("ask");
  const clientPanelId = params.get("client");
  // HB1: closeDrawer reads this so a second close (Escape landing right after
  // a close, before the URL commits) never pushes an extra history entry.
  const drawerOpenRef = useRef(false);
  drawerOpenRef.current = Boolean(drawerExceptionId || drawerAskId);
  const showAllParam = params.get("all") === "1";

  const {
    groups,
    coachAsks,
    reengage,
    renewals,
    checkins,
    activity,
    gettingStarted,
    nameByRid,
    loading,
    sectionLoading,
    error,
    sectionErrors,
    refreshAll,
    refreshSection,
    mutateSection,
    holdException,
    releaseException,
    clearHold,
  } = useHomeSections({ timeZone });
  const [showAllAttention, setShowAllAttention] = useState(showAllParam);
  const [reviewedOpen, setReviewedOpen] = useState(false);
  // HM5: the selected "Needs attention" row is held by relationshipId (the
  // row key), not by index, so a poll or a re-sort keeps the same client
  // selected. null = nothing picked yet; the first row is selected implicitly.
  const [selectedRid, setSelectedRid] = useState<string | null>(null);
  // DR1 QA F2: bumped on every exception drawer open (see openException).
  const [drawerOpenSeq, setDrawerOpenSeq] = useState(0);
  const [toast, setToast] = useState<{
    message: string;
    undo?: () => void;
  } | null>(null);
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
  const undoTimer = useRef<number | null>(null);


  const openGroups = useMemo(() => {
    return groups
      .map((g) => ({
        group: g,
        primary: leadItem(g),
        openItems: g.items.filter(
          (i) => i.status === "detected" || i.status === "active",
        ),
      }))
      .filter((row) => row.primary && row.openItems.length > 0)
      .sort((a, b) => {
        const sev =
          severityRank(a.primary!.severity) - severityRank(b.primary!.severity);
        if (sev !== 0) return sev;
        const age = oldestOpenMinutes(b.group) - oldestOpenMinutes(a.group);
        if (age !== 0) return age;
        return a.group.traineeDisplayName.localeCompare(
          b.group.traineeDisplayName,
        );
      });
  }, [groups]);

  // RP-05 (W13-13): the client after the open panel's client in the Needs
  // attention order. Once that client leaves the list (all resolved), the
  // client that followed it stays next while it still waits; otherwise the
  // first other client waiting.
  const panelNextRef = useRef<{ from: string; id: string } | null>(null);
  const nextPanelClient = useMemo(() => {
    if (!clientPanelId) return null;
    const idx = openGroups.findIndex(
      (row) => row.group.relationshipId === clientPanelId,
    );
    let next: AttentionGroup | undefined;
    if (idx >= 0) {
      next = openGroups[idx + 1]?.group;
      panelNextRef.current = next
        ? { from: clientPanelId, id: next.relationshipId }
        : null;
    } else {
      const remembered =
        panelNextRef.current?.from === clientPanelId
          ? panelNextRef.current.id
          : null;
      next =
        openGroups.find((row) => row.group.relationshipId === remembered)
          ?.group ??
        openGroups.find((row) => row.group.relationshipId !== clientPanelId)
          ?.group;
    }
    return next
      ? { id: next.relationshipId, name: next.traineeDisplayName }
      : null;
  }, [clientPanelId, openGroups]);

  const reviewedGroups = useMemo(
    () =>
      groups
        .map((g) => ({
          group: g,
          items: g.items.filter((i) => i.status === "acknowledged"),
        }))
        .filter((g) => g.items.length > 0),
    [groups],
  );

  const visibleOpen = showAllAttention
    ? openGroups
    : openGroups.slice(0, ATTENTION_CAP);
  const visibleIds = visibleOpen.map((row) => row.group.relationshipId);
  const visibleKey = visibleIds.join("|");
  const recentDays = useRecentDays(visibleIds, groups);
  const trackDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysToLocalDate(todayLocal, i - 6)),
    [todayLocal],
  );
  // Index of the selected client in the current order (-1: none on screen).
  const focusIdx =
    selectedRid == null ? 0 : visibleIds.indexOf(selectedRid);
  const rowElAt = (idx: number) => {
    const rid = visibleIds[idx];
    return rid ? rowRefs.current.get(rid) : undefined;
  };

  function openException(id: string) {
    // DR1 QA F2: a quick reopen of the same item can land before the close
    // commits, so the drawer never remounts; the new token tells it this is
    // a fresh open.
    setDrawerOpenSeq((n) => n + 1);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("exception", id);
      next.delete("ask");
      return next;
    });
  }

  function openAsk(id: string) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("ask", id);
      next.delete("exception");
      return next;
    });
  }

  // D-W7-2: the panel lane reads ?client=. Row navigation closes a drawer.
  function openClientPanel(relationshipId: string) {
    // DR1 QA F2: same fresh-open token as openException (Review lands here too).
    setDrawerOpenSeq((n) => n + 1);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("client", relationshipId);
      next.delete("exception");
      next.delete("ask");
      return next;
    });
  }

  const closeDrawer = useCallback(() => {
    if (!drawerOpenRef.current) return;
    // Mark closed now: a second close before React re-renders is a no-op.
    drawerOpenRef.current = false;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("exception");
      next.delete("ask");
      return next;
    });
  }, [setParams]);

  const homeTitleRef = useRef<HTMLHeadingElement>(null);

  const closeDrawerWithFocus = useCallback(() => {
    noteDrawerClosed();
    closeDrawer();
    // Restored focus must not arm the a / n / o row shortcuts (HM4). With no
    // rows left, focus goes to the page title, not <body> (HM5 QA F2).
    focusWithoutArming(rowElAt(focusIdx) ?? homeTitleRef.current);
    // rowElAt reads the current visibleIds (visibleKey).
  }, [closeDrawer, focusIdx, visibleKey, focusWithoutArming, noteDrawerClosed]);

  // Ask drawer: remember whether the open ask was just answered so the close
  // handler can skip its (soon to be removed) row and pick a neighbour.
  const answeredAskIdRef = useRef<string | null>(null);

  const markAskChanged = useCallback(() => {
    answeredAskIdRef.current = drawerAskId;
    const id = drawerAskId;
    if (!id) {
      void refreshSection("asks");
      return;
    }
    // The drawer already saved the answer. Hide the row, then refetch asks only.
    void mutateSection(
      "asks",
      (prev) => prev.filter((ask) => ask.id !== id),
      () => Promise.resolve(),
    );
  }, [drawerAskId, mutateSection, refreshSection]);

  const closeAskDrawerWithFocus = useCallback(() => {
    const askId = drawerAskId;
    const answered = askId != null && answeredAskIdRef.current === askId;
    answeredAskIdRef.current = null;
    noteDrawerClosed();
    closeDrawer();
    const visibleIds = coachAsks.slice(0, SECTION_CAP).map((a) => a.id);
    const idx = askId ? visibleIds.indexOf(askId) : -1;
    const candidates: string[] = [];
    if (askId && !answered) candidates.push(askId);
    if (idx >= 0) {
      // Neighbours that stay on screen after a refresh.
      for (const id of [...visibleIds.slice(idx + 1), ...visibleIds.slice(0, idx).reverse()]) {
        candidates.push(id);
      }
    }
    for (const id of candidates) {
      const btn = document.querySelector<HTMLButtonElement>(
        `button[data-ask-answer="${CSS.escape(id)}"]`,
      );
      if (btn && !btn.disabled) {
        btn.focus();
        return;
      }
    }
    // Fallback: the page title (not a row, so stray typing cannot hit the
    // Home grid shortcuts).
    homeTitleRef.current?.focus();
  }, [closeDrawer, coachAsks, drawerAskId, noteDrawerClosed]);

  function showToast(message: string, undo?: () => void) {
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    setToast({ message, undo });
    undoTimer.current = window.setTimeout(() => setToast(null), 5000);
  }

  function acknowledgeFromOverflow(exceptionId: string) {
    const key = createIdempotencyKey();
    // Optimistic: delay POST 5s for Undo (TW-05). A poll inside that window
    // must not put the row back; the hold survives section refreshes.
    let cancelled = false;
    let commitTimer = 0;
    holdException(exceptionId);
    showToast("Noted, kept open", () => {
      cancelled = true;
      window.clearTimeout(commitTimer);
      setToast(null);
      releaseException(exceptionId);
      void refreshSection("attention");
    });
    commitTimer = window.setTimeout(() => {
      if (cancelled) return;
      void apiClient
        .acknowledgeException(exceptionId, { note: null }, key)
        .then(async () => {
          // Refresh while the hold is still in place so a poll that started
          // before the write cannot put the row back, then drop the hold.
          await refreshSection("attention");
          clearHold(exceptionId);
        })
        .catch(() => {
          releaseException(exceptionId);
          return refreshSection("attention");
        });
    }, 5000);
  }

  async function nudgeClient(relationshipId: string, exceptionId: string) {
    try {
      const detail = await apiClient.getException(exceptionId);
      const activityType =
        detail.sourceEntityType === "workout_assignment"
          ? "workout"
          : detail.sourceEntityType === "meal_assignment"
            ? "meal"
            : "checkin";
      await apiClient.nudgeActivity(relationshipId, {
        activityType,
        activityId: detail.sourceEntityId,
      });
      showToast("Reminder sent");
    } catch {
      showToast("Could not send the reminder right now");
    }
  }

  function onGridKey(ev: ReactKeyboardEvent<HTMLDivElement>) {
    const max = visibleOpen.length - 1;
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
      // Buttons keep their own Enter (Review opens the drawer). The row opens
      // that client's panel (Z7-2).
      if (isRowControlTarget(ev.target)) return;
      ev.preventDefault();
      const fromTarget = ridFromTarget(ev.target);
      const row = fromTarget
        ? visibleOpen.find((item) => item.group.relationshipId === fromTarget)
        : visibleOpen[focusIdx];
      if (row) openClientPanel(row.group.relationshipId);
    } else if (key === "a") {
      ev.preventDefault();
      if (!online) return;
      const row = visibleOpen[focusIdx];
      if (row?.primary) {
        void acknowledgeFromOverflow(row.primary.id);
      }
    } else if (key === "o") {
      ev.preventDefault();
      const row = visibleOpen[focusIdx];
      if (row) {
        window.location.assign(`/clients/${row.group.relationshipId}`);
      }
    } else if (key === "n") {
      ev.preventDefault();
      if (!online) return;
      const row = visibleOpen[focusIdx];
      if (row?.primary) {
        void nudgeClient(row.group.relationshipId, row.primary.id);
      }
    } else if (key === "escape" && drawerExceptionId) {
      noteDrawerClosed();
      closeDrawer();
      focusWithoutArming(rowElAt(focusIdx) ?? homeTitleRef.current);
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
    if (!target || typeof (target as Element).closest !== "function") {
      return null;
    }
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
    if (!rid) return;
    if (rid === selectedRidRef.current) return;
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
      focusedRidRef.current === rid &&
      (active == null || active === document.body);
    selectedRidRef.current = next;
    if (next != null) skipRowFocusRef.current = true;
    setSelectedRid(next);
    if (hadFocus) {
      focusedRidRef.current = next;
      focusWithoutArming(
        next != null ? rowRefs.current.get(next) : homeTitleRef.current,
      );
    }
    // Runs when the rendered row order changes; visibleKey encodes visibleIds.
  }, [visibleKey]);

  const attentionCount = openGroups.length;
  const checkinCount = checkins.length;
  const renewalCount = renewals.length;
  const firstNames = openGroups
    .slice(0, 2)
    .map((r) => r.group.traineeDisplayName.split(" ")[0])
    .filter(Boolean);
  // Z7-4 / frame 135: nothing in any "needs you" list. Getting started and
  // Noted, still open can still show below; a failed section never reads
  // as all clear.
  const listsLoading =
    sectionLoading.attention ||
    sectionLoading.asks ||
    sectionLoading.checkins ||
    sectionLoading.renewals ||
    sectionLoading.reengage;
  const allClear =
    !listsLoading &&
    !error &&
    Object.keys(sectionErrors).length === 0 &&
    openGroups.length === 0 &&
    coachAsks.length === 0 &&
    reengage.length === 0 &&
    renewals.length === 0 &&
    checkins.length === 0;
  const panelOpen = Boolean(drawerExceptionId || clientPanelId);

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
  }, [loadDirectory, todayLocal]);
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
    gettingStarted.length === 0;
  const nextDue = directory
    ? nextCheckinDue(directory.items, todayLocal, directory.complete)
    : null;

  // A failed attention request leaves the list unknown, so no summary text is
  // shown (like a page error); a failed other section with nothing needing
  // attention must not read as caught up either.
  const summaryUnknown =
    Boolean(error) ||
    Boolean(sectionErrors.attention) ||
    (attentionCount === 0 && Object.keys(sectionErrors).length > 0);
  const summary = summaryUnknown
    ? null
    : loading || (listsLoading && attentionCount === 0)
      ? "Loading your day…"
      : noClientsYet
        ? "Your clients will show up here."
      : allClear
        ? "Nobody needs you right now."
        : attentionCount === 0
        ? "You're all caught up. Nothing needs your attention right now."
        : `${attentionCount} client${attentionCount === 1 ? " needs" : "s need"} you.${
            firstNames.length ? ` ${firstNames.join(" and ")} first.` : ""
          }`;

  const reviewedSection = (
    reviewedGroups.length > 0 ? (
      <section className="home-card">
        <button
          type="button"
          className="home-collapsed"
          aria-expanded={reviewedOpen}
          onClick={() => setReviewedOpen((v) => !v)}
        >
          <span aria-hidden>{reviewedOpen ? "▾" : "▸"}</span>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
            Noted, still open
          </h2>
          <span className="home-count">{reviewedGroups.length}</span>
          <span className="muted" style={{ fontSize: 13 }}>
            {reviewedGroups.length} noted item
            {reviewedGroups.length === 1 ? "" : "s"} still open
          </span>
        </button>
        {reviewedOpen ? (
          <div className="home-list">
            {reviewedGroups.slice(0, SECTION_CAP).map(({ group, items }) => (
              <div key={group.relationshipId} className="home-li">
                <span className={avatarClass(group.traineeDisplayName)}>
                  {initials(group.traineeDisplayName)}
                </span>
                <div className="home-li-tx">
                  <b>{group.traineeDisplayName}</b>
                  <span>
                    Noted ·{" "}
                    {items[0]?.summary ||
                      labelFor("exception_type", items[0]!.type)}
                  </span>
                </div>
                <Button
                  variant="tinted"
                  className="button-sm"
                  disabled={!online}
                  onClick={() => items[0] && openException(items[0].id)}
                >
                  Resolve
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    ) : null
  );

  const gettingStartedSection = (
    gettingStarted.length > 0 ? (
      <section className="home-card" aria-labelledby="gs">
        <div className="home-card-h">
          <div className="home-card-ttl">
            <h2 id="gs">Getting started</h2>
            <span className="home-count">{gettingStarted.length}</span>
          </div>
        </div>
        <div className="home-list">
          {gettingStarted.map((row) => (
            <div key={row.id} className="home-li">
              <span className={avatarClass(row.name)}>
                {initials(row.name)}
              </span>
              <div className="home-li-tx">
                <b>{row.name}</b>
                <span>{row.subtitle}</span>
              </div>
              <StatusChip
                kind="lifecycle"
                value={
                  row.kind === "intake"
                    ? "onboarding_submitted"
                    : "invited"
                }
                label={
                  row.kind === "intake" ? "Awaiting review" : "Invited"
                }
              />
              {row.kind === "intake" && row.href ? (
                <Link className="button-tinted button-sm" to={row.href}>
                  Review intake
                </Link>
              ) : (
                <Button
                  variant="tinted"
                  className="button-sm"
                  disabled={!online}
                >
                  Resend invite
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>
    ) : null
  );

  return (
    <div
      className={`home-triage${allClear ? " is-all-clear" : ""}${panelOpen ? " has-panel" : ""}`}
      data-testid="screen-TW-04"
    >
      <header className="home-hdr">
        <div>
          <h1 className="home-title" ref={homeTitleRef} tabIndex={-1}>
            Today
          </h1>
          {summary ? <p className="home-summary">{summary}</p> : null}
        </div>
        <div className="home-tiles" role="group" aria-label="Open a full list">
          <CountCard
            label="Needs attention"
            count={attentionCount}
            href="/home/attention"
            pending={sectionLoading.attention || Boolean(error) || Boolean(sectionErrors.attention)}
            tone="crit"
            icon={<OctagonAlert size={20} strokeWidth={1.75} aria-hidden />}
          />
          <CountCard
            label="Check-ins to review"
            count={checkinCount}
            href="/checkins?tab=to-review"
            pending={sectionLoading.checkins || Boolean(error) || Boolean(sectionErrors.checkins)}
            tone="brand"
            icon={<ClipboardCheck size={20} strokeWidth={1.75} aria-hidden />}
          />
          <CountCard
            label="Renewals due"
            count={renewalCount}
            href="/home/renewals"
            pending={sectionLoading.renewals || Boolean(error) || Boolean(sectionErrors.renewals)}
            tone="warn"
            icon={<Wallet size={20} strokeWidth={1.75} aria-hidden />}
          />
          <CountCard
            label="Asked you"
            count={coachAsks.length}
            href="/home/asks"
            pending={sectionLoading.asks || Boolean(error) || Boolean(sectionErrors.asks)}
            tone="done"
            icon={<MessageCircle size={20} strokeWidth={1.75} aria-hidden />}
          />
        </div>
      </header>

      {error ? (
        <ErrorState
          kind={error.kind}
          message={userFacingMessage(error)}
          requestId={error.requestId}
          onRetry={() => void refreshAll()}
        />
      ) : null}

      {!error && loading ? (
        <div className="home-grid" aria-busy="true" aria-label="Loading">
          <div className="home-col">
            <section className="home-card dm-list">
              <div className="home-card-h">
                <div className="home-skel home-skel-title" />
              </div>
              <div className="home-rows">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="dm-row home-row home-skel-row">
                    <div className="dm-who">
                      <div className="home-skel home-skel-av" />
                      <div className="home-skel home-skel-line" />
                    </div>
                    <div data-part="tracks">
                      <ClientDayTracks item={undefined} dates={trackDates} status="loading" />
                    </div>
                    <div data-part="why" className="home-skel home-skel-chip" />
                  </div>
                ))}
              </div>
            </section>
          </div>
          <div className="home-col home-rail">
            <section className="home-card">
              <div className="home-card-h">
                <div className="home-skel home-skel-title" />
              </div>
              <div className="home-list">
                {[0, 1].map((i) => (
                  <div key={i} className="home-li">
                    <div className="home-skel home-skel-av" />
                    <div className="home-li-tx">
                      <div className="home-skel home-skel-line" />
                      <div className="home-skel home-skel-sub" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {noClientsYet ? (
        <section className="home-card home-first" aria-labelledby="first">
          <span className="home-first-icon" aria-hidden>
            <UserPlus size={26} strokeWidth={1.75} />
          </span>
          <div className="home-first-tx">
            <h2 id="first">Add your first client</h2>
            <p>
              Send them a link on WhatsApp or email. They join, fill the intake,
              and you take it from there.
            </p>
            <div className="home-first-acts">
              <Link className="button-primary" to="/clients/add">
                Add client
              </Link>
              <Link className="button-secondary" to="/templates">
                Look at the templates
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {allClear && !noClientsYet ? (
        <div className="home-col home-clear-col">
          <section className="home-card" aria-labelledby="na">
            <div className="home-card-h">
              <div className="home-card-ttl">
                <h2 id="na">Needs attention</h2>
              </div>
              <span className="home-count">0</span>
            </div>
            <div className="home-clear" role="status">
              <span className="home-clear-icon" aria-hidden>
                <CircleCheck size={24} strokeWidth={1.75} />
              </span>
              <h3 className="home-clear-ttl">All clear</h3>
              <p className="home-clear-copy">
                New items appear here as clients log or miss a log. Noted
                items that are still open stay in their own list.
              </p>
            </div>
          </section>

          <section className="home-card" aria-labelledby="ck-clear">
            <div className="home-card-h">
              <div className="home-card-ttl">
                <h2 id="ck-clear">Check-ins to review</h2>
              </div>
            </div>
            <p className="home-clear-line">
              No check-ins waiting.
              {nextDue
                ? ` Next due: ${nextDue.firstName} on ${formatCivilDate(nextDue.localDate)}.`
                : ""}
            </p>
          </section>

          {reviewedSection}

          {gettingStartedSection}
        </div>
      ) : null}

      {!error && !loading && !allClear ? (
      <div className="home-grid">
        <div className="home-col">
          {openGroups.length === 0 ? (
            <SectionStatus
              label="needs attention"
              loading={false}
              error={sectionErrors.attention}
              onRetry={() => void refreshSection("attention")}
            />
          ) : null}
          {openGroups.length > 0 ? (
            <section className="home-card dm-list" aria-labelledby="na">
              <div className="home-card-h">
                <div className="home-card-ttl">
                  <h2 id="na">Needs attention</h2>
                  <span className="home-count">{attentionCount}</span>
                </div>
                <span
                  className="home-sort"
                  title="Sorted by severity, then how long it's been open."
                >
                  <Info size={14} strokeWidth={1.75} aria-hidden />
                  Sorted by severity, then age
                </span>
              </div>
              {sectionErrors.attention ? (
                <p className="form-error" role="alert">
                  {sectionErrors.attention} ·{" "}
                  <button type="button" className="text-link" onClick={() => void refreshSection("attention")}>
                    Retry
                  </button>
                </p>
              ) : null}
              <SignalsHead dates={trackDates} today={todayLocal} />
              {recentDays.status === "failed" ? (
                <p className="home-marks-failed" role="status">
                  Couldn&apos;t load the last 7 days ·{" "}
                  <button type="button" className="text-link" onClick={recentDays.retry}>
                    Retry
                  </button>
                </p>
              ) : null}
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
                {visibleOpen.map((row, idx) => {
                  const { group, primary } = row;
                  if (!primary) return null;
                  const issue = issueLine(group, primary);
                  const age = formatOpenFor(oldestOpenMinutes(group));
                  const openFor = openForSentence(oldestOpenMinutes(group));
                  const quiet = quietSinceText(group.lastLoggedOn, todayLocal);
                  const issueText = quiet ? `${issue.text} · ${quiet}` : issue.text;
                  return (
                    <div
                      key={group.relationshipId}
                      className={`dm-row home-row${focusIdx === idx ? " is-focused" : ""}${clientPanelId === group.relationshipId ? " is-open" : ""}`}
                      role="row"
                      tabIndex={-1}
                      ref={(el) => {
                        if (el) rowRefs.current.set(group.relationshipId, el);
                        else rowRefs.current.delete(group.relationshipId);
                      }}
                      aria-label={`${group.traineeDisplayName}. ${primary.severity === "critical" ? "Critical" : "Attention"}. ${issueText}${issue.more ? `, plus ${issue.more} more` : ""}, ${openFor}. Press Enter to review.`}
                      onClick={(event) => {
                        if (event.button !== 0) return;
                        if (isRowControlTarget(event.target)) return;
                        openClientPanel(group.relationshipId);
                      }}
                    >
                      <div className="dm-who" role="gridcell">
                        <span className={avatarClass(group.traineeDisplayName)}>
                          {initials(group.traineeDisplayName)}
                        </span>
                        <span className="dm-who-tx">
                          <b>{group.traineeDisplayName}</b>
                          <span className="dm-who-sub">
                            <StatusChip kind="severity" value={primary.severity} />
                            <span className="dm-age" title={`Oldest item ${openFor}`}>
                              {age}
                            </span>
                          </span>
                        </span>
                      </div>
                      <div role="gridcell" data-part="tracks">
                        <ClientDayTracks
                          item={recentDays.byClient.get(group.relationshipId)}
                          dates={trackDates}
                          status={recentDays.status}
                        />
                      </div>
                      <div
                        role="gridcell"
                        data-part="why"
                        title={quiet ? `${issue.title} · ${quiet}` : issue.title}
                      >
                        <ReasonChips reasons={attentionReasons(group, todayLocal)} />
                      </div>
                      <div
                        role="gridcell"
                        data-part="end"
                        onKeyDown={stopRowControl}
                      >
                        <OverflowMenu
                          label={`More actions for ${group.traineeDisplayName}`}
                          items={[
                            {
                              id: "ack",
                              label: "Noted, keep open",
                              disabled: !online,
                              onSelect: () =>
                                void acknowledgeFromOverflow(primary.id),
                            },
                            {
                              id: "nudge",
                              label: "Remind",
                              disabled: !online,
                              onSelect: () =>
                                void nudgeClient(
                                  group.relationshipId,
                                  primary.id,
                                ),
                            },
                            {
                              id: "open",
                              label: "Open client",
                              onSelect: () =>
                                window.location.assign(
                                  `/clients/${group.relationshipId}`,
                                ),
                            },
                            {
                              id: "wa",
                              label: "WhatsApp",
                              onSelect: () => {
                                const digits = (
                                  group.clientWhatsappE164 ?? ""
                                ).replace(/\D/g, "");
                                if (!digits) {
                                  showToast("No WhatsApp number on file");
                                  return;
                                }
                                window.open(
                                  `https://wa.me/${digits}`,
                                  "_blank",
                                  "noopener,noreferrer",
                                );
                              },
                            },
                          ]}
                        />
                        <ChevronRight className="dm-chev" size={18} strokeWidth={1.75} aria-hidden />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="dm-foot">
                <DayMarkLegend />
                {openGroups.length > ATTENTION_CAP ? (
                  <span className="muted">
                    Showing {visibleOpen.length} of {openGroups.length}
                    {!showAllAttention ? (
                      <>
                        {" · "}
                        <button
                          type="button"
                          className="link"
                          onClick={() => setShowAllAttention(true)}
                        >
                          View all
                        </button>
                      </>
                    ) : null}
                  </span>
                ) : null}
              </div>
            </section>
          ) : null}

          {coachAsks.length === 0 ? (
            <SectionStatus
              label="asked-coach items"
              loading={sectionLoading.asks}
              error={sectionErrors.asks}
              onRetry={() => void refreshSection("asks")}
            />
          ) : null}
          {coachAsks.length > 0 ? (
            <section
              className="home-card"
              aria-labelledby="asks-heading"
              data-testid="screen-TW-32-section"
            >
              <div className="home-card-h">
                <div className="home-card-ttl">
                  <h2 id="asks-heading">Asked you on WhatsApp</h2>
                  <span className="home-count">{coachAsks.length}</span>
                </div>
              </div>
              <div className="home-list">
                {coachAsks.slice(0, SECTION_CAP).map((ask) => {
                  const name = nameByRid.get(ask.relationshipId) ?? "Client";
                  const item = askItemLabel(ask);
                  const date = askDateLabel(ask);
                  return (
                    <div
                      key={ask.id}
                      className="home-li home-li-ask is-target"
                      onClick={(event) => {
                        if (event.button !== 0) return;
                        if (isRowControlTarget(event.target)) return;
                        openAsk(ask.id);
                      }}
                    >
                      <span className={avatarClass(name)}>
                        {initials(name)}
                      </span>
                      <div className="home-li-tx">
                        <b>
                          <button
                            type="button"
                            className="home-li-name"
                            onClick={() => openAsk(ask.id)}
                          >
                            {name} asked about {item}
                            {date ? ` · ${date}` : ""}
                          </button>{" "}
                          <StatusChip
                            kind="ask"
                            value="open"
                            label={`Asked coach · ${formatRelative(ask.askedAt).replace(/ ago$/, "")}`}
                            className="home-ask-inline"
                          />
                        </b>
                        <span>
                          <span className="home-topic">
                            {labelFor("coach_ask_topic", ask.topic)}
                          </span>{" "}
                          · Opened WhatsApp from their log
                        </span>
                      </div>
                      <Button
                        variant="tinted"
                        className="button-sm"
                        disabled={!online}
                        data-ask-answer={ask.id}
                        onClick={() => openAsk(ask.id)}
                        onKeyDown={stopRowControl}
                      >
                        Mark answered
                      </Button>
                      <OverflowMenu
                        items={[
                          {
                            id: "open",
                            label: "Open item",
                            onSelect: () => openAsk(ask.id),
                          },
                        ]}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {reviewedSection}

          {gettingStartedSection}

          {reengage.length === 0 && sectionLoading.reengage ? (
            <SectionStatus label="re-engagement" loading error={undefined} />
          ) : null}
          {reengage.length > 0 ? (
            <section className="home-card" aria-labelledby="re">
              <div className="home-card-h">
                <div className="home-card-ttl">
                  <h2 id="re">Re-engage on WhatsApp</h2>
                  <span className="home-count">
                    {Math.min(reengage.length, SECTION_CAP)}
                  </span>
                </div>
              </div>
              <div className="home-list">
                {reengage.slice(0, SECTION_CAP).map((item) => (
                  <div key={item.relationshipId} className="home-li">
                    <span className={avatarClass(item.traineeDisplayName)}>
                      {initials(item.traineeDisplayName)}
                    </span>
                    <div className="home-li-tx">
                      <b>{item.traineeDisplayName}</b>
                      <span>No logs recently · reminders unanswered</span>
                    </div>
                    <a
                      className="button-secondary button-sm"
                      href={item.waMeUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() =>
                        showToast("Opened WhatsApp · today")
                      }
                    >
                      Open WhatsApp
                    </a>
                  </div>
                ))}
              </div>
              <div className="home-note">
                <Info size={14} strokeWidth={1.75} aria-hidden />
                Opens WhatsApp with a message written as you. You can edit it,
                and you press Send.
              </div>
            </section>
          ) : null}
        </div>

        <div className="home-col home-rail">
          {checkins.length === 0 ? (
            <SectionStatus
              label="check-ins"
              loading={sectionLoading.checkins}
              error={sectionErrors.checkins}
              onRetry={() => void refreshSection("checkins")}
            />
          ) : null}
          {checkins.length > 0 ? (
            <section className="home-card">
              <div className="home-card-h">
                <div className="home-card-ttl h3">
                  <h2>Check-ins to review</h2>
                  <span className="home-count">{checkinCount}</span>
                </div>
                <Link className="link" to="/checkins?tab=to-review" style={{ fontSize: 13 }}>
                  All
                </Link>
              </div>
              <div className="home-list">
                {checkins.slice(0, SECTION_CAP).map((row) => {
                  const name =
                    nameByRid.get(row.coachingRelationshipId) ?? "Client";
                  return (
                    <div
                      key={row.checkin.id}
                      className="home-li is-target"
                      onClick={(event) => {
                        if (event.button !== 0) return;
                        if (isRowControlTarget(event.target)) return;
                        navigate(
                          `/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}`,
                        );
                      }}
                    >
                      <span className={avatarClass(name)}>
                        {initials(name)}
                      </span>
                      <div className="home-li-tx">
                        <b>
                          <Link
                            className="home-li-name"
                            to={`/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}`}
                          >
                            {name}
                          </Link>
                        </b>
                        <span>
                          Submitted{" "}
                          {row.checkin.submittedAt
                            ? formatRelative(row.checkin.submittedAt)
                            : "recently"}
                        </span>
                      </div>
                      <Link
                        className="button-tinted button-sm"
                        to={`/clients/${row.coachingRelationshipId}/check-ins/${row.checkin.id}`}
                        onKeyDown={stopRowControl}
                      >
                        Review
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {renewals.length === 0 ? (
            <SectionStatus
              label="renewals"
              loading={sectionLoading.renewals}
              error={sectionErrors.renewals}
              onRetry={() => void refreshSection("renewals")}
            />
          ) : null}
          {renewals.length > 0 ? (
            <section className="home-card">
              <div className="home-card-h">
                <div className="home-card-ttl h3">
                  <h2>Renewals</h2>
                  <span className="home-count">{renewalCount}</span>
                </div>
              </div>
              <div className="home-list">
                {renewals.slice(0, SECTION_CAP).map((item) => {
                  const name =
                    nameByRid.get(item.coachingRelationshipId) ??
                    item.planName;
                  return (
                    <div
                      key={item.coachingRelationshipId}
                      className="home-li is-target"
                      onClick={(event) => {
                        if (event.button !== 0) return;
                        if (isRowControlTarget(event.target)) return;
                        navigate(
                          `/clients/${item.coachingRelationshipId}/settings#subscription`,
                        );
                      }}
                    >
                      <div className="home-li-tx">
                        <b>
                          <Link
                            className="home-li-name"
                            to={`/clients/${item.coachingRelationshipId}/settings#subscription`}
                          >
                            {name}
                          </Link>
                        </b>
                        <span>
                          {item.renewalState === "expired" ? "Ended" : "Due"}{" "}
                          {formatCivilDate(item.renewsOn)}
                        </span>
                      </div>
                      <StatusChip
                        kind="renewal"
                        value={item.renewalState}
                        label={labelFor("renewal_state", item.renewalState)}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="home-foot" style={{ padding: "10px 16px" }}>
                <span className="muted">Open settings to renew</span>
              </div>
            </section>
          ) : null}

          {showRecentChanges && activity.length === 0 && sectionLoading.activity ? (
            <SectionStatus label="recent changes" loading error={undefined} />
          ) : null}
          {showRecentChanges && activity.length > 0 ? (
            <section className="home-card">
              <div className="home-card-h">
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                  Recent changes
                </h2>
                <span className="muted" style={{ fontSize: 12 }}>
                  Client time
                </span>
              </div>
              <div className="home-feed">
                {activity.map((ev) => (
                  <div key={ev.id} className="home-ev">
                    <span className="home-ev-dot" />
                    <span>
                      <b>{ev.traineeDisplayName ?? "Client"}</b> {ev.summary}
                      <span className="home-ev-when">
                        {formatRelative(ev.occurredAt)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              <div className="home-foot" style={{ padding: "10px 16px" }}>
                <Link
                  to="/clients?updates=1"
                  data-testid="home-view-all-changes"
                  aria-label="View all clients with updates"
                >
                  View all
                </Link>
              </div>
            </section>
          ) : null}
        </div>
      </div>
      ) : null}

      {drawerExceptionId || clientPanelId ? (
        <ExceptionDrawer
          key={drawerExceptionId ?? `client:${clientPanelId}`}
          exceptionId={drawerExceptionId}
          relationshipId={clientPanelId}
          openSeq={drawerOpenSeq}
          onClose={closeDrawerWithFocus}
          onChanged={() => void refreshSection("attention")}
          nextClient={
            nextPanelClient
              ? {
                  name: nextPanelClient.name,
                  onOpen: () => openClientPanel(nextPanelClient.id),
                }
              : null
          }
        />
      ) : null}

      {drawerAskId ? (
        <CoachAskDrawer
          askId={drawerAskId}
          clientName={
            nameByRid.get(
              coachAsks.find((a) => a.id === drawerAskId)?.relationshipId ??
                "",
            ) ?? "Client"
          }
          onClose={closeAskDrawerWithFocus}
          onChanged={markAskChanged}
        />
      ) : null}

      {toast ? (
        <div className="home-toast" role="status">
          <span>{toast.message}</span>
          {toast.undo ? (
            <button type="button" onClick={toast.undo}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
