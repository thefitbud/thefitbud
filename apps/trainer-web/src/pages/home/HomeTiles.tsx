import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import type { CoachAsk, SubscriptionAttentionItem } from "@fitbud/contracts";
import { isPain, sortAsks } from "../../lib/coachAskOrder";

/** A tile's second line; `bad` is for what cannot wait, in red. */
export type TileNote = { text: string; bad?: boolean };

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/** "Deepak, Neha, 4 more": who is behind a number. */
export function whoLine(names: readonly string[]): TileNote {
  const known = [...new Set(names)].map(firstName);
  const shown = known.slice(0, 2);
  const rest = known.length - shown.length;
  return { text: [...shown, ...(rest > 0 ? [`${rest} more`] : [])].join(", ") };
}

/** "4 expired, 2 due soon". */
export function renewalsNote(items: readonly SubscriptionAttentionItem[]): TileNote {
  const expired = items.filter((item) => item.renewalState === "expired").length;
  const due = items.length - expired;
  return {
    text: [expired > 0 ? `${expired} expired` : "", due > 0 ? `${due} due soon` : ""]
      .filter(Boolean)
      .join(", "),
  };
}

/** A question about pain comes before everything else that was asked. */
export function asksNote(
  asks: readonly CoachAsk[],
  nameOf: (relationshipId: string) => string | undefined,
): TileNote {
  const sorted = sortAsks([...asks]);
  const first = sorted[0];
  const name = first ? nameOf(first.relationshipId) : undefined;
  if (first && isPain(first)) {
    return { text: name ? `${firstName(name)} reported pain` : "Someone reported pain", bad: true };
  }
  return whoLine(
    sorted.map((ask) => nameOf(ask.relationshipId)).filter((n): n is string => Boolean(n)),
  );
}

/**
 * One of the four numbers at the top of Home: what it counts, who or how bad, and its
 * full list one click away. Nothing to open (none, still loading) is not a link and
 * takes no Tab stop (DS4). A number that could not be read is a button that tries again.
 */
export function HomeTile({
  label,
  count,
  note,
  href,
  state,
  onRetry,
}: {
  label: string;
  count: number;
  note: TileNote;
  href: string;
  state: "loading" | "failed" | "ready";
  onRetry: () => void;
}) {
  const open = state === "ready" && count > 0;
  const line: TileNote =
    state === "failed"
      ? { text: "Couldn't load. Try again" }
      : count > 0
        ? note
        : { text: "Nothing new" };
  const body = (
    <>
      <span className="home-tile-num">
        {state === "loading" ? (
          <span className="ui-skel" aria-hidden />
        ) : state === "failed" ? (
          "–"
        ) : (
          count
        )}
      </span>
      <span className="home-tile-copy">
        <span className="home-tile-lbl">{label}</span>
        {state === "loading" ? (
          <span className="ui-skel" aria-hidden />
        ) : (
          <span className={`home-tile-note${line.bad ? " is-bad" : ""}`}>{line.text}</span>
        )}
      </span>
      {open ? <ChevronRight className="home-tile-go" size={18} strokeWidth={1.75} aria-hidden /> : null}
    </>
  );
  return open ? (
    <Link className="home-tile" to={href}>
      {body}
    </Link>
  ) : (
    <button type="button" className="home-tile" disabled={state !== "failed"} onClick={onRetry}>
      {body}
    </button>
  );
}
