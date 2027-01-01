import { afterEach, beforeEach, vi } from "vitest";

/**
 * Fixture copy uses 2026 civil dates and expects the year to be omitted.
 * Product dates show the year outside the current year, so pin Date to 2026.
 * Tests that need another instant still override with setSystemTime.
 */
export const FIXTURE_CLOCK = "2026-12-31T06:30:00.000Z";

export function pinFixtureClock(iso: string = FIXTURE_CLOCK): void {
  const pin = () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
  };
  // Some files build expected copy at module load, before beforeEach runs.
  pin();
  beforeEach(pin);
  afterEach(() => {
    vi.useRealTimers();
  });
}
