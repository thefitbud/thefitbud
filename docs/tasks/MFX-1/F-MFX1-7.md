---
id: F-MFX1-7
title: "Client app: steps on past days, 30 days of step history, workout and steps charts in Progress"
batch: MFX-1 follow-up
depends_on: []
lane: mobile (plus one small API read and one privacy line)
parts: A, then B, then C (three PRs, in this order)
model: sonnet
size: A = S-M, B = S-M, C = M
---
Asked for by Firoz on 27 Dec 2026. Everything below is decided (D-MFX1-26 to D-MFX1-29 in [DECISIONS.md](DECISIONS.md)); nothing is waiting on an answer. Checked against `main` at `1020e036`.

**Nothing is built yet.** Mobile only: do not touch `apps/trainer-web`.

## Outcome
1. A client who was signed out for two days signs in again, goes back to those days on Today, and sees their steps.
2. A client who was away for longer, or connects steps for the first time, gets up to 30 days of steps.
3. A client sees their workouts and steps as charts in Progress, in the same style as the coach's view of the client.

## What happens today
- On launch and each time the app comes to the front, the phone reads the last 7 days from Apple Health or Health Connect and saves each day with `PUT /me/steps/days/:localDate` (`apps/mobile/src/lib/health/`). Days spent signed out are included. This works.
- `apps/mobile/src/trainee/TodayTab.tsx` gives the Steps tile `{ status: "unavailable" }` whenever the day is not today, so every past day shows "—".
- A client can only read `GET /me/steps/today`. The read over several days, `GET /steps/relationships/:id`, is for the trainer.
- `GET /strength/relationships/:id` already allows the client to read their own workouts. The mobile client app just doesn't use it.
- The trainer's client page already has the charts: `ConsistencyCard` and `StepsCard` in `apps/mobile/src/trainer/clientStatus/ProgressTab.tsx`, and `ExerciseProgressSheet.tsx` with `strengthModel.ts` beside it.

---

## Part A · Steps on past days (one PR)

**API**
- `GET /me/steps/days?from=YYYY-MM-DD&to=YYYY-MM-DD` in `apps/api/src/routes/me-steps.ts`. Trainee only. The relationship comes from `loadTraineeStepsRelationship`, never from the request.
- Answer: `{ target, from, to, days }`, with saved days only, oldest first, no gaps filled in. Reuse `stepsDaySchema`. Dates are the client's local dates, both ends included.
- `400 INVALID_REQUEST` for a missing or unreal date, `from` after `to`, or more than 92 days. `404 RELATIONSHIP_NOT_FOUND` as in `/today`. Still readable after coaching has ended.
- Contract in `packages/contracts/src/steps.ts`; `getStepsDays(from, to)` in `packages/api-client/src/steps-augment.ts`. No migration.

**Today**
- On a past day the Steps tile shows that day's steps and its bar against the current target, exactly as it does for today.
- A past day with nothing saved shows "—", spoken as "No steps for this day". It never shows "Set up". A failed read shows "—", spoken as "Steps unavailable". A future day stays "—".
- The answer belongs to the date it names: while another day loads, the tile says loading and never shows the previous day's number.
- Read the visible week once rather than once per day, and read again when a phone sync settles (`stepsSaved` in `TodayTab.tsx`) and on pull to refresh.
- An API that doesn't have the new read yet answers 404: the tile shows "—", as it does now. Today itself keeps using `GET /me/steps/today`.

**Tests**
- API, in `steps.test.ts` and `steps.authz.test.ts`: range and order, the bad inputs above, ended relationship, 401 without a session, 403 for a trainer, only the client's own days, at most 2 statements on the steps tables.
- Today, in `TodayTab.v3.test.tsx`: a past day with steps, with none, with a failed read; moving between two days never shows the wrong number; a sync that settles refreshes the past day.
- Two small tests still owed for D-MFX1-22: pull to refresh starts a steps sync; `stepsTileState` gives loading when the sync has settled but the server has not been read again.

**Files:** `packages/contracts/src/steps.ts`, `packages/api-client/src/steps-augment.ts`, `apps/api/src/routes/me-steps.ts` and the two steps test files, `apps/mobile/src/trainee/TodayTab.tsx`, `apps/mobile/src/trainee/today/TodaySummaryCard.tsx`, their tests.

---

## Part B · Up to 30 days of history (one PR)

Doesn't depend on A and shares no file with it, so it can go first if the agreement screens are about to reach real people.

**The rule** (D-MFX1-27)
- Remember, per signed-in user, the local date of the last sync that saved every day it read (`result.kind === "synced"`). Keep it on the phone across sign-out, next to the other steps flags in `syncController.ts` (`secureGet` / `secureSet`).
- Days to read = the days since that date, today included, never fewer than 7 and never more than 30. No date remembered: 30.
- `StepsSyncRequest` has no user today: add `userId` to it. Two places send it: the background sync (`useStepsSync.ts`) and Connect on the Steps screen (`useStepsSetup.ts`), which is the first-connect case.
- So an ordinary run still reads 7 days and stays quick. `recentDayWindows` already takes the number of days, and the server already accepts 30 days back (`MAX_DAYS_BACK`).
- Today is still sent first. If any day fails to save, the date is not moved forward, so the next run fills the gap. A run that finds no steps at all doesn't set the date either, so the full 30 days are read once steps are turned on.
- The first sync with a new coach includes days from before the coaching started. That is intended.
- Only the daily step count is read. No new permission and no other health data (D-MFX1-29).

**Privacy policy**
- In `docs/legal/published/privacy.md` §4.6, replace the "When" line with:
  > - **When:** once connected, the app reads the last seven days each time you open it or come back to it. When you first connect, or after a longer break, it reads up to the last 30 days. It does not read in the background.
- Run `node docs/legal/published/build-documents.mjs`.
- Give `privacy` a new version in `packages/core/src/legal-agreements.ts` and **add** a line to `PUBLISHED.privacy` in `legal-agreements.test.ts`. Do not replace the existing hash: this change matters to the reader, so everyone is asked to agree again. Firoz knows this and agreed.
- Change nothing else in the legal text.

**Tests:** no date remembered reads 30; synced yesterday reads 7; synced 12 days ago reads 13; synced 60 days ago reads 30; a failed day keeps the old date; two users on one phone don't share a date; Connect on the Steps screen reads 30 the first time; sign-out keeps it. Update the "seven days" expectations and comments that change (`stepsSync.ts`, `dayWindows.ts`, `useStepsSync.ts`, `stepsSync.test.ts`).

**Files:** `apps/mobile/src/lib/health/**`, `apps/mobile/src/trainee/steps/useStepsSync.ts`, `useStepsSetup.ts` and their tests (`useStepsSync.test.tsx`, `StepsSetup.test.tsx`), `docs/legal/published/privacy.md`, `documents.ts`, `packages/core/src/legal-agreements.ts` and its test.

---

## Part C · Charts in Progress (one PR, after A is merged)

**First, share the pieces.** Move `ConsistencyCard`, `StepsCard`, `ExerciseProgressSheet` and `strengthModel.ts` out of `apps/mobile/src/trainer/clientStatus/` into `apps/mobile/src/components/progress/`, and use them from both roles. The trainer's page must look and behave as it does now.

**The client's Progress page, top to bottom**

| # | Section | Change |
|---|---|---|
| 1 | Weight and waist chart, Log buttons | None |
| 2 | This week | None |
| 3 | Training consistency | New. Workouts finished out of planned for each of the last 4 weeks (`workoutsPerWeek` from `getStrength(relationshipId, { range: "12w" })`). Leave out the "This week" line at the bottom of the card for the client (a prop; the trainer keeps it), because section 2 already says it. |
| 4 | Exercise progress | New row under the card: "14 exercises logged · last 12 weeks". Opens the shared sheet with each exercise's best sets. |
| 5 | Daily steps | The row becomes a chart, see below |
| 6 | Check-ins, Training log | None |

**Daily steps chart**
- One bar per day, a line at the target, and a 1W / 1M switch in the style of the weight chart's range switch. 1W is the last 7 days, 1M the last 30, both ending today.
- Tapping a bar shows that day underneath: "Wed 23 Dec · 8,240 steps". It opens on the newest day that has steps.
- A day with nothing saved has no bar and reads "No steps for this day". It is never shown as 0.
- At 1M the bars are too thin to tap one by one, so the whole chart takes the tap and picks the nearest day. For screen readers the chart is one adjustable control that moves day by day.
- Reaching the target must not be shown by colour alone: the target line does that.
- The Steps screen stays reachable from this card. `steps_enabled` is off on staging, so More doesn't list Steps there.
- With no steps saved in the last 30 days, keep today's plain row.

**Rules for all of it**
- No empty chart boxes: a section with no data is left out, and a new client sees the page as it is now. If a read fails, that section is left out and the rest of the page works; report it with `reportError`.
- Keep the last answer on screen while a new one loads, and refresh on pull to refresh, like the rest of the page.
- Once coaching has ended, workouts stay readable and the steps chart is hidden, as the steps row is today.
- No percentages, streaks, praise or warnings. Dates like "Wed 23 Dec". Speak to the client as "you".
- Prototype style from the shared components (`docs/design/mobile-prototype/README.md`), light and dark, no overflow at 320 pt or with large text.
- **Not included:** calories or protein over time. The API has no read for it.

**Tests:** each section with data, without data and with a failed read; the 1W / 1M switch; choosing a day; a missing day; ended coaching; the trainer's page unchanged.

**Files:** `apps/mobile/src/components/progress/**` (new), `apps/mobile/src/trainee/ProgressTab.tsx` and its tests, `apps/mobile/src/trainer/clientStatus/ProgressTab.tsx`, `ExerciseProgressSheet.tsx`, `strengthModel.ts`.

---

## Checks for each part
- [ ] The part's tests, then `pnpm lint`, `pnpm typecheck` and `pnpm test` once at the root.
- [ ] A and C: Expo web captures at 393×852 and 320 wide, light and dark, in `docs/qa/F-MFX1-7/`, with a short README and a row in `docs/qa/README.md`. The demo seed has no steps: save some days as the demo client with `PUT /me/steps/days/:localDate` before capturing.
- [ ] A fresh reviewer per PR, as in `AGENTS.md`.
- [ ] The part's Status in `docs/tasks/PRIORITY.md` changed in the same PR.

## After merging (Firoz or FitBud UI)
- Deploy the API for A and C, then make the phone build. Without the API deploy, past days and the steps chart stay empty.
- Merge B before the new agreement screens reach real people if possible, so that they agree once and not twice.
- Optional, so the app asks for steps by itself once after sign-in: turn `steps_enabled` on (`docs/tasks/manual-steps.md`).

## Device run
| Platform | Flow | Expect |
|---|---|---|
| iOS and Android | Sign out, wait a day with some walking, sign in, go back a day on Today | That day's steps and bar |
| iOS and Android | Connect steps for the first time, open Progress, choose 1M | Up to 30 days of bars; on Android only what Health Connect holds |
| iOS and Android | Open Progress as a client with logged workouts | Consistency card, and Exercise progress opens to each exercise |

## Prompt to start
```text
Read AGENTS.md and docs/tasks/MFX-1/F-MFX1-7.md on the latest main. Build parts A, B and C in that order, one PR each, following the rules in AGENTS.md (fresh reviewer, required checks, merge commit). Skip any part whose Status in docs/tasks/PRIORITY.md is already done. Everything is decided; don't wait for answers. Mobile only: don't touch apps/trainer-web.
```
