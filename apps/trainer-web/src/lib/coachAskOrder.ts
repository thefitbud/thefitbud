import type { CoachAsk } from "@fitbud/contracts";

export function isPain(ask: CoachAsk): boolean {
  return ask.topic === "pain";
}

/** Pain first (until answered), then newest: the same on Home and in the full list. */
export function sortAsks(asks: CoachAsk[]): CoachAsk[] {
  return [...asks].sort(
    (a, b) => Number(isPain(b)) - Number(isPain(a)) || b.askedAt.localeCompare(a.askedAt),
  );
}
