import type { MouseEvent, Ref } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { ExceptionSeverity } from "@fitbud/contracts";
import { StatusChip } from "../StatusChip";
import { avatarToneClass, initials } from "./panelModel";

export type PanelNav = {
  /** Zero-based index of the item on screen. */
  index: number;
  total: number;
  /** Per-item state for the progress dashes, in list order. */
  resolved: readonly boolean[];
  resolvedCount: number;
  /** Item on screen is handled and more are open: › is the next step (RP-04). */
  nextSuggested?: boolean;
  onPrev: () => void;
  onNext: () => void;
};

/**
 * Side panel v3 header (frame 02): avatar, name and meta, prev/next with
 * "n of m", close; progress dashes with the state chip on the right.
 */
export function PanelHeader({
  clientName,
  loading = false,
  meta,
  nav,
  severity,
  currentResolved,
  closeRef,
  onClose,
  clientHref,
  onLeave,
}: {
  clientName: string;
  /** The client is not known yet: a quiet shape stands where the name goes. */
  loading?: boolean;
  meta: string;
  nav: PanelNav | null;
  severity: ExceptionSeverity | null;
  currentResolved: boolean;
  closeRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  /**
   * The client page (D-W13-21): the avatar and name are a visible link, so
   * Open client, Adjust plan and Client settings live there, not in the panel.
   */
  clientHref?: string | null;
  /** A plain click on the name leaves the panel (DR1 closing flag). */
  onLeave?: (ev: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const showResolvedChip = Boolean(nav && currentResolved);
  // One item: no pager and no dashes, there is nowhere to step to.
  const stepper = Boolean(nav && nav.total > 1);
  return (
    <header className="sp-head">
      <div className="sp-head-row">
        {loading ? (
          <div className="sp-head-wait">
            <span className="ui-skel" />
            <h2 className="sp-name">
              <span className="ui-skel" />
              <span className="sr-only">Loading</span>
            </h2>
          </div>
        ) : clientHref ? (
          <Link
            className="sp-who-link"
            to={clientHref}
            onClick={onLeave}
            data-testid="panel-client-link"
          >
            <span
              className={`${avatarToneClass(clientName)} sp-avatar`}
              aria-hidden="true"
            >
              {initials(clientName)}
            </span>
            <span className="sp-head-who">
              <span className="sp-name-row">
                <h2 className="sp-name">{clientName}</h2>
                <ChevronRight
                  className="sp-name-chev"
                  size={16}
                  strokeWidth={2}
                  aria-hidden
                />
              </span>
              {meta ? <span className="sp-meta">{meta}</span> : null}
            </span>
          </Link>
        ) : (
          <>
            <span
              className={`${avatarToneClass(clientName)} sp-avatar`}
              aria-hidden="true"
            >
              {initials(clientName)}
            </span>
            <div className="sp-head-who">
              <h2 className="sp-name">{clientName}</h2>
              {meta ? <p className="sp-meta">{meta}</p> : null}
            </div>
          </>
        )}
        {nav && stepper ? (
          <div className="sp-nav" role="group" aria-label="Items for this client">
            <button
              type="button"
              className="sp-icon-btn"
              aria-label="Previous item"
              disabled={nav.index <= 0}
              onClick={nav.onPrev}
            >
              <ChevronLeft size={18} strokeWidth={1.75} aria-hidden />
            </button>
            <span className="sp-count" aria-live="polite">
              {nav.index + 1} of {nav.total}
            </span>
            <button
              type="button"
              className={
                nav.nextSuggested ? "sp-icon-btn is-suggested" : "sp-icon-btn"
              }
              aria-label="Next item"
              disabled={nav.index >= nav.total - 1}
              onClick={nav.onNext}
            >
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        ) : null}
        <button
          ref={closeRef}
          type="button"
          className="sp-icon-btn sp-close"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      {stepper || severity || showResolvedChip ? (
        <div className="sp-head-progress">
          {nav && stepper ? (
            <ol className="sp-dashes" aria-hidden="true">
              {nav.resolved.map((done, i) => (
                <li
                  key={i}
                  className={[
                    "sp-dash",
                    i === nav.index ? "is-current" : "",
                    done ? "is-resolved" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
              ))}
            </ol>
          ) : (
            <span />
          )}
          {showResolvedChip && nav ? (
            <span className="status-chip status-chip-positive sp-resolved-chip">
              <Check size={14} strokeWidth={2} aria-hidden="true" />
              <span>
                {nav.resolvedCount} of {nav.total} resolved
              </span>
            </span>
          ) : severity && !currentResolved ? (
            <StatusChip kind="severity" value={severity} />
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
