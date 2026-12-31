import type { MouseEvent, ReactNode, Ref } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { avatarToneClass, initials } from "./panelModel";

export type PanelNav = {
  /** Zero-based index of the item on screen. */
  index: number;
  total: number;
  /** Item on screen is handled and more are open: › is the next step (RP-04). */
  nextSuggested?: boolean;
  onPrev: () => void;
  onNext: () => void;
};

/** Whose items these are (D-WEB-41): the client, what to do for them, and ✕. */
export function PanelHeader({
  clientName,
  loading = false,
  meta,
  actions,
  closeRef,
  onClose,
  clientHref,
  onLeave,
}: {
  clientName: string;
  /** The client is not known yet: a quiet shape stands where the name goes. */
  loading?: boolean;
  meta: string;
  /** Add note and WhatsApp: about the client, whichever item is on screen. */
  actions?: ReactNode;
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
  const avatar = (
    <span className={`${avatarToneClass(clientName)} sp-avatar`} aria-hidden="true">
      {initials(clientName)}
    </span>
  );
  return (
    <header className="sp-head">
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
          className="sp-who"
          to={clientHref}
          onClick={onLeave}
          data-testid="panel-client-link"
        >
          {avatar}
          <span className="sp-who-tx">
            <span className="sp-name-row">
              <h2 className="sp-name">{clientName}</h2>
              <ChevronRight size={16} strokeWidth={2} aria-hidden />
            </span>
            {meta ? <span className="sp-meta">{meta}</span> : null}
          </span>
        </Link>
      ) : (
        <div className="sp-who">
          {avatar}
          <div className="sp-who-tx">
            <h2 className="sp-name">{clientName}</h2>
            {meta ? <p className="sp-meta">{meta}</p> : null}
          </div>
        </div>
      )}
      {actions}
      <button
        ref={closeRef}
        type="button"
        className="sp-icon-btn sp-close"
        onClick={onClose}
        aria-label="Close"
      >
        <X size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </header>
  );
}

/** ‹ 1 of 9 ›. One item has no pager: there is nowhere to step to. */
export function PanelPager({ nav }: { nav: PanelNav | null }) {
  if (!nav || nav.total < 2) return null;
  return (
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
        className={nav.nextSuggested ? "sp-icon-btn is-suggested" : "sp-icon-btn"}
        aria-label="Next item"
        disabled={nav.index >= nav.total - 1}
        onClick={nav.onNext}
      >
        <ChevronRight size={18} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
