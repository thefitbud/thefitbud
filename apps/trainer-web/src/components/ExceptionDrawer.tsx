import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Dumbbell,
  Eye,
  Inbox,
  Info,
  Lock,
  MessageCircle,
  Moon,
  StickyNote,
  Utensils,
} from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import {
  DEFAULT_QUIET_HOURS_END,
  formatCivilDate,
  formatClockTime,
  formatInstant,
  formatLocalDate,
  labelFor,
} from "@fitbud/core";
import type {
  Exception,
  ExceptionClosedReason,
  ExceptionDetail,
  WorkspaceHeader,
} from "@fitbud/contracts";
import { apiClient } from "../lib/api";
import { refreshNavBadges } from "../lib/navBadges";
import { createIdempotencyKey } from "../lib/idempotency";
import { stage1Api } from "../lib/stage1-api";
import { whatsappHref as buildWhatsappHref } from "../lib/whatsapp";
import { Button } from "./Button";
import { ErrorState } from "./ui";
import { usePanelBeside } from "./ui/SidePanel";
import { useLeave } from "./ui/useDialog";
import { NoteComposer } from "./NoteComposer";
import { useOnlineStatus } from "./OfflineBanner";
import { resolveTraineeTimezone } from "../lib/trainee-timezone";
import {
  compactHeadline,
  RemindersDrawer,
} from "./workspace/ResponsivenessPanel";
import { BulkPanel } from "./side-panel/BulkPanel";
import { compatibleIds } from "./side-panel/bulkModel";
import { PanelLoading, PanelTitleLoading } from "./side-panel/PanelLoading";
import { PanelHeader, PanelPager, type PanelNav } from "./side-panel/PanelHeader";
import { PanelWeek } from "./side-panel/PanelWeek";
import { ResolveForm } from "./side-panel/ResolveForm";
import {
  clientTimeLabel,
  nudgeHintTone,
  nudgeLimitNotice,
  quietHoursNotice,
  resolveLockHelper,
} from "./side-panel/nudgeNotices";
import {
  allDoneSummary,
  buildPanelList,
  headerMeta,
  itemAgeLine,
  itemTitle,
  moreOpenText,
  sourceFromDetails,
  sourceOrigin,
  type ItemSource,
  type PanelList,
} from "./side-panel/panelModel";
import "./side-panel/side-panel.css";

type OutcomeId = "talked" | "plan_adjusted" | "no_action";


/**
 * Resolve outcomes (D-W13-21): "Talked to {first}" uses the client's first
 * name; only without a name does it read "Talked to the client".
 */
export function outcomeOptions(
  firstName: string | null | undefined,
): readonly { id: OutcomeId; label: string }[] {
  const who = firstName?.trim() || "the client";
  return [
    { id: "talked", label: `Talked to ${who}` },
    { id: "plan_adjusted", label: "Plan adjusted" },
    { id: "no_action", label: "No action needed" },
  ];
}

/** Undo window after Resolve before the POST commits (frame 02). */
const RESOLVE_UNDO_MS = 5000;

const VIEWER_TZ =
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * Close-path label for a resolved exception.
 * Locked frames only: trainer/null → "Resolved by you" (02/132);
 * coaching_ended → "Closed when coaching ended" (41).
 * Firoz product lock (28 Oct 2026): trainers resolve every exception.
 */
export function resolvedCloseLabel(
  closedReason: ExceptionClosedReason | null,
): string {
  if (closedReason === "coaching_ended") {
    return "Closed when coaching ended";
  }
  // trainer | null → trainer path
  return "Resolved by you";
}

export function outcomeChipLabel(
  outcomeId: string | null | undefined,
  firstName?: string | null,
): string | null {
  if (!outcomeId) return null;
  const chip = outcomeOptions(firstName).find((o) => o.id === outcomeId);
  if (chip) return chip.label;
  const fromCore = labelFor("resolve_outcome", outcomeId);
  return fromCore && fromCore !== outcomeId ? fromCore : null;
}

/** Weekday + civil day + clock, e.g. "Sat 17 Oct, 10:05 am" (frames 02 / 132). */
export function formatTimelineDateTime(
  iso: string,
  timeZone: string = VIEWER_TZ,
): string {
  const civil = formatCivilDate(formatLocalDate(new Date(iso), timeZone));
  const clock = formatClockTime(iso, timeZone);
  return clock ? `${civil}, ${clock}` : civil;
}

/**
 * "at 10:05 am" for today (in the viewer's zone), else
 * "on Tue 24 Nov at 10:05 am" (RP-02 / RP-04 state lines).
 */
export function atTimeLabel(
  iso: string,
  timeZone: string = VIEWER_TZ,
  now: Date = new Date(),
): string {
  const day = formatLocalDate(new Date(iso), timeZone);
  const clock = formatClockTime(iso, timeZone);
  if (day === formatLocalDate(now, timeZone)) {
    return clock ? `at ${clock}` : "today";
  }
  const civil = formatCivilDate(day);
  return clock ? `on ${civil} at ${clock}` : `on ${civil}`;
}

/**
 * Trainer resolve line (RP-04): "Resolved by you at 10:05 am · Talked to
 * Rohan"; the outcome is left out when none was chosen or it is unknown.
 */
export function trainerResolveBannerText(opts: {
  resolvedAt: string;
  outcomeLabel: string | null;
  timeZone?: string;
  now?: Date;
}): string {
  const parts = [
    `Resolved by you ${atTimeLabel(opts.resolvedAt, opts.timeZone ?? VIEWER_TZ, opts.now)}`,
  ];
  if (opts.outcomeLabel) parts.push(opts.outcomeLabel);
  return parts.join(" · ");
}

/** RP-02 state line: "Noted by you at 9:52 am · still open". */
export function notedStateText(
  acknowledgedAt: string,
  timeZone: string = VIEWER_TZ,
  now?: Date,
): string {
  return `Noted by you ${atTimeLabel(acknowledgedAt, timeZone, now)} · still open`;
}

/**
 * Trainer resolve timeline line (frames 02 / 132):
 * "Resolved by you · {outcome} · {weekday date, time}" when outcome is known.
 */
export function trainerResolveTimelineText(opts: {
  resolvedAt: string;
  outcomeLabel: string | null;
  timeZone?: string;
}): string {
  const when = formatTimelineDateTime(
    opts.resolvedAt,
    opts.timeZone ?? VIEWER_TZ,
  );
  const parts = ["Resolved by you"];
  if (opts.outcomeLabel) parts.push(opts.outcomeLabel);
  parts.push(when);
  return parts.join(" · ");
}

function isTrainerClose(
  closedReason: ExceptionClosedReason | null,
): boolean {
  // coaching_ended is the only non-trainer close with a locked frame.
  return closedReason !== "coaching_ended";
}

function detailString(
  details: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  if (!details) return null;
  const value = details[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function windowEndIso(
  details: Record<string, unknown> | null | undefined,
): string | null {
  return (
    detailString(details, "windowEnd") ??
    detailString(details, "windowEndsAt")
  );
}

function loggedLine(detail: ExceptionDetail): string {
  const details = detail.details;
  if (detail.type === "skipped_meal" || detail.type === "skipped_workout") {
    return "Logged: Skipped";
  }
  if (detail.type === "meal_deviation") {
    const kind = detailString(details, "deviationKind");
    return kind
      ? `Logged: Changed · ${labelFor("meal_deviation_kind", kind)}`
      : "Logged: Changed";
  }
  if (
    detail.type === "meal_logged_later" ||
    details?.loggedLater === true
  ) {
    return "Logged: Logged later";
  }
  const loggedAt = detailString(details, "loggedAt");
  if (loggedAt) {
    return `Logged: ${formatInstant(loggedAt, VIEWER_TZ)}`;
  }
  return "Logged: nothing yet";
}

/** Logged row value of the source card (frame 02: "Nothing logged"). */
function loggedValue(detail: ExceptionDetail): string {
  const line = loggedLine(detail).replace(/^Logged: /, "");
  return line === "nothing yet" ? "Nothing logged" : line;
}

function reasonHeading(
  detail: ExceptionDetail,
  plannedTitle: string | null,
  sourceLocalDate: string | null,
): string {
  return itemTitle(detail, { name: plannedTitle, localDate: sourceLocalDate });
}

/**
 * Meal or workout name and day for items whose details do not carry them
 * (seeded and older items): read from the source assignment so Resolve
 * several… rows can be told apart (W13-13). Failures leave the row as is.
 */
async function loadItemSources(
  items: readonly Exception[],
  known: Readonly<Record<string, ItemSource>>,
): Promise<Record<string, ItemSource>> {
  const out: Record<string, ItemSource> = {};
  await Promise.all(
    items.map(async (item) => {
      const own = sourceFromDetails(item);
      if ((own.name && own.localDate) || known[item.id]) return;
      try {
        if (item.sourceEntityType === "meal_assignment") {
          const meal = await apiClient.getMealAssignment(item.sourceEntityId);
          out[item.id] = { name: meal.mealName, localDate: meal.localDate };
        } else if (item.sourceEntityType === "workout_assignment") {
          const w = await apiClient.getWorkoutAssignment(item.sourceEntityId);
          out[item.id] = { name: w.workoutDayName, localDate: w.localDate };
        }
      } catch {
        /* optional: the row keeps the title its own details give */
      }
    }),
  );
  return out;
}

/**
 * Window row of the source card (frame 02). Workouts have a whole-day window
 * (it closes at midnight), so "Due by 12:00 am" read as wrong: show the end
 * of the planned day. Meals and check-ins keep their real due time.
 */
export function windowLine(
  detail: Pick<ExceptionDetail, "sourceEntityType" | "details">,
  dueIso: string | null,
): string {
  const localDate = detailString(detail.details, "localDate");
  const day = localDate ? formatCivilDate(localDate) : null;
  if (detail.sourceEntityType === "workout_assignment" && day) {
    return `Due by end of ${day}`;
  }
  if (!dueIso) return day ? `Due ${day}` : "No due time";
  const clock = formatClockTime(dueIso, VIEWER_TZ);
  if (clock === "12:00 am" && day) return `Due by end of ${day}`;
  // The window can end after midnight (a late meal plus its confirmation
  // hours): name the day of the due moment, in the same zone as the clock.
  const dueDay = formatCivilDate(formatLocalDate(new Date(dueIso), VIEWER_TZ));
  return `Due by ${clock} ${dueDay}`;
}

/** Planned row of the source card, e.g. "Lower body A · 5 exercises · 16 sets". */
function plannedValue(
  detail: ExceptionDetail,
  plannedTitle: string | null,
  plannedLine: string | null,
): string {
  const title =
    plannedTitle ??
    detailString(detail.details, "mealName") ??
    labelFor("exception_type", detail.type);
  return plannedLine ? `${title} · ${plannedLine}` : title;
}

function SourceGlyph({ type }: { type: ExceptionDetail["sourceEntityType"] }) {
  const props = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const;
  if (type === "workout_assignment") return <Dumbbell {...props} />;
  if (type === "meal_assignment") return <Utensils {...props} />;
  return <ClipboardCheck {...props} />;
}

type PendingResolve = {
  id: string;
  gen: number;
  needsAck: boolean;
  note: string | null;
  /** Null: resolved without an outcome (optional, D-W14-43). */
  outcome: OutcomeId | null;
};

/** Keys the panel shortcuts ignore while the trainer types. */
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
      (el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        el.isContentEditable),
  );
}

/** Notes typed for an item but not saved: opening another item must not lose them. */
const unsentNotes = new Map<string, string>();

/**
 * Home side panel v3 (Z7-5, frames 02 / 193).
 *
 * List mode (D-W7-2): with `?client=<relationshipId>` in the URL (or a
 * `relationshipId` prop) the panel lists only that client's open exceptions,
 * newest first, at most 10 plus "n more"; arrows and ←/→ step through them
 * and `exceptionId` (`&exception=<id>`) preselects one. Without a client the
 * panel shows the one item it was opened for.
 */
export function ExceptionDrawer({
  exceptionId,
  relationshipId,
  openSeq,
  knownClientName = null,
  nextClient = null,
  onClose,
  onChanged,
}: {
  /** Item to show first (`&exception=<id>`); optional in list mode. */
  exceptionId?: string | null;
  /** Client whose open items the panel walks (D-W7-2 `?client=`). */
  relationshipId?: string | null;
  /**
   * Bumped by the parent on every open, including a quick reopen of the same
   * item before the previous close has committed (DR1 QA F2).
   */
  openSeq?: number;
  /** The name the opener already shows, so the panel never waits for it. */
  knownClientName?: string | null;
  /**
   * RP-05: the next client waiting on Home. "Next client: {name}" shows on
   * the all-done summary only, and only when one is queued.
   */
  nextClient?: { name: string; onOpen: () => void } | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const clientParam = searchParams.get("client");
  const listRid = relationshipId ?? clientParam ?? null;

  const listRidRef = useRef(listRid);
  listRidRef.current = listRid;
  /**
   * Control to focus once the next render has it (Resolve → Undo, Undo →
   * Resolve, commit → Next item / Close), so focus never drops to <body>.
   */
  const pendingFocusRef = useRef<
    "undo" | "resolve" | "noted" | "after-commit" | null
  >(null);
  /** Item as it was before an optimistic Resolve, restored by Undo. */
  const preResolveDetailRef = useRef<ExceptionDetail | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(
    exceptionId ?? null,
  );
  const [list, setList] = useState<PanelList | null>(null);
  const [resolvedIds, setResolvedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const resolvedIdsRef = useRef(resolvedIds);
  resolvedIdsRef.current = resolvedIds;
  const listRef = useRef(list);
  listRef.current = list;
  /** Outcome chosen per item in this panel session (DTO does not return it). */
  const [sessionOutcomes, setSessionOutcomes] = useState<
    Readonly<Record<string, OutcomeId>>
  >({});
  const [detail, setDetail] = useState<ExceptionDetail | null>(null);
  /** The API said the item is gone (404 / EXCEPTION_NOT_FOUND): frame 133. */
  const [gone, setGone] = useState(false);
  /** A write came back RELATIONSHIP_ENDED: the panel turns read-only. */
  const [endedByApi, setEndedByApi] = useState(false);
  /** A write came back INVALID_TRANSITION: someone else already changed it. */
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  /** Null until the client header answered: the panel shows no stand-in name. */
  const [knownName, setKnownName] = useState<string | null>(knownClientName);
  const clientName = knownName ?? "Client";
  const [clientHeader, setClientHeader] = useState<WorkspaceHeader | null>(
    null,
  );
  const [clientWhatsappE164, setClientWhatsappE164] = useState<string | null>(
    null,
  );
  const [plannedTitle, setPlannedTitle] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  /** Nothing preselected: the outcome is optional (D-W14-43). */
  const [outcome, setOutcome] = useState<OutcomeId | null>(null);
  const [showResolveForm, setShowResolveForm] = useState(false);
  /** Add note (Z14-26 composer) open in place of the item body. */
  const [noteOpen, setNoteOpen] = useState(false);
  const noteOpenRef = useRef(false);
  noteOpenRef.current = noteOpen;
  const closeNoteRef = useRef<() => void>(() => undefined);
  /** "Saved privately" / "Shared with Rohan" after Add note. */
  const [noteSavedText, setNoteSavedText] = useState<string | null>(null);
  /** RP-05 all-done summary (every listed item resolved or noted). */
  const [summaryOpen, setSummaryOpen] = useState(false);
  /** Meal/workout name and day per item, for titles (W13-13). */
  const [itemSources, setItemSources] = useState<
    Readonly<Record<string, ItemSource>>
  >({});
  const [sourceLocalDate, setSourceLocalDate] = useState<string | null>(null);
  /** Z7-8: the panel lists the client's items with checkboxes (DS2). */
  const [bulkMode, setBulkMode] = useState(false);
  const bulkModeRef = useRef(false);
  bulkModeRef.current = bulkMode;
  /** Bulk confirm dialog takes Escape first (true when it handled it). */
  const bulkEscapeRef = useRef<(() => boolean) | null>(null);
  /** Reloading the client's items after a bulk write failed. */
  const [listRefreshFailed, setListRefreshFailed] = useState(false);
  /** True while Resolve is optimistic and Undo can cancel before POST. */
  const [resolveUndoPending, setResolveUndoPending] = useState(false);
  const [reminderLine, setReminderLine] = useState<string | null>(null);
  const [nudgeHint, setNudgeHint] = useState<string | null>(null);
  /** Reminders drawer opened from the Signals line (frame 181). */
  const [remindersOpen, setRemindersOpen] = useState(false);
  const remindersOpenRef = useRef(false);
  /** The page beside the panel stays usable (D-WEB-41); on a phone the panel is the page. */
  const beside = usePanelBeside();
  const besideRef = useRef(beside);
  besideRef.current = beside;
  const detailsLinkRef = useRef<HTMLButtonElement>(null);
  const [nudgeBlockedUntil, setNudgeBlockedUntil] = useState<number | null>(
    null,
  );
  const [nudgeNow, setNudgeNow] = useState(() => Date.now());
  const [dueByIso, setDueByIso] = useState<string | null>(null);
  const [plannedLine, setPlannedLine] = useState<string | null>(null);
  /** Client quiet hours (HH:mm) from responsiveness; null = server defaults. */
  const [quietWindow, setQuietWindow] = useState<{
    start: string | null;
    end: string | null;
  } | null>(null);
  /** Re-evaluated each minute so the quiet-hours notice follows the clock. */
  const [clockNow, setClockNow] = useState(() => Date.now());
  const online = useOnlineStatus();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const nudgeRef = useRef<() => void>(() => undefined);
  /** Mirrors `readOnly` for the Remind shortcut and handlers. */
  const readOnlyRef = useRef(false);
  const stepRef = useRef<(delta: number) => void>(() => undefined);
  // DR1: set synchronously the moment a close is requested. The parent's
  // close is a router navigation (a React transition), so the drawer and its
  // key listener can stay mounted for a frame or more under load; while this
  // is set, the listener ignores every key.
  const closingRef = useRef(false);
  const mountedRef = useRef(true);
  const currentIdRef = useRef(currentId);
  currentIdRef.current = currentId;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  /** The page behind loads again, and so does the count in the side menu. */
  const tellChanged = useCallback(() => {
    onChangedRef.current?.();
    refreshNavBadges();
  }, []);
  const clientParamRef = useRef(clientParam);
  clientParamRef.current = clientParam;
  /** After stepping to another item, keep focus inside the panel. */
  const focusAfterNavRef = useRef(false);

  // A new item, or the same item opened again, in the same drawer instance
  // is a fresh open. Layout effect: reset before any key can reach the
  // listener for the newly committed open.
  useLayoutEffect(() => {
    closingRef.current = false;
  }, [exceptionId, openSeq]);

  // The page opened another item (same instance): show it as the pager would, so a
  // form that was open for the item before never acts on this one.
  const showItemRef = useRef<(id: string) => void>(() => undefined);
  useEffect(() => {
    if (!exceptionId || exceptionId === currentIdRef.current) return;
    setBulkMode(false);
    showItemRef.current(exceptionId);
  }, [exceptionId, openSeq]);

  // DR2 (DR1 QA F-C): Esc, then browser Back before the close commits. The
  // history traversal brings this same item back, but the router's rendered
  // location never changed (the close was still a pending transition), so no
  // prop or location.key change reaches this instance. The popstate event is
  // the only signal: if the URL it lands on shows this item, it is a fresh
  // open. A traversal to a URL without this item leaves the flag set, so the
  // drawer stays inert until it unmounts.
  // In `?client=`-only mode (no preselected item) the URL names the client,
  // so landing back on this client is the fresh open.
  useEffect(() => {
    function onPopState() {
      const params = new URLSearchParams(window.location.search);
      const shown = params.get("exception");
      const shownClient = params.get("client");
      if (exceptionId ? shown === exceptionId : Boolean(shownClient && shownClient === listRidRef.current)) {
        closingRef.current = false;
        closeRef.current?.focus();
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [exceptionId]);

  /** Leaving the drawer by any route: from now on no shortcut may act. */
  const markClosing = useCallback(() => {
    closingRef.current = true;
  }, []);

  const resolveTimerRef = useRef<number | null>(null);
  const resolveGenRef = useRef(0);
  const pendingRef = useRef<PendingResolve | null>(null);
  /** After Noted, keep open unmounts, restore focus inside the open drawer. */
  const restoreFocusAfterReviewRef = useRef(false);
  const loadSeqRef = useRef(0);

  const load = useCallback(async (id: string, opts?: { quiet?: boolean }) => {
    const seq = ++loadSeqRef.current;
    const stale = () => seq !== loadSeqRef.current || !mountedRef.current;
    // Quiet reload after an action keeps the drawer content on screen.
    if (!opts?.quiet) setLoading(true);
    setError(null);
    setGone(false);
    // A fresh load of an item starts without the "changed elsewhere" notice;
    // the quiet reload after a write keeps the one it just set.
    if (!opts?.quiet) setChangedElsewhere(false);
    try {
      const result = await apiClient.getException(id);
      if (stale()) return;
      setDetail(result);

      let title: string | null =
        detailString(result.details, "mealName") ?? null;
      let due =
        windowEndIso(result.details) ??
        detailString(result.details, "windowEndsAt");
      let line: string | null = null;
      let day: string | null = null;
      try {
        if (result.sourceEntityType === "workout_assignment") {
          const workout = await apiClient.getWorkoutAssignment(
            result.sourceEntityId,
          );
          title = workout.workoutDayName;
          day = workout.localDate;
          due = due ?? workout.windowEndsAt;
          const exercises = workout.workoutDay?.exercises ?? [];
          const sets = exercises.reduce(
            (sum, ex) => sum + (ex.setTargets?.length ?? 0),
            0,
          );
          line =
            exercises.length > 0
              ? `${exercises.length} exercise${exercises.length === 1 ? "" : "s"} · ${sets} set${sets === 1 ? "" : "s"}`
              : null;
        } else if (result.sourceEntityType === "meal_assignment") {
          const meal = await apiClient.getMealAssignment(
            result.sourceEntityId,
          );
          if (!title) title = meal.mealName;
          day = meal.localDate;
          due = due ?? meal.windowEndsAt;
        } else if (result.sourceEntityType === "checkin") {
          title = "Check-in";
          try {
            const checkin = await apiClient.getCheckin(result.sourceEntityId);
            due = due ?? checkin.windowEndsAt;
          } catch {
            /* optional */
          }
        }
      } catch {
        /* source may be gone; keep title from details */
      }
      if (stale()) return;
      setPlannedTitle(title);
      setPlannedLine(line);
      setDueByIso(due);
      setSourceLocalDate(day);
      if (
        result.sourceEntityType !== "checkin" &&
        title &&
        day
      ) {
        const known = { name: title, localDate: day };
        setItemSources((prev) => ({ ...prev, [result.id]: known }));
      }
    } catch (err) {
      if (stale()) return;
      const is404 =
        err instanceof ApiClientError &&
        (err.status === 404 || err.code === "EXCEPTION_NOT_FOUND");
      setGone(is404);
      // Only a 404 proves the item is gone; anything else is a load failure.
      setError(
        is404
          ? "This item no longer exists"
          : userFacingMessage(err, { fallback: "Could not load this item." }),
      );
      setDetail(null);
    } finally {
      if (!stale()) setLoading(false);
    }
  }, []);
  const loadRef = useRef(load);
  loadRef.current = load;

  /** Fetch this client's open items again (after a bulk resolve or Undo). */
  const reloadList = useCallback(async () => {
    const rid = listRidRef.current;
    if (!rid) return;
    try {
      const res = await apiClient.listExceptions(rid);
      if (!mountedRef.current || listRidRef.current !== rid) return;
      setList(buildPanelList(res.items));
      setListRefreshFailed(false);
    } catch {
      // The write itself succeeded; only the refreshed list is missing, so
      // say that (static text, no guessed cause) instead of failing silently.
      if (mountedRef.current) setListRefreshFailed(true);
    }
  }, []);

  // List mode: that client's open items only (D11), newest first.
  useEffect(() => {
    if (!listRid) {
      setList(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiClient.listExceptions(listRid);
        if (cancelled) return;
        const next = buildPanelList(res.items);
        setList(next);
        // Start on the item the row named: the first one not noted yet.
        const first =
          next.items.find((row) => row.status !== "acknowledged") ??
          next.items[0];
        setCurrentId((prev) => prev ?? first?.id ?? null);
        if (next.items.length === 0) setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setList({ items: [], moreCount: 0 });
        setLoading(false);
        setError(
          userFacingMessage(err, { fallback: "Could not load this client's items." }),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listRid]);

  useEffect(() => {
    if (currentId) void load(currentId);
  }, [currentId, load]);

  // Client header, WhatsApp and reminder line: once per client.
  const workspaceRid = listRid ?? detail?.coachingRelationshipId ?? null;
  useEffect(() => {
    if (!workspaceRid) return;
    let cancelled = false;
    void (async () => {
      try {
        const ws = await apiClient.getClientWorkspace(workspaceRid);
        if (cancelled) return;
        setKnownName(ws.header.traineeDisplayName || "Client");
        setClientHeader(ws.header ?? null);
        setClientWhatsappE164(ws.header.clientWhatsappE164 ?? null);
      } catch {
        if (cancelled) return;
        setKnownName((prev) => prev ?? "Client");
        setClientHeader(null);
        setClientWhatsappE164(null);
      }
      try {
        const resp = await stage1Api.getResponsiveness(workspaceRid, 14);
        if (cancelled) return;
        setReminderLine(compactHeadline(resp, "their"));
        setQuietWindow({
          start: resp.quietHoursStart ?? null,
          end: resp.quietHoursEnd ?? null,
        });
      } catch {
        if (!cancelled) {
          setReminderLine(null);
          setQuietWindow(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceRid]);

  /**
   * Every listed item is resolved in this panel session or noted, and none
   * sits beyond the list cap (RP-05). Reads refs: callers run after renders.
   */
  function everyItemHandled(): boolean {
    const current = listRef.current;
    if (!current || current.moreCount > 0 || current.items.length === 0) {
      return false;
    }
    const done = resolvedIdsRef.current;
    return current.items.every(
      (item) => done.has(item.id) || item.status === "acknowledged",
    );
  }

  /**
   * POST the resolve the trainer confirmed. Runs when the 5 s Undo window
   * ends, or straight away when the trainer moves on (Next, arrows, close):
   * the panel already said "Resolved", so leaving must not drop it.
   */
  const commitResolve = useCallback(async (p: PendingResolve) => {
    if (pendingRef.current?.gen === p.gen) pendingRef.current = null;
    if (resolveTimerRef.current != null) {
      window.clearTimeout(resolveTimerRef.current);
      resolveTimerRef.current = null;
    }
    const isCurrent = () =>
      mountedRef.current && currentIdRef.current === p.id;
    if (isCurrent()) setActing(true);
    try {
      if (p.needsAck) {
        // API resolves only reviewed items; Resolve on an open item marks
        // it reviewed first so the trainer never needs two clicks.
        await apiClient.acknowledgeException(
          p.id,
          { note: null },
          createIdempotencyKey(),
        );
      }
      await apiClient.resolveException(
        p.id,
        { note: p.note, outcome: p.outcome ?? undefined },
        createIdempotencyKey(),
      );
      unsentNotes.delete(p.id);
      if (isCurrent()) {
        // Undo leaves the screen: if it (or nothing) held focus, move it to
        // the footer's Next item / Close.
        const activeEl = document.activeElement;
        const panel = panelRef.current;
        if (
          !activeEl ||
          activeEl === document.body ||
          (activeEl instanceof HTMLElement && activeEl.classList.contains("sp-undo")) ||
          (panel && !panel.contains(activeEl))
        ) {
          pendingFocusRef.current = "after-commit";
        }
        setResolveUndoPending(false);
        await loadRef.current(p.id, { quiet: true });
        // RP-05: the last open item is done, so the panel says so.
        if (mountedRef.current && everyItemHandled()) setSummaryOpen(true);
      }
      tellChanged();
    } catch (err) {
      if (!mountedRef.current) return;
      setResolvedIds((prev) => {
        const next = new Set(prev);
        next.delete(p.id);
        return next;
      });
      setSessionOutcomes((prev) => {
        const next = { ...prev };
        delete next[p.id];
        return next;
      });
      if (isCurrent() && handleWriteCode(err, p.id)) return;
      if (isCurrent()) {
        // Give the trainer their outcome and note back to try again.
        pendingFocusRef.current = "resolve";
        setOutcome(p.outcome);
        setNote(p.note ?? "");
        setShowResolveForm(true);
        setResolveUndoPending(false);
        await loadRef.current(p.id, { quiet: true });
        setError(
          userFacingMessage(err, { fallback: "Could not resolve." }),
        );
      } else {
        // The trainer already moved on: name the item instead of blaming
        // the one on screen. It is still open in the list.
        const idx = itemsRef.current.findIndex((item) => item.id === p.id);
        setError(
          idx >= 0
            ? `Could not resolve item ${idx + 1}. It is still open.`
            : "Could not resolve the previous item. It is still open.",
        );
      }
    } finally {
      if (mountedRef.current) setActing(false);
    }
  }, []);

  const flushPendingResolve = useCallback(() => {
    const pending = pendingRef.current;
    if (pending) void commitResolve(pending);
  }, [commitResolve]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Closing during the Undo window keeps the resolve (see commitResolve).
      const pending = pendingRef.current;
      if (pending) void commitResolve(pending);
      if (resolveTimerRef.current != null) {
        window.clearTimeout(resolveTimerRef.current);
        resolveTimerRef.current = null;
      }
    };
  }, [commitResolve]);

  /** Every close path goes through here (Esc, X, backdrop, Close, Resolve). */
  const requestClose = useCallback(() => {
    markClosing();
    flushPendingResolve();
    onClose();
    // D-W7-2: the panel is open while `?client=` is in the URL, so closing
    // clears it too (replacing the parent's own close entry).
    if (clientParamRef.current) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("client");
          next.delete("exception");
          return next;
        },
        { replace: true },
      );
    }
  }, [markClosing, flushPendingResolve, onClose, setSearchParams]);

  useEffect(() => {
    if (nudgeBlockedUntil == null) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNudgeNow(now);
      if (now >= nudgeBlockedUntil) {
        setNudgeBlockedUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [nudgeBlockedUntil]);

  useEffect(() => {
    const id = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  /**
   * Real API codes only (no guessing from the message): the coaching ended
   * under the panel, the item was deleted, or another session already moved
   * it on. Returns true when the code was handled.
   */
  function handleWriteCode(err: unknown, id: string): boolean {
    if (!(err instanceof ApiClientError)) return false;
    if (err.code === "RELATIONSHIP_ENDED") {
      setEndedByApi(true);
      setShowResolveForm(false);
      void loadRef.current(id, { quiet: true });
      return true;
    }
    if (err.code === "EXCEPTION_NOT_FOUND" || err.status === 404) {
      setGone(true);
      setDetail(null);
      setShowResolveForm(false);
      setError("This item no longer exists");
      return true;
    }
    if (err.code === "INVALID_TRANSITION") {
      setChangedElsewhere(true);
      setShowResolveForm(false);
      void loadRef.current(id, { quiet: true });
      return true;
    }
    return false;
  }

  async function markReviewed() {
    if (!currentId) return;
    const id = currentId;
    setActing(true);
    setError(null);
    try {
      const row = await apiClient.acknowledgeException(
        id,
        { note: note.trim() || null },
        createIdempotencyKey(),
      );
      setNote("");
      replaceListItem(row);
      restoreFocusAfterReviewRef.current = true;
      await load(id, { quiet: true });
      // RP-05: noting the last open item finishes the client.
      if (mountedRef.current && everyItemHandled()) setSummaryOpen(true);
      tellChanged();
    } catch (err) {
      restoreFocusAfterReviewRef.current = false;
      if (handleWriteCode(err, id)) return;
      setError(
        userFacingMessage(err, { fallback: "Could not save your note. Try again." }),
      );
    } finally {
      setActing(false);
    }
  }

  /** Keep the list's copy of an item in step after a write (noted state). */
  function replaceListItem(row: Exception | null | undefined) {
    if (!row?.id) return;
    const next = listRef.current
      ? {
          ...listRef.current,
          items: listRef.current.items.map((item) =>
            item.id === row.id ? { ...item, ...row } : item,
          ),
        }
      : null;
    // The ref is read by everyItemHandled() before React re-renders.
    listRef.current = next;
    if (next) setList(next);
  }

  /** RP-02 Undo: the item is open and not noted again (server undo). */
  async function undoNoted() {
    if (!currentId) return;
    const id = currentId;
    setActing(true);
    setError(null);
    try {
      const row = await apiClient.undoExceptionAcknowledge(
        id,
        createIdempotencyKey(),
      );
      replaceListItem(row);
      pendingFocusRef.current = "noted";
      await load(id, { quiet: true });
      tellChanged();
    } catch (err) {
      if (handleWriteCode(err, id)) return;
      setError(
        userFacingMessage(err, { fallback: "Could not undo. Try again." }),
      );
    } finally {
      setActing(false);
    }
  }

  function undoPendingResolve() {
    const pending = pendingRef.current;
    if (resolveTimerRef.current != null) {
      window.clearTimeout(resolveTimerRef.current);
      resolveTimerRef.current = null;
    }
    resolveGenRef.current += 1;
    pendingRef.current = null;
    setResolveUndoPending(false);
    // Show the item as it was straight away so Resolve is there to focus.
    const before = preResolveDetailRef.current;
    preResolveDetailRef.current = null;
    if (before && pending && before.id === pending.id) setDetail(before);
    pendingFocusRef.current = "resolve";
    if (pending) {
      setResolvedIds((prev) => {
        const next = new Set(prev);
        next.delete(pending.id);
        return next;
      });
      setSessionOutcomes((prev) => {
        const next = { ...prev };
        delete next[pending.id];
        return next;
      });
    }
    setError(null);
    if (currentId) void load(currentId, { quiet: true });
  }

  function resolve() {
    if (!detail || resolveUndoPending || pendingRef.current) return;
    setError(null);
    const chosenOutcome = outcome;
    const noteText = note.trim() || null;
    const needsAck =
      detail.status === "detected" || detail.status === "active";
    const optimisticAt = new Date().toISOString();
    const id = detail.id;

    // Frame 02: optimistic resolved banner + Undo before the POST commits.
    preResolveDetailRef.current = detail;
    pendingFocusRef.current = "undo";
    if (chosenOutcome) {
      setSessionOutcomes((prev) => ({ ...prev, [id]: chosenOutcome }));
    }
    setResolvedIds((prev) => new Set(prev).add(id));
    setResolveUndoPending(true);
    setShowResolveForm(false);
    setNote("");
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            status: "resolved",
            resolvedAt: optimisticAt,
            closedReason: "trainer",
            updatedAt: optimisticAt,
          }
        : prev,
    );

    const gen = ++resolveGenRef.current;
    pendingRef.current = {
      id,
      gen,
      needsAck,
      note: noteText,
      outcome: chosenOutcome,
    };
    resolveTimerRef.current = window.setTimeout(() => {
      const pending = pendingRef.current;
      if (pending && pending.gen === gen) void commitResolve(pending);
    }, RESOLVE_UNDO_MS);
  }

  const items = list?.items ?? [];
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const listIndex = currentId
    ? items.findIndex((item) => item.id === currentId)
    : -1;

  /** Step to another of this client's items (the pager and ←/→ only). */
  function goTo(index: number) {
    const target = items[index];
    if (!target) return;
    if (target.id === currentId) {
      // From the all-done summary, the pager goes back to the item itself.
      if (summaryOpen) {
        setSummaryOpen(false);
        focusAfterNavRef.current = true;
      }
      return;
    }
    showItem(target.id);
  }

  function showItem(id: string) {
    flushPendingResolve();
    setSummaryOpen(false);
    setNoteOpen(false);
    setNoteSavedText(null);
    setSourceLocalDate(null);
    setResolveUndoPending(false);
    setNote("");
    setOutcome(null);
    setShowResolveForm(false);
    setNudgeHint(null);
    setError(null);
    setDetail(null);
    setPlannedTitle(null);
    setPlannedLine(null);
    setDueByIso(null);
    setLoading(true);
    focusAfterNavRef.current = true;
    setCurrentId(id);
  }
  showItemRef.current = showItem;

  stepRef.current = (delta: number) => {
    if (listIndex < 0 || noteOpenRef.current) return;
    const next = listIndex + delta;
    if (next < 0 || next >= items.length) return;
    goTo(next);
  };

  async function nudge() {
    if (!detail || readOnlyRef.current) return;
    if (nudgeBlockedUntil != null && Date.now() < nudgeBlockedUntil) return;
    setNudgeHint(null);
    const clientTz = clientHeader?.traineeTimezone ?? null;
    const arrivesAfter = (end: string | null | undefined) =>
      `Reminder sent. It arrives after ${clientTimeLabel(
        end?.trim() || quietWindow?.end || DEFAULT_QUIET_HOURS_END,
        clientTz,
      )}.`;
    try {
      const activityType =
        detail.sourceEntityType === "workout_assignment"
          ? "workout"
          : detail.sourceEntityType === "meal_assignment"
            ? "meal"
            : "checkin";
      const result = await apiClient.nudgeActivity(
        detail.coachingRelationshipId,
        {
          activityType,
          activityId: detail.sourceEntityId,
        },
      );
      if (result.deferredForQuietHours) {
        setNudgeHint(arrivesAfter(result.quietHoursEnd));
      } else if (result.deduped) {
        setNudgeHint("Already reminded about this today.");
      } else if (result.delivery === "inbox") {
        // D-W12-10: push off or reminders paused: the client sees it in the
        // app's inbox, without a notification.
        setNudgeHint(
          result.inboxReason === "reminders_paused"
            ? "Reminder sent to their inbox. Reminders are paused."
            : "Reminder sent to their inbox. Push is off.",
        );
      } else {
        setNudgeHint("Reminder sent");
      }
    } catch (err) {
      if (handleWriteCode(err, detail.id)) return;
      if (err instanceof ApiClientError) {
        const retryAfterRaw = err.details?.retryAfter;
        const retryAfter =
          typeof retryAfterRaw === "number" ? retryAfterRaw : null;
        if (
          (err.code === "NUDGE_LIMIT" || err.code === "NUDGE_RATE_LIMITED") &&
          retryAfter != null
        ) {
          // Frame 131: the limit shows as an inline notice with a live wait.
          setNudgeBlockedUntil(Date.now() + retryAfter * 1000);
          setNudgeNow(Date.now());
          return;
        }
        setNudgeHint(userFacingMessage(err));
        return;
      }
      setNudgeHint("Could not send the reminder");
    }
  }

  nudgeRef.current = () => {
    void nudge();
  };

  // Opened, or opened again before the last close committed: the panel takes the focus.
  useEffect(() => {
    closeRef.current?.focus();
  }, [openSeq]);
  useLeave(panelRef);

  const resolved = detail?.status === "resolved";
  // CE7: an ended client is read-only (server guard EC1b stays). Known from
  // the workspace header, from a coaching_ended close, or from a write that
  // came back RELATIONSHIP_ENDED.
  const ended = Boolean(
    endedByApi ||
      clientHeader?.endedAt ||
      detail?.closedReason === "coaching_ended",
  );
  const readOnly = resolved || ended;
  readOnlyRef.current = readOnly;
  // D11: an ended client gets no bulk actions; leave bulk mode if it ends.
  useEffect(() => {
    if (ended && bulkMode) setBulkMode(false);
  }, [ended, bulkMode]);
  const acknowledged = detail?.status === "acknowledged";
  const active =
    detail &&
    (detail.status === "detected" || detail.status === "active");

  // Noted, keep open removes its own button; move focus to Resolve (now primary)
  // or Close so document.body never holds focus while aria-modal is open.
  // Wait until acting clears — Resolve is disabled while the request runs, and
  // disabled controls cannot take focus (happy-dom and browsers).
  useLayoutEffect(() => {
    if (!restoreFocusAfterReviewRef.current) return;
    if (active || acting) return;
    restoreFocusAfterReviewRef.current = false;
    const panel = panelRef.current;
    if (!panel) return;
    const activeEl = document.activeElement;
    if (activeEl instanceof Node && panel.contains(activeEl)) return;
    const next =
      panel.querySelector<HTMLElement>(".drawer-foot .button-primary") ??
      closeRef.current;
    next?.focus();
  }, [active, acting, acknowledged, detail]);

  // Resolve → Undo, Undo → Resolve, noted Undo → Noted, commit → the
  // summary's first button, the pager's next item, or Close.
  useLayoutEffect(() => {
    const want = pendingFocusRef.current;
    if (!want) return;
    const panel = panelRef.current;
    if (!panel) return;
    const target =
      want === "undo"
        ? panel.querySelector<HTMLButtonElement>(".sp-undo")
        : want === "resolve"
          ? panel.querySelector<HTMLButtonElement>(
              ".sp-resolve, .sp-resolve-submit",
            )
          : want === "noted"
            ? panel.querySelector<HTMLButtonElement>(".sp-noted-btn")
            : (panel.querySelector<HTMLButtonElement>(
                ".sp-summary-foot .button-primary",
              ) ??
              panel.querySelector<HTMLButtonElement>(
                '.sp-nav button[aria-label="Next item"]:not(:disabled)',
              ) ??
              closeRef.current);
    if (target && !target.disabled) {
      pendingFocusRef.current = null;
      target.focus();
    }
  });

  // Stepping replaces the body (an Also open row or Next may unmount, an
  // arrow may disable at the end): keep focus inside on the item title.
  useLayoutEffect(() => {
    if (!focusAfterNavRef.current) return;
    const panel = panelRef.current;
    if (!panel) return;
    const activeEl = document.activeElement as HTMLElement | null;
    const kept =
      activeEl &&
      activeEl !== document.body &&
      panel.contains(activeEl) &&
      !(activeEl as HTMLButtonElement).disabled;
    if (kept) {
      focusAfterNavRef.current = false;
      return;
    }
    if (titleRef.current) {
      focusAfterNavRef.current = false;
      titleRef.current.focus();
    } else if (!loading) {
      focusAfterNavRef.current = false;
      closeRef.current?.focus();
    } else {
      // Body is loading: hold focus on Close until the title mounts.
      closeRef.current?.focus();
    }
  }, [detail, loading, currentId]);

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      // DR1: closing (or closed): no shortcut may act any more.
      if (closingRef.current) return;
      // The Reminders drawer is on top: it owns Escape, Tab and shortcuts.
      if (remindersOpenRef.current) return;
      // The page beside the panel keeps its own keys (D-WEB-41). Escape is the panel's
      // wherever the focus is, except in a field that is being typed in.
      const elsewhere =
        ev.target instanceof Element &&
        ev.target !== document.body &&
        !panelRef.current?.contains(ev.target);
      if (elsewhere && (ev.key !== "Escape" || isTypingTarget(ev.target)) && besideRef.current) {
        return;
      }
      if (ev.key === "Escape") {
        if (ev.defaultPrevented) return;
        if (document.querySelector(".overflow-menu-list")) return;
        if (bulkEscapeRef.current?.()) {
          ev.preventDefault();
          return;
        }
        // A dialog over the page, such as the list of shortcuts, closes first.
        const dialogs = document.querySelectorAll('[aria-modal="true"]');
        if ([...dialogs].some((el) => el !== panelRef.current)) return;
        if (noteOpenRef.current) {
          // Esc leaves the note composer first; the panel stays open.
          ev.preventDefault();
          closeNoteRef.current();
          return;
        }
        ev.preventDefault();
        requestClose();
        return;
      }
      const typing = isTypingTarget(ev.target);
      const bulk = bulkModeRef.current;
      if (
        !typing &&
        !bulk &&
        !noteOpenRef.current &&
        (ev.key === "n" || ev.key === "N")
      ) {
        ev.preventDefault();
        nudgeRef.current();
        return;
      }
      if (
        !typing &&
        !bulk &&
        (ev.key === "ArrowLeft" || ev.key === "ArrowRight") &&
        !ev.altKey &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        !document.querySelector(".overflow-menu-list")
      ) {
        ev.preventDefault();
        stepRef.current(ev.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      // On a phone the panel is the page: Tab stays in it.
      if (ev.key !== "Tab" || !panelRef.current || besideRef.current) return;
      // A dialog on top (the bulk confirm) keeps Tab inside itself.
      if (document.querySelector(".ui-modal")) return;
      const trap = panelRef.current;
      const focusable = trap.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const activeEl = document.activeElement;
      const inside = activeEl instanceof Node && trap.contains(activeEl);
      if (!inside) {
        ev.preventDefault();
        (ev.shiftKey ? last : first).focus();
      } else if (ev.shiftKey && activeEl === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && activeEl === last) {
        ev.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const dueIso =
    dueByIso ?? (detail ? windowEndIso(detail.details) : null);
  const nudgeBlocked =
    nudgeBlockedUntil != null && nudgeNow < nudgeBlockedUntil;
  const isSkipped =
    detail?.type === "skipped_meal" || detail?.type === "skipped_workout";
  // A meal logged later is already done: there is nothing to remind about.
  const isLoggedLater =
    detail?.type === "meal_logged_later" ||
    detail?.details?.loggedLater === true;
  const showNudge = Boolean(
    detail && !readOnly && !isSkipped && !isLoggedLater,
  );
  // D-W13-21: wa.me with the client's number and no template; the trainer
  // writes and sends the message.
  const whatsappHref = clientWhatsappE164
    ? buildWhatsappHref({ phoneE164: clientWhatsappE164 })
    : null;
  const firstName = clientName.split(" ")[0] ?? clientName;
  /** First name for copy, null until the client header has loaded. */
  const knownFirstName = clientHeader ? firstName : null;
  const outcomes = outcomeOptions(knownFirstName);
  const sessionOutcomeLabel = outcomeChipLabel(
    currentId ? sessionOutcomes[currentId] ?? null : null,
    knownFirstName,
  );
  const trainerClose = Boolean(
    detail?.resolvedAt && isTrainerClose(detail.closedReason),
  );
  const showTrainerResolveBanner = trainerClose;
  const resolvedTimelineText = detail?.resolvedAt
    ? trainerClose
      ? trainerResolveTimelineText({
          resolvedAt: detail.resolvedAt,
          outcomeLabel: sessionOutcomeLabel,
        })
      : `${resolvedCloseLabel(detail.closedReason)} · ${formatTimelineDateTime(detail.resolvedAt)}`
    : null;

  const inList = listIndex >= 0;
  const resolvedNote =
    detail?.actions.find((a) => a.action === "resolve")?.note?.trim() || null;
  const resolvedCount = items.filter((item) => resolvedIds.has(item.id)).length;
  const nav: PanelNav | null = inList && !bulkMode
    ? {
        index: listIndex,
        total: items.length,
        // RP-04: once this item is resolved or noted, › is the next step.
        nextSuggested: Boolean(
          (resolved || acknowledged) && listIndex < items.length - 1,
        ),
        onPrev: () => stepRef.current(-1),
        onNext: () => stepRef.current(1),
      }
    : null;
  const openCount = list
    ? items.length - resolvedCount + list.moreCount
    : null;
  // The pager says how many there are; only what it leaves out is said in words.
  const meta = headerMeta(clientHeader, list?.moreCount ? openCount : null);
  // Derived every render so it cannot stay true if the drawer unmounts
  // another way (the panel's key handler reads it).
  remindersOpenRef.current = Boolean(remindersOpen && workspaceRid);
  const clientRid = workspaceRid ?? detail?.coachingRelationshipId ?? "";
  const clientHref = `/clients/${clientRid}`;
  const resolvedJustNow = Boolean(
    currentId && resolved && resolvedIds.has(currentId),
  );
  const ageLine = detail
    ? resolved
      ? // Frame 132: a resolved item shows only the Read-only line; the
        // resolved date lives in the banner and the timeline.
        resolvedJustNow
        ? "Resolved just now"
        : null
      : itemAgeLine(detail)
    : null;
  /** Gone item: other items are still open (the pager reaches them). */
  const othersStillOpen = items.some((item) => item.id !== currentId);
  const listEmpty = Boolean(list && items.length === 0 && !currentId);
  const leavePanel = (ev: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  }) => {
    // DR1 QA F1: a plain click navigates away in-app, so the drawer is
    // closing. Ctrl/Cmd/Shift/middle clicks open a new tab or window and
    // leave the drawer open here.
    if (
      ev.button === 0 &&
      !ev.metaKey &&
      !ev.ctrlKey &&
      !ev.shiftKey &&
      !ev.altKey
    ) {
      markClosing();
    }
  };
  const formOpen = Boolean(showResolveForm && detail && !readOnly);
  const nudgeLimitText =
    !readOnly && nudgeBlockedUntil != null && nudgeNow < nudgeBlockedUntil
      ? nudgeLimitNotice(nudgeBlockedUntil - nudgeNow)
      : null;
  const quietText =
    detail && !readOnly && quietWindow
      ? quietHoursNotice({
          firstName,
          timeZone: clientHeader?.traineeTimezone ?? null,
          quietHoursStart: quietWindow.start,
          quietHoursEnd: quietWindow.end,
          now: new Date(clockNow),
        })
      : null;
  const otherOpen = list
    ? Math.max(
        0,
        items.filter(
          (item) => item.id !== currentId && !resolvedIds.has(item.id),
        ).length + list.moreCount,
      )
    : 0;
  const localDate = detail
    ? (detailString(detail.details, "localDate") ?? sourceLocalDate)
    : null;
  const lockHelper = detail
    ? resolveLockHelper({
        firstName,
        sourceEntityType: detail.sourceEntityType,
        dayLabel: localDate ? formatCivilDate(localDate) : null,
        otherOpen,
      })
    : "";

  function openResolveForm() {
    setNote(unsentNotes.get(detail?.id ?? "") ?? "");
    setShowResolveForm(true);
  }

  function typeNote(text: string) {
    setNote(text);
    if (detail) unsentNotes.set(detail.id, text);
  }

  /** Z7-8: bulk needs the client's list, two compatible items, not ended. */
  const bulkAvailable = Boolean(
    listRid && list && !ended && compatibleIds(items).length >= 2,
  );

  function enterBulk() {
    // A single Resolve still in its Undo window is kept (it was confirmed).
    flushPendingResolve();
    setResolveUndoPending(false);
    setShowResolveForm(false);
    setNudgeHint(null);
    setError(null);
    setBulkMode(true);
  }

  function exitBulk() {
    setBulkMode(false);
    focusAfterNavRef.current = true;
    if (currentId) void load(currentId, { quiet: true });
  }

  function openFromBulk(id: string) {
    setBulkMode(false);
    const index = items.findIndex((item) => item.id === id);
    if (id === currentId || index < 0) {
      focusAfterNavRef.current = true;
      if (currentId) void load(currentId, { quiet: true });
      return;
    }
    goTo(index);
  }

  function afterBulkWrite() {
    void reloadList();
    tellChanged();
  }

  function cancelResolveForm() {
    unsentNotes.delete(detail?.id ?? "");
    setShowResolveForm(false);
    setNote("");
    setOutcome(null);
    pendingFocusRef.current = "resolve";
  }

  /** Add note: the Z14-26 composer replaces the item body; Back returns. */
  function openNote() {
    setNoteSavedText(null);
    setNudgeHint(null);
    setNoteOpen(true);
  }

  function closeNote() {
    setNoteOpen(false);
    focusAfterNavRef.current = true;
  }
  closeNoteRef.current = closeNote;

  function onNoteSaved(message: string) {
    setNoteOpen(false);
    setNoteSavedText(message);
    focusAfterNavRef.current = true;
  }

  // Resolve several… rows say which meal or workout and day (W13-13).
  useEffect(() => {
    if (!bulkMode || items.length === 0) return;
    let cancelled = false;
    void loadItemSources(items, itemSources).then((found) => {
      if (cancelled || Object.keys(found).length === 0) return;
      setItemSources((prev) => ({ ...prev, ...found }));
    });
    return () => {
      cancelled = true;
    };
    // itemSources is read as "already known"; refetching on its change loops.
  }, [bulkMode, items]);

  const moreOpenLine = inList ? moreOpenText(otherOpen, firstName) : null;
  const summaryResolved = items.filter((item) => resolvedIds.has(item.id))
    .length;
  const summaryNoted = items.filter(
    (item) => !resolvedIds.has(item.id) && item.status === "acknowledged",
  ).length;
  const showSummary = Boolean(summaryOpen && inList && !bulkMode && !noteOpen);
  /** RP-01: Remind only for types with something left to remind about. */
  const canRemind = Boolean(showNudge && (active || acknowledged));
  const remindLabel = knownFirstName ? `Remind ${knownFirstName}` : "Remind";

  /** The item's title, age and pager stand above the body; Add note and bulk have their own. */
  const showItemHead = !bulkMode && !noteOpen && !showSummary;

  return createPortal(
    <>
      <aside
        ref={panelRef}
        className="ui-panel sp-panel"
        role="dialog"
        aria-modal={!beside}
        aria-label="Needs attention detail"
        data-testid="screen-TW-05"
      >
        <PanelHeader
          clientName={clientName}
          loading={knownName === null && (loading || workspaceRid !== null)}
          meta={meta}
          actions={
            !ended && !bulkMode && !noteOpen && !showSummary && clientRid ? (
              <div className="sp-head-acts">
                <Button variant="tinted" disabled={!detail} onClick={openNote}>
                  <StickyNote size={16} strokeWidth={1.75} aria-hidden />
                  <span>Add note</span>
                </Button>
                {whatsappHref ? (
                  <a
                    className="button-tinted"
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`WhatsApp ${firstName}`}
                  >
                    <MessageCircle size={16} strokeWidth={1.75} aria-hidden />
                    <span>WhatsApp</span>
                  </a>
                ) : null}
              </div>
            ) : null
          }
          closeRef={closeRef}
          onClose={requestClose}
          clientHref={clientRid ? clientHref : null}
          onLeave={leavePanel}
        />
        {!bulkMode && !noteOpen && workspaceRid ? (
          <PanelWeek relationshipId={workspaceRid} />
        ) : null}
        {showItemHead && (loading || detail || inList) ? (
          <div className="sp-item">
            {loading ? (
              <PanelTitleLoading />
            ) : detail ? (
              <div className="sp-item-tx">
                <h3 ref={titleRef} className="sp-title" tabIndex={-1}>
                  {/* A line never starts with the dot. */}
                  {reasonHeading(detail, plannedTitle, sourceLocalDate).replaceAll(" · ", "\u00a0· ")}
                </h3>
                <p className="sp-age">
                  {resolved ? (
                    <b>{ageLine ?? "Resolved"}</b>
                  ) : (
                    <>
                      <b className={`is-${detail.severity}`}>
                        {labelFor("exception_severity", detail.severity)}
                      </b>
                      {" · "}
                      <span>{ageLine}</span>
                    </>
                  )}
                </p>
                {readOnly && !resolveUndoPending ? (
                  <p className="sp-age" data-testid="panel-readonly-line">
                    {resolved
                      ? "Read-only · a resolved item can't be changed"
                      : "Read-only · coaching has ended"}
                  </p>
                ) : null}
              </div>
            ) : (
              <span />
            )}
            <PanelPager nav={nav} />
          </div>
        ) : null}

        {bulkMode && listRid && list ? (
          <BulkPanel
            relationshipId={listRid}
            firstName={firstName}
            items={items}
            initialSelectedId={currentId}
            outcomes={outcomes}
            defaultOutcome="talked"
            online={online}
            escapeRef={bulkEscapeRef}
            onExit={exitBulk}
            onOpenItem={openFromBulk}
            onResolved={afterBulkWrite}
            onRestored={afterBulkWrite}
            onEnded={() => {
              setEndedByApi(true);
              setBulkMode(false);
              if (currentId) void load(currentId, { quiet: true });
            }}
            onClose={requestClose}
            listRefreshFailed={listRefreshFailed}
            titleFor={(item) => itemTitle(item, itemSources[item.id])}
          />
        ) : null}
        {showSummary ? (
          <>
            <div
              className="drawer-body sp-body sp-summary"
              data-testid="panel-all-done"
            >
              <span className="sp-summary-icon" aria-hidden>
                <CheckCircle2 size={28} strokeWidth={1.75} />
              </span>
              <h3 className="sp-summary-title" ref={titleRef} tabIndex={-1}>
                All done for {firstName}
              </h3>
              <p className="sp-summary-text" role="status">
                {allDoneSummary(summaryResolved, summaryNoted)}
              </p>
            </div>
            <div className="drawer-foot sp-foot sp-summary-foot">
              <div className="sp-actions sp-actions-stack">
                {nextClient ? (
                  <Button
                    variant="primary"
                    data-testid="panel-next-client"
                    onClick={() => {
                      flushPendingResolve();
                      nextClient.onOpen();
                    }}
                  >
                    <ArrowRight size={16} strokeWidth={2} aria-hidden />
                    Next client: {nextClient.name}
                  </Button>
                ) : null}
                <Button
                  variant={nextClient ? "secondary" : "primary"}
                  onClick={requestClose}
                >
                  Back
                </Button>
              </div>
            </div>
          </>
        ) : null}
        {!bulkMode && !showSummary && loading ? (
          <div className="drawer-body sp-body">
            <PanelLoading />
          </div>
        ) : null}
        {!bulkMode && !showSummary && error && !detail && !loading && gone ? (
          <>
            <div
              className="drawer-body sp-body sp-gone"
              data-testid="panel-item-gone"
            >
              <span className="sp-gone-icon" aria-hidden>
                <AlertCircle size={22} strokeWidth={1.75} />
              </span>
              <h3 className="sp-gone-title" role="alert">
                This item no longer exists
              </h3>
              <p className="sp-gone-text">
                It was removed, so there is nothing to review.
                {othersStillOpen
                  ? ` ${firstName}'s other items are still open.`
                  : ""}
              </p>
            </div>
            <div className="drawer-foot sp-foot">
              <div className="sp-actions">
                <Button variant="primary" onClick={requestClose}>
                  Close
                </Button>
              </div>
            </div>
          </>
        ) : null}
        {!bulkMode && !showSummary && error && !detail && !loading && !gone ? (
          <div className="drawer-body sp-body">
            <ErrorState>{error}</ErrorState>
            <div className="sp-actions">
              {currentId ? (
                <Button variant="tinted" onClick={() => void load(currentId)}>
                  Try again
                </Button>
              ) : null}
              <Button variant="secondary" onClick={requestClose}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
        {!bulkMode && listEmpty && !error && !loading ? (
          <div className="drawer-body sp-body">
            <p className="sp-age">No open items for {firstName}.</p>
          </div>
        ) : null}

        {!bulkMode && !showSummary && detail && noteOpen && clientRid ? (
          <div
            className="drawer-body sp-body sp-note-view"
            data-testid="panel-note-composer"
          >
            <div className="sp-note-head">
              <h3 className="sp-section-title" ref={titleRef} tabIndex={-1}>
                Add note for {firstName}
              </h3>
              <button
                type="button"
                className="sp-text-action"
                onClick={closeNote}
              >
                Back to the item
              </button>
            </div>
            <NoteComposer
              relationshipId={clientRid}
              traineeName={clientName}
              onSaved={onNoteSaved}
              onClose={closeNote}
            />
          </div>
        ) : null}

        {!bulkMode && !showSummary && detail && !noteOpen ? (
          <>
            <div className="drawer-body sp-body">
              {error ? <ErrorState>{error}</ErrorState> : null}
              {changedElsewhere && resolved ? (
                <p
                  className="sp-notice sp-notice-limit"
                  role="status"
                  data-testid="panel-resolved-elsewhere"
                >
                  <Info size={16} strokeWidth={1.75} aria-hidden />
                  <span>
                    This item was already resolved elsewhere. Nothing was
                    changed.
                  </span>
                </p>
              ) : null}
              <div className="sp-card">
                <p className="sp-source-head">
                  <SourceGlyph type={detail.sourceEntityType} />
                  <span>
                    {sourceOrigin(
                      detail.sourceEntityType,
                      clientHeader?.effectivePlan?.title ?? null,
                    )}
                  </span>
                </p>
                <dl className="sp-source-rows">
                  <dt>
                    Planned<span className="sr-only">: </span>
                  </dt>
                  <dd>{plannedValue(detail, plannedTitle, plannedLine)}</dd>
                  <dt>
                    Window<span className="sr-only">: </span>
                  </dt>
                  <dd>{windowLine(detail, dueIso)}</dd>
                  <dt>
                    Logged<span className="sr-only">: </span>
                  </dt>
                  <dd>{loggedValue(detail)}</dd>
                </dl>
              </div>

              {showTrainerResolveBanner && detail.resolvedAt ? (
                <div
                  className="sp-resolve-banner"
                  role="status"
                  data-testid="exception-resolve-banner"
                >
                  <CheckCircle2 size={16} strokeWidth={2.25} aria-hidden />
                  <span>
                    {trainerResolveBannerText({
                      resolvedAt: detail.resolvedAt,
                      outcomeLabel: sessionOutcomeLabel,
                    })}
                  </span>
                  {resolveUndoPending ? (
                    <button
                      type="button"
                      className="sp-undo"
                      onClick={undoPendingResolve}
                    >
                      Undo
                    </button>
                  ) : null}
                </div>
              ) : null}

              {formOpen ? (
                <>
                  <ResolveForm
                    outcomes={outcomes}
                    outcome={outcome}
                    onOutcome={setOutcome}
                    onClear={() => setOutcome(null)}
                    outcomeLabel="What was the outcome? · optional"
                    note={note}
                    onNote={typeNote}
                    autoFocus
                  />
                  <p
                    className="sp-notice sp-notice-quiet sp-lock-line"
                    data-testid="panel-lock-line"
                  >
                    <Lock size={16} strokeWidth={1.75} aria-hidden />
                    <span>{lockHelper}</span>
                  </p>
                </>
              ) : null}

              {noteSavedText ? (
                <p
                  className="sp-notice sp-notice-done"
                  role="status"
                  data-testid="panel-note-saved"
                >
                  <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden />
                  <span>{noteSavedText}</span>
                </p>
              ) : null}

              {!readOnly && !formOpen && (reminderLine || nudgeHint) ? (
                <section className="sp-section" aria-labelledby="sp-signals">
                  <h3 id="sp-signals" className="sp-section-title">
                    Signals
                  </h3>
                  {reminderLine ? (
                    <p className="sp-signal">
                      <Bell size={16} strokeWidth={1.75} aria-hidden />
                      <span id="sp-reminder-line">{reminderLine}</span>
                      <button
                        type="button"
                        aria-describedby="sp-reminder-line"
                        ref={detailsLinkRef}
                        className="sp-signal-details"
                        onClick={() => {
                          setRemindersOpen(true);
                        }}
                      >
                        Details
                      </button>
                    </p>
                  ) : null}
                  {nudgeHint ? (
                    <p
                      className={`sp-notice sp-notice-${nudgeHintTone(nudgeHint)}`}
                      role="status"
                      data-testid="panel-nudge-result"
                    >
                      {nudgeHintTone(nudgeHint) === "info" ? (
                        <Inbox size={16} strokeWidth={1.75} aria-hidden />
                      ) : nudgeHintTone(nudgeHint) === "done" ? (
                        <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden />
                      ) : nudgeHintTone(nudgeHint) === "warn" ? (
                        <AlertCircle size={16} strokeWidth={1.75} aria-hidden />
                      ) : (
                        <Info size={16} strokeWidth={1.75} aria-hidden />
                      )}
                      <span>{nudgeHint}</span>
                    </p>
                  ) : null}
                </section>
              ) : null}

              {!formOpen && nudgeLimitText ? (
                <p
                  className="sp-notice sp-notice-limit"
                  role="status"
                  data-testid="panel-nudge-limit"
                >
                  <Clock size={16} strokeWidth={1.75} aria-hidden />
                  <span>{nudgeLimitText}</span>
                </p>
              ) : null}

              {!formOpen && quietText ? (
                <p
                  className="sp-notice sp-notice-quiet"
                  data-testid="panel-quiet-hours"
                >
                  <Moon size={16} strokeWidth={1.75} aria-hidden />
                  <span>{quietText}</span>
                </p>
              ) : null}

              {resolved && resolvedNote ? (
                <section
                  className="sp-section"
                  aria-labelledby="sp-note"
                  data-testid="panel-resolved-note"
                >
                  <h3 id="sp-note" className="sp-section-title">
                    Your note · private
                  </h3>
                  <p className="sp-note-text">{resolvedNote}</p>
                </section>
              ) : null}

              <section className="sp-section" aria-labelledby="sp-timeline">
                <h3 id="sp-timeline" className="sp-section-title">
                  Timeline
                </h3>
                <ul className="sp-timeline">
                  <li>
                    <span className="sp-tl-what">Detected</span>
                    <span className="sp-tl-when">
                      {" · "}
                      {formatTimelineDateTime(detail.detectedAt)}
                    </span>
                  </li>
                  {detail.acknowledgedAt ? (
                    <li>
                      <span className="sp-tl-what">Noted by you</span>
                      <span className="sp-tl-when">
                        {" · "}
                        {formatTimelineDateTime(detail.acknowledgedAt)}
                      </span>
                    </li>
                  ) : null}
                  {resolvedTimelineText ? (
                    <li
                      className="is-resolved"
                      data-testid="exception-resolve-timeline"
                    >
                      {resolvedTimelineText}
                    </li>
                  ) : null}
                </ul>
              </section>

            </div>

            {resolved && inList ? (
              moreOpenLine ? (
                <div className="drawer-foot sp-foot sp-foot-resolved">
                  <p className="sp-foot-summary" data-testid="panel-more-open">
                    {moreOpenLine}
                  </p>
                </div>
              ) : null
            ) : null}

            {!readOnly && formOpen ? (
              <div className="drawer-foot sp-foot sp-foot-form">
                <div className="sp-actions">
                  <Button
                    variant="secondary"
                    className="sp-cancel"
                    onClick={cancelResolveForm}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    className="sp-resolve-submit"
                    disabled={acting || !online}
                    onClick={resolve}
                  >
                    Resolve item
                  </Button>
                </div>
              </div>
            ) : null}

            {readOnly && !(resolved && inList) ? (
              <div
                className="drawer-foot sp-foot sp-foot-readonly"
                data-testid="panel-readonly-foot"
              >
                <p className="sp-foot-summary">
                  {ended
                    ? `Coaching with ${firstName} has ended. This item is read-only.`
                    : "Resolved items can't be changed."}
                </p>
                <div className="sp-actions">
                  <Button variant="secondary" onClick={requestClose}>
                    Done
                  </Button>
                </div>
              </div>
            ) : null}

            {!readOnly && !formOpen ? (
              <div className="drawer-foot sp-foot" data-testid="panel-actions">
                {acknowledged && detail.acknowledgedAt ? (
                  <div
                    className="sp-state-line"
                    data-testid="panel-noted-state"
                  >
                    <Eye size={16} strokeWidth={1.75} aria-hidden />
                    <span role="status">
                      {notedStateText(detail.acknowledgedAt)}
                    </span>
                    <button
                      type="button"
                      className="sp-state-undo"
                      disabled={acting || !online}
                      onClick={() => void undoNoted()}
                    >
                      Undo
                    </button>
                  </div>
                ) : null}
                <div className="sp-actions">
                  {canRemind ? (
                    <Button
                      variant="secondary"
                      className="sp-remind"
                      disabled={acting || !online || nudgeBlocked}
                      aria-describedby={
                        nudgeLimitText ? "sp-nudge-why" : undefined
                      }
                      onClick={() => void nudge()}
                    >
                      <Bell size={16} strokeWidth={1.75} aria-hidden />
                      <span>{remindLabel}</span>
                    </Button>
                  ) : null}
                  {nudgeLimitText ? (
                    <span id="sp-nudge-why" className="sr-only">
                      {nudgeLimitText}
                    </span>
                  ) : null}
                  {active ? (
                    <Button
                      variant="secondary"
                      className="sp-noted-btn"
                      disabled={acting || !online}
                      onClick={() => void markReviewed()}
                    >
                      Noted, keep open
                    </Button>
                  ) : null}
                  {bulkAvailable ? (
                    <Button variant="tertiary" className="sp-several" onClick={enterBulk}>
                      Resolve several…
                    </Button>
                  ) : null}
                  {acknowledged || active ? (
                    <Button
                      variant="primary"
                      className="sp-resolve"
                      disabled={acting || !online}
                      onClick={openResolveForm}
                    >
                      Resolve…
                    </Button>
                  ) : null}
                </div>
                {moreOpenLine && acknowledged ? (
                  <p className="sp-foot-summary" data-testid="panel-more-open">
                    {moreOpenLine}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </aside>
    {remindersOpen && workspaceRid ? (
      <RemindersDrawer
        relationshipId={workspaceRid}
        traineeName={clientName}
        gender={clientHeader?.traineeProfile?.gender ?? null}
        clientWhatsappE164={clientWhatsappE164}
        timeZone={
          clientHeader
            ? resolveTraineeTimezone(clientHeader).timezone
            : VIEWER_TZ
        }
        ended={Boolean(clientHeader?.endedAt)}
        onClose={() => {
          setRemindersOpen(false);
          // Focus goes back to the Details link; the panel stays open.
          window.setTimeout(() => {
            (detailsLinkRef.current ?? closeRef.current)?.focus();
          }, 0);
        }}
      />
    ) : null}
    </>,
    document.body,
  );
}
