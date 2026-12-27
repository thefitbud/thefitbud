# F-MFX1-7 · Steps on past days, more history, charts

Task: [F-MFX1-7](../../tasks/MFX-1/F-MFX1-7.md). This file covers **part A**, steps on past days (D-MFX1-26), and [**part C**](#part-c--charts-in-progress), charts in the client's Progress (D-MFX1-28).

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

## Part C · Charts in Progress

The client's Progress shows workouts finished by week, each exercise's best sets and daily steps, from reads that already existed (`GET /strength/relationships/:id`, `GET /me/steps/days`). The coach's page uses the same cards, moved to `apps/mobile/src/components/progress/`: the captures from before and after the move are identical files.

| Section | Shown when | Otherwise |
|---|---|---|
| Training consistency | A workout was planned in the last 4 weeks and at least one was finished in the last 12 | Left out |
| Exercise progress | An exercise has logged sets in the last 12 weeks | Left out |
| Daily steps chart | A day was saved in the last 30 days | The plain row; left out if the read failed or coaching has ended |

### Choices made while building part C (27 Dec 2026)

| # | Choice | Why |
|---|---|---|
| 1 | Consistency waits for a first finished workout. | A new client with a plan would otherwise get a card of zeros, and should see the page as it was. |
| 2 | The chart opens on the newest day with more than 0 steps, then on the newest saved day. | Early in the morning today is often saved as 0. |
| 3 | It opens on 1M when the last 7 days hold nothing, and stays there when a sync adds a recent day. | An empty week would be an empty chart box. The weight chart widens the same way. The range must not change under the client. |
| 4 | A day saved as 0 has a thin mark; a missing day has none. | They mean different things. |
| 5 | At 1W, too, the whole chart takes the tap and is one adjustable control. | One way to use it at both ranges. |
| 6 | The plain row always says "Nothing saved today", and `GET /me/steps/today` is no longer read here. | The row only shows when none of the 30 days, today included, was saved. |
| 7 | The coach's `StepsCard` is shared as it was; the client's chart is its own `StepsChartCard`. | The coach's page must not change, and it has no range, target line or chosen day. |
| 8 | On the client's card a week's date may take a second line. | With large text it was cut to "21 D…". The coach's card is left as it was. |

### Captures (part C)

Expo web on the local demo seed at 393×852 and 320×693, light and dark, with [`capture-progress.mjs`](capture-progress.mjs). It saves 30 days of steps as `aarav.ontrack` first, leaving four days empty and one at 0. No device run: VoiceOver, TalkBack and native taps were not tried.

| State | Files |
|---|---|
| Consistency, exercise row and chart in the page | `6-progress-workouts-*` |
| Exercise sheet, and one exercise | `7-exercise-sheet-*`, `8-exercise-detail-*` |
| 1W as it opens, a chosen day, a missing day | `9-steps-1w-*`, `10-steps-1w-chosen-day-*`, `11-steps-1w-missing-day-*` |
| 1M, and a chosen day | `12-steps-1m-*`, `13-steps-1m-chosen-day-*` |
| No steps in 30 days (`lakshmi.foods`) | `14-no-steps-*` |
| Both reads failed (blocked requests) | `15-reads-failed-*` |
| Coaching ended (`kavya.ended`) | `16-coaching-ended-*` |
| Text enlarged 1.6 times by the script, 320 wide | `17-large-text-*` |
| The coach's page before and after the move | `trainer-before-*`, `trainer-after-*` |
