import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, type LucideIcon } from "lucide-react";
import "./card.css";

/** The white card every client page is made of: a title, one link or button, a body. */
export function Card({
  title,
  count,
  tip,
  sub,
  action,
  children,
  className,
  testId,
  level = 2,
}: {
  title: string;
  /** How many there are, beside the title. */
  count?: number;
  /** An `InfoTip` beside the title, for a title that can be read two ways. */
  tip?: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section className={`fc${className ? ` ${className}` : ""}`} data-testid={testId}>
      <header className="fc-h">
        <div className="fc-h-tx">
          {count === undefined && !tip ? (
            <Heading>{title}</Heading>
          ) : (
            <div className="fc-h-n">
              <Heading>{title}</Heading>
              {count === undefined ? null : <span>{count}</span>}
              {tip}
            </div>
          )}
          {sub ? <p>{sub}</p> : null}
        </div>
        {action ? <div className="fc-h-act">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

/** "View all" at the right of a card's title. `label` names it for a screen reader. */
export function CardLink({
  to,
  children,
  label,
  testId,
}: {
  to: string;
  children: ReactNode;
  label?: string;
  testId?: string;
}) {
  return (
    <Link className="fc-link" to={to} aria-label={label} data-testid={testId}>
      {children}
    </Link>
  );
}

export type TileTone = "workout" | "meal" | "checkin" | "attention" | "critical" | "neutral";

export function IconTile({ icon: Icon, tone = "neutral" }: { icon: LucideIcon; tone?: TileTone }) {
  return (
    <span className={`fc-tile is-${tone}`} aria-hidden="true">
      <Icon size={18} strokeWidth={1.9} />
    </span>
  );
}

/**
 * One line in a card. With `to` or `onClick` the whole line is the target and has
 * a chevron; without them it is only read.
 */
export function CardRow({
  lead,
  icon,
  tone,
  title,
  sub,
  end,
  to,
  onClick,
  testId,
}: {
  /** A person's initials, in place of an icon. */
  lead?: ReactNode;
  icon?: LucideIcon;
  tone?: TileTone;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  to?: string;
  onClick?: () => void;
  testId?: string;
}) {
  const body = (
    <>
      {lead}
      {icon ? <IconTile icon={icon} tone={tone} /> : null}
      <span className="fc-row-tx">
        <b>{title}</b>
        {sub ? <span>{sub}</span> : null}
      </span>
      {end ? <span className="fc-row-end">{end}</span> : null}
      {to || onClick ? <ChevronRight className="fc-chev" size={17} aria-hidden /> : null}
    </>
  );
  if (to) {
    return (
      <Link className="fc-row is-open" to={to} data-testid={testId}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className="fc-row is-open" onClick={onClick} data-testid={testId}>
        {body}
      </button>
    );
  }
  return (
    <div className="fc-row" data-testid={testId}>
      {body}
    </div>
  );
}

/** Lines of the card that are still on their way; the words are for a screen reader. */
export function CardLoading({ label = "Loading…", lines = 2 }: { label?: string; lines?: number }) {
  return (
    <div className="fc-skel" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="ui-skel" />
      ))}
    </div>
  );
}

/** Two columns on a desktop: the work on the left, context on the right. */
export function CardColumns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="fc-cols">
      <div className="fc-col">{main}</div>
      <aside className="fc-col">{side}</aside>
    </div>
  );
}
