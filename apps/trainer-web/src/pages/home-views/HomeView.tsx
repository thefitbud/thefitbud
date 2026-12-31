import type { ReactNode, Ref } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { ApiClientError, userFacingMessage } from "@fitbud/api-client";
import { BackLink } from "../../components/BackLink";
import { ErrorState, errorKindFromFailure } from "../../components/StatePanels";
import { useBackTo } from "../../layout/pageScroll";
import "./home-views.css";

/**
 * A full list opened from Home: a tile, or "View all" (D-WEB-42). Every one of them has
 * the same way back, title, line of explanation and white card.
 */
export function HomeView({
  testId,
  title,
  count,
  countLabel,
  sub,
  titleRef,
  children,
}: {
  testId: string;
  title: string;
  count: number;
  /** What the number counts, for a screen reader: "3 clients". */
  countLabel: string;
  sub: string;
  /** Takes the focus when a panel closes and its row is gone. */
  titleRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const goHome = useBackTo("/");
  return (
    <div className="hv-page" data-testid={testId}>
      <BackLink to="/" onClick={goHome}>
        Home
      </BackLink>
      <header className="hv-hdr">
        <h1 className="hv-title" ref={titleRef} tabIndex={-1}>
          {title}
          {count > 0 ? (
            <span className="hv-count" aria-label={countLabel}>
              {count}
            </span>
          ) : null}
        </h1>
        <p className="hv-sub">{sub}</p>
      </header>
      {children}
    </div>
  );
}

/** The card while its rows load: the same height per row, so nothing jumps. */
export function ViewSkeleton({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <div className="hv-card" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="hv-row is-skel" aria-hidden>
          <span className="ui-skel" />
          <span className="ui-skel" />
          <span className="ui-skel" />
        </div>
      ))}
    </div>
  );
}

/** Nothing could be read: why, as far as the answer tells, and a retry. */
export function ViewError({
  title,
  reason,
  onRetry,
}: {
  title: string;
  reason: unknown;
  onRetry: () => void;
}) {
  if (!(reason instanceof ApiClientError)) {
    return <ErrorState title={title} kind="server" onRetry={onRetry} />;
  }
  const message = userFacingMessage(reason);
  return (
    <ErrorState
      title={title}
      message={message}
      kind={errorKindFromFailure({ status: reason.status, code: reason.code, message })}
      requestId={reason.requestId}
      onRetry={onRetry}
    />
  );
}

/** Nobody on the list: what it means, and the way back. */
export function ViewEmpty({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const goHome = useBackTo("/");
  return (
    <section className="hv-card hv-empty" aria-labelledby="hv-empty-title">
      {icon}
      <h2 id="hv-empty-title">{title}</h2>
      <p>{children}</p>
      <Link className="button-tinted" to="/" onClick={goHome}>
        <ChevronLeft size={16} strokeWidth={2} aria-hidden />
        Back to Home
      </Link>
    </section>
  );
}

export type ViewFilterOption<T extends string> = { value: T; label: string; count: number };

/** The filters at the top of a card. One with nobody behind it is left out. */
export function ViewFilters<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  /** The first one is everything, and is always there. */
  options: ReadonlyArray<ViewFilterOption<T>>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="hv-filters" role="group" aria-label={label}>
      {options.map((option, i) =>
        i > 0 && option.count === 0 ? null : (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label} <span>{option.count}</span>
          </button>
        ),
      )}
    </div>
  );
}

/** The rows on screen are older than they look: the last refresh failed. */
export function ViewStale({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <p className="ab-note" role="alert">
      Couldn&apos;t refresh {what} ·{" "}
      <button type="button" className="text-link" onClick={onRetry}>
        Retry
      </button>
    </p>
  );
}
