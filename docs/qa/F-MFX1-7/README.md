# F-MFX1-7 · Steps on past days, more history, charts

Task: [F-MFX1-7](../../tasks/MFX-1/F-MFX1-7.md). This file covers **part A**, steps on past days (D-MFX1-26).

The phone already sent the steps of days spent signed out; Today only ever read today. A past day now shows its own total and bar against the current target, from the client's new read, `GET /me/steps/days`.

| The Steps tile | Shows | Spoken |
|---|---|---|
| A past day with steps | The total and its bar; a check when the target is met | "Steps 7,006 of 8,000" (", done" when met) |
| A past day with nothing saved | "—" | "No steps for this day" |
| A failed read, or an API without the new read | "—" | "Steps unavailable" |
| While another day's week loads | "…" | "Steps loading" |
| A future day | "—" | "Steps unavailable" |

## Choices made while building (27 Dec 2026)

| # | Choice | Why |
|---|---|---|
| 1 | The week is read when a past day is on screen, not on every visit to Today. | Today keeps its own read, and most visits never leave it. |
| 2 | A week already on screen stays while it is read again (returning to it, a settled sync, pull to refresh). | It is the answer for those same dates, so nothing flickers. |
| 3 | Today's number is kept with the date it was read on. | Without it, after midnight the new day could show the old day's number until the server answered. |

## Captures (part A)

Expo web on the local demo seed at 393×852 and 320×693, light and dark: copy, structure, states and values, not native layout. No device run, so nothing was read from Apple Health or Health Connect. The seed has no steps: [`capture.mjs`](capture.mjs) saves a few days as `aarav.ontrack` first, leaving one day empty. The failed read is a blocked request.

| State | Files |
|---|---|
| Today, unchanged | `1-today-*` |
| A past day under the target | `2-past-day-*` |
| A past day that met the target | `3-past-day-target-met-*` |
| A past day with nothing saved | `4-past-day-nothing-saved-*` |
| A past day whose read failed | `5-past-day-read-failed-*` |

The loading state and the future day are covered by `TodayTab.v3.test.tsx`, not captured.
