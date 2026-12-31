import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  AlertCircle,
  Check,
  ClipboardCheck,
  Dumbbell,
  Utensils,
  X,
} from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { labelFor } from "@fitbud/core";
import {
  BULK_RESOLVE_MAX_ITEMS,
  type BulkResolveItemResult,
  type BulkResolveOutcome,
  type Exception,
} from "@fitbud/contracts";
import { apiClient } from "../../lib/api";
import { createIdempotencyKey } from "../../lib/idempotency";
import { Button } from "../Button";
import { Button as UiButton, ErrorState, Modal, ModalCancel } from "../ui";
import { StatusChip } from "../StatusChip";
import { NextSteps, type NextClient } from "./NextSteps";
import { itemShortLabel } from "./panelModel";
import { ResolveForm, type ResolveOutcomeOption } from "./ResolveForm";
import {
  BULK_CONFIRM_ABOVE,
  BULK_UNDO_MS,
  bulkResultSummary,
  bulkRowSubline,
  compatibleIds,
  isBulkCompatible,
  itemsLabel,
  stillOpenText,
} from "./bulkModel";

function SourceIcon({ type }: { type: Exception["sourceEntityType"] }) {
  const props = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;
  if (type === "workout_assignment") return <Dumbbell {...props} />;
  if (type === "meal_assignment") return <Utensils {...props} />;
  return <ClipboardCheck {...props} />;
}

type Phase =
  | { kind: "select" }
  /** Three or fewer selected: outcome and note inline in the panel. */
  | { kind: "form" }
  /** More than three selected: the confirm dialog (DS2). */
  | { kind: "confirm" }
  | {
      kind: "result";
      /** Items as they were when the trainer confirmed, in panel order. */
      snapshot: Exception[];
      results: Array<BulkResolveItemResult & { bulkId: string | null }>;
      /** One for each call it took; Undo takes them all back. */
      bulkIds: string[];
      outcome: BulkResolveOutcome;
      /** The ids the trainer selected, restored by Undo. */
      selectedIds: string[];
    };

const TOO_LATE = "Too late to undo. These items stay resolved.";

type Focus = "select-all" | "bar-resolve" | "undo" | "after";

/**
 * Z7-8 bulk side panel (DS2 frames): one client's compatible open items with
 * checkboxes, one outcome and note, per-item results and a 5 s Undo with the
 * next step beside it. Any number can be chosen: one call takes 50, so a longer
 * choice goes out as several (D-WEB-48). Pain and other individual-only items keep
 * an empty, disabled box.
 * Renders the panel body and footer; the drawer hides it for ended clients.
 */
export function BulkPanel<T extends BulkResolveOutcome>({
  relationshipId,
  firstName,
  items,
  initialSelectedId,
  outcomes,
  defaultOutcome,
  online,
  escapeRef,
  onExit,
  onOpenItem,
  onResolved,
  onRestored,
  onEnded,
  onClose,
  nextClient = null,
  listRefreshFailed = false,
  titleFor = itemShortLabel,
}: {
  relationshipId: string;
  firstName: string;
  /** This client's open items, as the panel lists them. */
  items: readonly Exception[];
  /** Item on screen when bulk mode opened; preselected when compatible. */
  initialSelectedId: string | null;
  outcomes: readonly ResolveOutcomeOption<T>[];
  defaultOutcome: T;
  online: boolean;
  /** The drawer asks first on Escape; true when the dialog took it. */
  escapeRef: MutableRefObject<(() => boolean) | null>;
  /** Leave bulk mode back to the item view. */
  onExit: () => void;
  onOpenItem: (id: string) => void;
  /** After a bulk resolve answered: refresh the list and Home. */
  onResolved: () => void;
  /** After Undo restored the items. */
  onRestored: () => void;
  /** A write came back RELATIONSHIP_ENDED. */
  onEnded: () => void;
  onClose: () => void;
  /** The client to go on with once nothing is left for this one. */
  nextClient?: NextClient | null;
  /** The drawer could not reload this client's items after a write. */
  listRefreshFailed?: boolean;
  /**
   * Row title (W13-13): the same title the single item shows, e.g.
   * "Overdue meal · Dinner · Tue 24 Nov", so rows can be told apart.
   */
  titleFor?: (item: Exception) => string;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => {
    const first = items.find((item) => item.id === initialSelectedId);
    return new Set(first && isBulkCompatible(first) ? [first.id] : []);
  });
  const [phase, setPhase] = useState<Phase>({ kind: "select" });
  const [outcome, setOutcome] = useState<T>(defaultOutcome);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<Focus | null>("select-all");
  /** One key per call, by what it asks for, reused on retry (AGENTS.md). */
  const keysRef = useRef(new Map<string, string>());
  const undoingRef = useRef(false);
  /** The server takes Undo until this moment, and not a second longer. */
  const undoUntilRef = useRef(0);
  /** Undo failed and the words on screen say to press it again. */
  const undoFailedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const compatible = useMemo(() => compatibleIds(items), [items]);
  // Keep only ids that are still open and compatible (the list refreshes).
  const selectedIds = useMemo(
    () => compatible.filter((id) => selected.has(id)),
    [compatible, selected],
  );
  const count = selectedIds.length;
  const allSelected = count > 0 && count === compatible.length;
  // DS2: compatible items first, individual-only rows last (stable order).
  const orderedItems = useMemo(
    () => [
      ...items.filter(isBulkCompatible),
      ...items.filter((item) => !isBulkCompatible(item)),
    ],
    [items],
  );

  // Move focus to the control the new state shows, never to <body>.
  useLayoutEffect(() => {
    const want = pendingFocusRef.current;
    const root = rootRef.current;
    if (!want || !root) return;
    const target =
      want === "select-all"
        ? root.querySelector<HTMLElement>(".sp-bulk-all button")
        : want === "bar-resolve"
          ? root.querySelector<HTMLElement>(".sp-bulk-bar .button-primary")
          : want === "undo"
            ? root.querySelector<HTMLElement>(".sp-bulk-undo")
            : root.querySelector<HTMLElement>(".sp-next .button-primary");
    if (target) {
      pendingFocusRef.current = null;
      target.focus();
    }
  });

  const cancelConfirm = useCallback(() => {
    pendingFocusRef.current = "bar-resolve";
    setPhase({ kind: "select" });
    setError(null);
  }, []);

  escapeRef.current = () => {
    if (phase.kind === "confirm" && !acting) {
      cancelConfirm();
      return true;
    }
    return phase.kind === "confirm";
  };
  useEffect(
    () => () => {
      escapeRef.current = null;
    },
    [escapeRef],
  );

  // Undo is offered for 5 s from the answer, then the button is gone.
  useEffect(() => {
    if (!undoOpen) return;
    const id = window.setTimeout(() => {
      if (undoingRef.current) return;
      if (
        rootRef.current?.contains(document.activeElement) &&
        document.activeElement?.classList.contains("sp-bulk-undo")
      ) {
        pendingFocusRef.current = "after";
      }
      setUndoOpen(false);
      // Without the button, "try again" would send the trainer nowhere.
      if (undoFailedRef.current) setError(TOO_LATE);
    }, BULK_UNDO_MS);
    return () => window.clearTimeout(id);
  }, [undoOpen]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(new Set(allSelected ? [] : compatible));
  }

  function clear() {
    setSelected(new Set());
    pendingFocusRef.current = "select-all";
  }

  function startResolve() {
    if (count === 0) return;
    setError(null);
    setPhase({ kind: count > BULK_CONFIRM_ABOVE ? "confirm" : "form" });
  }

  function cancelForm() {
    setPhase({ kind: "select" });
    setError(null);
    pendingFocusRef.current = "bar-resolve";
  }

  function keyFor(what: string): string {
    const key = keysRef.current.get(what) ?? createIdempotencyKey();
    keysRef.current.set(what, key);
    return key;
  }

  /** The words for a failed call, or null when the panel already moved on. */
  function failure(err: unknown, what: string, fallback: string): string | null {
    if (!(err instanceof ApiClientError)) return fallback;
    if (err.code === "RELATIONSHIP_ENDED") {
      onEnded();
      return null;
    }
    // An expired key never replays: the next try needs a new one.
    if (err.code === "IDEMPOTENCY_KEY_EXPIRED") keysRef.current.delete(what);
    return userFacingMessage(err);
  }

  async function submit() {
    if (count === 0 || acting) return;
    const ids = selectedIds;
    const noteText = note.trim() || null;
    setActing(true);
    setError(null);
    const calls = [];
    for (let at = 0; at < ids.length; at += BULK_RESOLVE_MAX_ITEMS) {
      const exceptionIds = ids.slice(at, at + BULK_RESOLVE_MAX_ITEMS);
      calls.push({
        exceptionIds,
        what: JSON.stringify({ ids: exceptionIds, outcome, note: noteText }),
      });
    }
    // Together, so that one Undo is still in time for all of them.
    const answers = await Promise.allSettled(
      calls.map(({ exceptionIds, what }) =>
        apiClient.bulkResolveExceptions(
          { relationshipId, exceptionIds, outcome, note: noteText },
          keyFor(what),
        ),
      ),
    );
    if (!mountedRef.current) return;
    setActing(false);

    const done = [];
    let failed: { err: unknown; what: string } | null = null;
    let failedCount = 0;
    for (const [index, answer] of answers.entries()) {
      const call = calls[index]!;
      if (answer.status === "fulfilled") {
        keysRef.current.delete(call.what);
        done.push(answer.value);
      } else {
        failed ??= { err: answer.reason, what: call.what };
        failedCount += call.exceptionIds.length;
      }
    }
    // Nothing proves why it failed; the same key is reused on retry.
    const words = failed ? failure(failed.err, failed.what, "Could not resolve these items.") : null;
    if (failed && words === null) return;
    if (done.length === 0) {
      setError(words);
      return;
    }
    if (failed) {
      setError(`${itemsLabel(failedCount)} could not be resolved and ${failedCount === 1 ? "is" : "are"} still open. ${words}`);
    }
    const bulkIds = done.flatMap((res) => (res.bulkId && res.resolvedCount > 0 ? [res.bulkId] : []));
    setPhase({
      kind: "result",
      snapshot: orderedItems.slice(),
      results: done.flatMap((res) => res.items.map((item) => ({ ...item, bulkId: res.bulkId }))),
      bulkIds,
      outcome,
      selectedIds: ids,
    });
    undoUntilRef.current = Date.now() + BULK_UNDO_MS;
    undoFailedRef.current = false;
    setUndoOpen(bulkIds.length > 0);
    pendingFocusRef.current = bulkIds.length > 0 ? "undo" : "after";
    setNote("");
    onResolved();
  }

  async function undo() {
    if (phase.kind !== "result" || phase.bulkIds.length === 0 || undoingRef.current) return;
    const { bulkIds, selectedIds: restoredSelection } = phase;
    undoingRef.current = true;
    setUndoing(true);
    setError(null);
    const answers = await Promise.allSettled(
      bulkIds.map((bulkId) => apiClient.undoBulkResolveExceptions(bulkId, keyFor(bulkId))),
    );
    undoingRef.current = false;
    if (!mountedRef.current) return;
    setUndoing(false);

    const failed = answers.flatMap((answer, index) => {
      if (answer.status === "fulfilled") return [];
      const err: unknown = answer.reason;
      if (err instanceof ApiClientError && err.code === "BULK_ALREADY_UNDONE") return [];
      return [{ err, bulkId: bulkIds[index]! }];
    });
    const first = failed[0];
    if (first) {
      const expired = failed.every(
        ({ err }) => err instanceof ApiClientError && err.code === "undo_expired",
      );
      const words = expired ? TOO_LATE : failure(first.err, first.bulkId, "Could not undo.");
      if (words === null) return;
      // An answer that took longer than the 5 s leaves no time to try again.
      const late = expired || Date.now() >= undoUntilRef.current;
      undoFailedRef.current = !late;
      setError(
        !late
          ? words
          : failed.length === bulkIds.length
            ? TOO_LATE
            : "Too late to undo some of these. They stay resolved.",
      );
      if (failed.length === bulkIds.length) {
        if (late) {
          setUndoOpen(false);
          pendingFocusRef.current = "after";
        }
        return;
      }
      if (!late) {
        // The rest is open again; these keep their Undo, and the server says when it is too late.
        const left = failed.map(({ bulkId }) => bulkId);
        const kept = phase.results.filter(
          (r) => r.status !== "resolved" || (r.bulkId !== null && left.includes(r.bulkId)),
        );
        const still = kept.filter((r) => r.status === "resolved").length;
        setPhase({ ...phase, bulkIds: left, results: kept });
        setError(
          `${itemsLabel(still)} could not be restored and ${still === 1 ? "is" : "are"} still resolved. Press Undo to try again.`,
        );
        pendingFocusRef.current = "undo";
        onRestored();
        return;
      }
    }
    setUndoOpen(false);
    setSelected(new Set(restoredSelection));
    setPhase({ kind: "select" });
    pendingFocusRef.current = "select-all";
    onRestored();
  }

  if (phase.kind === "result") {
    const byId = new Map(phase.results.map((r) => [r.id, r]));
    const resolvedCount = phase.results.filter(
      (r) => r.status === "resolved",
    ).length;
    const summary = bulkResultSummary(phase.results, phase.snapshot);
    const doneIds = new Set(phase.results.map((r) => r.id));
    const stillOpen = items.filter((item) => !doneIds.has(item.id));
    const nextOpen = stillOpen[0] ?? null;
    const resultOutcome =
      outcomes.find((o) => o.id === phase.outcome)?.label ??
      labelFor("resolve_outcome", phase.outcome);
    return (
      <div ref={rootRef} className="sp-bulk">
        {/* Its own element, so the result starts at its top. */}
        <div key="result" className="drawer-body sp-body">
          {summary ? (
            <p
              className="sp-notice sp-bulk-partial"
              role="status"
              data-testid="bulk-summary"
            >
              <AlertCircle size={18} strokeWidth={1.75} aria-hidden />
              <span>{summary}</span>
            </p>
          ) : null}
          {error ? <ErrorState>{error}</ErrorState> : null}
          {listRefreshFailed ? (
            <p className="form-error" role="alert" data-testid="bulk-list-refresh-failed">
              Couldn't refresh the list.
            </p>
          ) : null}
          <section className="sp-section" aria-labelledby="sp-bulk-result">
            <h3 id="sp-bulk-result" className="sp-section-title">
              Result
            </h3>
            <ul className="sp-bulk-list" data-testid="bulk-result-list">
              {phase.snapshot.map((item) => {
                const r = byId.get(item.id);
                return (
                  <li key={item.id} className="sp-bulk-row sp-bulk-row-inner">
                    <span className="sp-bulk-mark" aria-hidden>
                      {r?.status === "resolved" ? (
                        <Check size={18} strokeWidth={2} className="is-ok" />
                      ) : r ? (
                        <X size={18} strokeWidth={1.75} className="is-skip" />
                      ) : (
                        <span className="sp-bulk-box is-off" />
                      )}
                    </span>
                    <span className="sp-bulk-icon">
                      <SourceIcon type={item.sourceEntityType} />
                    </span>
                    <span className="sp-bulk-text">
                      <span className="sp-bulk-title">
                        {titleFor(item)}
                      </span>
                      <span className="sp-bulk-sub">
                        {bulkRowSubline(item)}
                      </span>
                    </span>
                    {r?.status === "resolved" ? (
                      <span className="sr-only">Resolved</span>
                    ) : r?.status === "skipped" ? (
                      <span className="status-chip status-chip-neutral sp-bulk-chip">
                        {r.reason === "already_resolved"
                          ? "Already resolved"
                          : r.reason === "not_found"
                            ? "No longer exists"
                            : "Resolve on its own"}
                      </span>
                    ) : (
                      <StatusChip kind="severity" value={item.severity} />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
        {undoOpen ? (
          <div className="sp-undo-bar">
            <div
              className="sp-bulk-toast"
              role="status"
              data-testid="bulk-undo-toast"
            >
              <span className="sp-bulk-countdown" aria-hidden />
              <span className="sp-bulk-toast-text">
                {itemsLabel(resolvedCount)} resolved · {resultOutcome}
              </span>
              <button
                type="button"
                className="sp-bulk-undo"
                disabled={undoing}
                onClick={() => void undo()}
              >
                Undo
              </button>
            </div>
          </div>
        ) : null}
        <NextSteps
          text={stillOpenText(stillOpen)}
          nextItem={
            nextOpen
              ? { label: itemShortLabel(nextOpen), onOpen: () => onOpenItem(nextOpen.id) }
              : null
          }
          nextClient={nextClient}
          onClose={onClose}
        />
      </div>
    );
  }

  const selectedItems = items.filter(
    (item) => selected.has(item.id) && isBulkCompatible(item),
  );
  const formOpen = phase.kind === "form";

  return (
    <div ref={rootRef} className="sp-bulk">
      <div className="drawer-body sp-body">
        {listRefreshFailed ? (
          <p className="form-error" role="alert" data-testid="bulk-list-refresh-failed">
            Couldn't refresh the list.
          </p>
        ) : null}
        {error && phase.kind !== "confirm" ? <ErrorState>{error}</ErrorState> : null}
        {formOpen ? (
          <ResolveForm
            outcomes={outcomes}
            outcome={outcome}
            onOutcome={setOutcome}
            note={note}
            onNote={setNote}
            autoFocus
          />
        ) : null}
        <section className="sp-section" aria-labelledby="sp-bulk-open">
          <h3 id="sp-bulk-open" className="sp-section-title">
            Open items
          </h3>
          <div className="sp-bulk-all">
            <span
              className="sp-bulk-all-count"
              aria-live="polite"
              data-testid="bulk-count"
            >
              {count} of {compatible.length} selected
            </span>
            <UiButton
              variant="ghost"
              size="sm"
              disabled={compatible.length === 0 || formOpen}
              onClick={toggleAll}
            >
              {allSelected ? "Clear selection" : "Select all"}
            </UiButton>
          </div>
          <ul className="sp-bulk-list" data-testid="bulk-select-list">
            {orderedItems.map((item) => {
              const ok = isBulkCompatible(item);
              const on = ok && selected.has(item.id);
              const inner = (
                <>
                  <span className="sp-bulk-mark">
                    {ok ? (
                      <input
                        type="checkbox"
                        className="ui-tick"
                        checked={on}
                        disabled={formOpen}
                        onChange={() => toggle(item.id)}
                      />
                    ) : (
                      <span className="sp-bulk-box is-off" aria-hidden />
                    )}
                  </span>
                  <span className="sp-bulk-icon">
                    <SourceIcon type={item.sourceEntityType} />
                  </span>
                  <span className="sp-bulk-text">
                    <span className="sp-bulk-title">
                      {titleFor(item)}
                    </span>
                    <span className="sp-bulk-sub">{bulkRowSubline(item)}</span>
                  </span>
                  <StatusChip kind="severity" value={item.severity} />
                </>
              );
              return (
                <li
                  key={item.id}
                  className={on ? "sp-bulk-row is-on" : "sp-bulk-row"}
                >
                  {ok ? (
                    <label className="sp-bulk-row-inner">{inner}</label>
                  ) : (
                    <div className="sp-bulk-row-inner is-individual">
                      {inner}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {formOpen ? (
        <div className="drawer-foot sp-foot sp-foot-form">
          <div className="sp-actions">
            <Button
              variant="secondary"
              className="sp-cancel"
              onClick={cancelForm}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              className="sp-resolve-submit"
              disabled={acting || !online || count === 0}
              onClick={() => void submit()}
            >
              Resolve {itemsLabel(count)}
            </Button>
          </div>
          <p className="drawer-helper">
            The same outcome and note go on every item. You can undo for 5
            seconds after.
          </p>
        </div>
      ) : (
        <div className="drawer-foot sp-foot sp-bulk-foot">
          <div className="sp-bulk-bar" role="group" aria-label="Selected items">
            <span className="sp-bulk-bar-count">
              {count === 0 ? "Nothing selected" : `${count} selected`}
            </span>
            {count > 0 ? (
              <button type="button" className="sp-bulk-bar-btn" onClick={clear}>
                Clear
              </button>
            ) : (
              <button
                type="button"
                className="sp-bulk-bar-btn"
                onClick={onExit}
              >
                Back
              </button>
            )}
            <Button
              variant="primary"
              disabled={count === 0 || acting || !online}
              onClick={startResolve}
            >
              Resolve {itemsLabel(count)}…
            </Button>
          </div>
          <p className="drawer-helper">
            Only missed workouts, meals and check-ins can be resolved together.
            Noted, keep open still applies to {firstName} as a whole.
          </p>
        </div>
      )}

      <Modal
        open={phase.kind === "confirm"}
        onClose={cancelConfirm}
        title={`Resolve ${itemsLabel(count)} for ${firstName}?`}
        busy={acting}
        error={error}
        footerNote="You can undo for 5 seconds after."
        testId="bulk-confirm"
        footer={
          <>
            <ModalCancel />
            <UiButton disabled={acting || !online} onClick={() => void submit()}>
              {acting ? "Resolving…" : `Resolve ${itemsLabel(count)}`}
            </UiButton>
          </>
        }
      >
        <div className="ui-form">
          <p className="sp-bulk-text-line">
            The same outcome and note go on every item. {firstName} can&apos;t log these days
            late once they&apos;re resolved.
          </p>
          <ul className="sp-bulk-dialog-list">
            {selectedItems.map((item) => (
              <li key={item.id}>
                <SourceIcon type={item.sourceEntityType} />
                <span>{titleFor(item)}</span>
              </li>
            ))}
          </ul>
          <ResolveForm
            outcomes={outcomes}
            outcome={outcome}
            onOutcome={setOutcome}
            note={note}
            onNote={setNote}
            autoFocus
          />
        </div>
      </Modal>
    </div>
  );
}
