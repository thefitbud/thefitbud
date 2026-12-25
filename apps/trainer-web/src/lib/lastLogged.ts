import { formatCivilDate } from "@fitbud/core";
import { daysUntil } from "./checkinDue";

/** From this many days without a log, attention rows say so. */
const QUIET_AFTER_DAYS = 3;

/**
 * The client's latest log for the Clients list: "Logged today", "Logged
 * yesterday", then the day itself. Undefined (an older API) says nothing.
 */
export function lastLoggedText(
  lastLoggedOn: string | null | undefined,
  today: string,
): string | null {
  if (lastLoggedOn === undefined) return null;
  if (lastLoggedOn === null) return "Nothing logged yet";
  const days = daysUntil(lastLoggedOn, today);
  if (days === null) return null;
  // A client ahead of the coach's time zone can already be on tomorrow's date.
  if (days >= 0) return "Logged today";
  if (days === -1) return "Logged yesterday";
  return `Last logged ${formatCivilDate(lastLoggedOn)}`;
}

/** "nothing logged since Fri 20 Nov", only once a client has gone quiet. */
export function quietSinceText(
  lastLoggedOn: string | null | undefined,
  today: string,
): string | null {
  if (lastLoggedOn === undefined) return null;
  if (lastLoggedOn === null) return "nothing logged yet";
  const days = daysUntil(lastLoggedOn, today);
  if (days === null || days > -QUIET_AFTER_DAYS) return null;
  return `nothing logged since ${formatCivilDate(lastLoggedOn)}`;
}
