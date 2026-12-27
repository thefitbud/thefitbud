const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-10" for a civil date. */
export function monthKey(localDate: string): string {
  return localDate.slice(0, 7);
}

/** "October", or "October 2025" outside this year. */
export function monthHeading(localDate: string, now: Date): string {
  const year = Number(localDate.slice(0, 4));
  const month = MONTHS[Number(localDate.slice(5, 7)) - 1] ?? "";
  return year === now.getFullYear() ? month : `${month} ${year}`;
}
