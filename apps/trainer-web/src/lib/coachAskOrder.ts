import type { CoachAsk } from "@fitbud/contracts";
import { formatCivilDate, labelFor } from "@fitbud/core";

export function isPain(ask: CoachAsk): boolean {
  return ask.topic === "pain";
}

/** Pain first (until answered), then newest: the same on Home and in the full list. */
export function sortAsks(asks: CoachAsk[]): CoachAsk[] {
  return [...asks].sort(
    (a, b) => Number(isPain(b)) - Number(isPain(a)) || b.askedAt.localeCompare(a.askedAt),
  );
}

/** What the client asked about: "Lunch", "Mobility + walk". */
export function askItemLabel(ask: CoachAsk): string {
  return ask.itemLabel?.trim() || labelFor("coach_ask_item_type", ask.itemType) || "an item";
}

/** The day of that item: "Sun 27 Dec". */
export function askDateLabel(ask: CoachAsk): string | null {
  return ask.itemDate ? formatCivilDate(ask.itemDate) : null;
}
