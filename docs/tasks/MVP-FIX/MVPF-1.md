---
id: MVPF-1
title: "Review panel: the Window row shows the day of the due moment, not the planned day"
batch: MVP-FIX
depends_on: []
lane: web
files_owned:
  - apps/trainer-web/src/components/ExceptionDrawer.tsx (`windowLine` only)
  - apps/trainer-web/src/components/ExceptionDrawer.test.tsx (new `windowLine` cases only)
frames: []
model: sonnet
size: S
---
## Outcome
In the trainer web review panel, a meal whose logging window ends after midnight reads "Due by 2:30 am Thu 3 Dec", not "Due by 2:30 am Wed 2 Dec".

## Context
- W14 follow-up (`docs/specs/batches/W14.md`, Build-6 Follow-ups): "Review panel 'Window' row takes the date from the planned day and the time from the due moment (`ExceptionDrawer.tsx` `windowLine()`), so meals whose window ends after midnight show the wrong day."
- More likely after MFX-2-1b (D-MFX2-3: window end = planned time + confirmation hours, so a 20:30 dinner with 6 h ends at 02:30 next day).

## Gap list (main at `35e9974a`)
- `windowLine` (`ExceptionDrawer.tsx:304-318`) builds `day` from `details.localDate` and `clock` from `dueIso` in `VIEWER_TZ`, then joins them.

## Acceptance criteria
- [ ] When `dueIso` is present and the clock is not exactly 12:00 am, the day shown is the calendar day of `dueIso` in `VIEWER_TZ` (same zone as the clock), formatted like the existing day ("Wed 2 Dec").
- [ ] Workouts keep "Due by end of {planned day}". The existing "12:00 am → Due by end of {planned day}" rule and the no-`dueIso` branches are unchanged.
- [ ] No other function, copy or layout in the drawer changes.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass (trainer-web at least: `pnpm --filter @fitbud/trainer-web test`).

## Tests to add
- Meal, `localDate` 2026-12-02, `dueIso` = 02:30 on 3 Dec in the test run's `VIEWER_TZ` (`VIEWER_TZ` is read from `Intl` at module load, so build `dueIso` from that zone or stub `Intl` before import; the test must pass in UTC and in Asia/Kolkata) → day is Thu 3 Dec.
- Meal due the same day → unchanged string.
- Workout → "Due by end of …" unchanged.

## Out of scope / stop
- Product rules in `AGENTS.md`. No API, contract or mobile change. Stop and report if the fix needs a file outside `files_owned`.
- No device run. Visual capture not needed (one text row); the unit tests are the evidence.
