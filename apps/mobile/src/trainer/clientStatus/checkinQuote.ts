import type { Checkin } from "@fitbud/contracts";

/** The client's own words on a check-in, shortened by the row itself. */
export function checkinQuote(checkin: Checkin): string | null {
  return checkin.answers?.notes?.trim() || null;
}
