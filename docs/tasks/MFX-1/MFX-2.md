---
id: MFX-2
title: "Today: title alignment, calorie chips navigate, one workout card"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/TodayTab.tsx and its tests (TodayTab.v3.test.tsx, TodayTab.render.test.tsx, hero/next-up cases)
  - apps/mobile/src/trainee/today/TodayHeader.tsx and tests if present
  - apps/mobile/src/trainee/today/TodaySummaryCard.tsx and tests
  - apps/mobile/src/trainee/nextUp.ts and apps/mobile/src/trainee/nextUp.test.ts
  - apps/mobile/src/trainee/TraineeShell.tsx (only the tab bar safe-area inset, if required by D-MFX1-5; not tabbedOverlay)
  - apps/mobile/.maestro/flows/trainee/today.yaml (extend, do not rewrite)
  - docs/qa/MFX-2/**
frames: []
model: sonnet
size: M
---
## Outcome
Today's header lines up, the Workout and Meals chips open those tabs, and a finished workout shows only the Done / View summary card.

## Context
- Firoz, 30 Nov 2026: "Today" button is misaligned; tapping Workout and Meals in the calorie widget does nothing; after finishing a workout, Today shows both a Done card and a Start workout card for the same day (screenshots: "Done · 4:35 pm Upper body A" and "Today Upper body A … Start workout").
- Decisions **D-MFX1-3**, **D-MFX1-4**, **D-MFX1-5**. `workoutHeroState` / `isWorkoutDone` already treat a completed execution as done (Z12-44, ISSUE-MAP #4); `nextUp` does not.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `TodaySummaryCard.tsx`: Workout and Meals `Chip`s have no `onPress`; only Steps does (`onOpenSteps`). The `Chip` helper already supports `onPress`. `TodayTab.tsx` does not pass open-Workout / open-Diet callbacks (the shell already has tab switching and `onOpenDiet`).
- `nextUp.ts:22-24, 87-88`: `isDoneWorkout` looks only at `assignment.status` (`completed` / `skipped` / `missed`). `isWorkoutDone` also treats `execution.status === "completed"|"modified"`. When the list status lags, Today paints the Done card (`workoutShowsDone`) and `nextUp` still returns the same workout; the hero block at `TodayTab.tsx:1100` then renders Start workout (`:1195-1217`) with no done check.
- `TodayTab.tsx:699-711`: the hero memo nulls only a *meal* hero when the workout card leads; a stale workout from `nextUp` passes through.
- `TodayHeader.tsx:93-103`: a two-line title block and two 44 pt buttons share `alignItems: "center"`; optical alignment of the `largeTitle` "Today" is the likely misalignment. Also check the tab bar's missing home-indicator inset (`TraineeShell.tsx` `useTabBarStyles`, `paddingBottom: spacing.sm` only).

## Acceptance criteria
- [ ] Workout and Meals chips are buttons (44 pt hit area) and switch to the Workout / Diet tab for the visible day. Unavailable workout chip is not a button.
- [ ] A done workout (by assignment or execution) never appears as a Start / Continue hero. Only the Done / View summary card shows; a due check-in may still show.
- [ ] `nextUp` uses `isWorkoutDone` (or an equivalent that includes execution status). Unit tests cover "execution completed, assignment status still scheduled."
- [ ] The Today title row is optically aligned with the sync and bell buttons (D-MFX1-5). If the tab bar sits under the home indicator, it gains a bottom safe-area inset.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- `TodaySummaryCard` tests: Workout / Meals press calls the new callbacks; unavailable workout is not pressable.
- `nextUp` and Today hero tests: completed execution → no Start workout hero; due check-in can still show beside the Done card.
- Extend `apps/mobile/.maestro/flows/trainee/today.yaml`: after a finished workout (or the seed's done day), assert "View summary" is visible and "Start workout" is not, for that day; tap the Meals chip and land on Diet; tap Workout and land on Workout. Use `common/sign-in-password.yaml` (PR #641 pattern); do not tap the email placeholder.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Today after finishing the day's workout | One Done card with View summary; no second Start workout card |
| iOS | Trainee Rahul | Tap Workout and Meals chips | Opens Workout and Diet for today |
| iOS and Android | Trainee Rahul | Today header and tab bar | "Today" title and tab line up; tab labels clear of the home indicator |


## Out of scope (all MFX-1 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Working rules: no remote or deploy commands; no secrets (do not print the .p8, FCM keys, or Expo tokens); one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX1-n` (the coordinator copies it into `DECISIONS.md` in its end-of-batch docs PR). Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build (build 8) is queued after the batch, not from this task.

