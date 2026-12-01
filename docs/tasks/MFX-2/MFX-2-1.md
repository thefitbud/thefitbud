---
id: MFX-2-1
title: "Diet and Today: meal cards show the planned clock time, not 12:00 am; due and overdue follow that time"
batch: MFX-2
depends_on:
  - MFX-5
  - MFX-2
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/today/mealTime.ts (new shared helper, or an equivalent new file)
  - apps/mobile/src/trainee/today/mealTime.test.ts
  - apps/mobile/src/trainee/DietTab.tsx and its Diet tests that assert a clock time or due label
  - apps/mobile/src/trainee/TodayTab.tsx and its tests that assert a meal clock time
  - apps/mobile/src/trainee/nextUp.ts and nextUp.test.ts
  - apps/mobile/src/trainee/PlannedMealSheet.tsx and its tests if present
  - apps/mobile/src/trainee/SomethingDifferentSheet.tsx and SomethingDifferentSheet.render.test.tsx
  - apps/mobile/src/trainee/food/AteOutForm.tsx and its tests if they assert a clock time
  - apps/mobile/src/trainer/diet/model.ts and its tests
  - apps/mobile/src/trainer/reviewSheetContent.ts and its tests if they assert meal clock times
  - packages/core/src/timezone.ts and packages/core/src/timezone.test.ts (meal window helper only)
  - apps/api/src/domain/assignment-schedule.ts and its tests that assert meal windows
  - apps/api/src/domain/meal-times-update.ts and its tests
  - apps/mobile/.maestro/flows/trainee/meal-log.yaml (extend only if a stable clock-time assertion can be added)
  - apps/mobile/.maestro/flows/trainee/today.yaml (extend only if a stable clock-time assertion can be added)
  - docs/qa/MFX-2-1/**
frames: []
model: sonnet
size: L
---
## Split for Claude Pro (FitBud UI, 1 Dec 2026)
Run as **two PRs, one session each, in order**. The split keeps the visible bug (every card says 12:00 am) independent of the pending window decision.

| Part | Scope | Decisions | Files (subset of `files_owned`) | Size |
|---|---|---|---|---|
| **MFX-2-1a** · clock time on every meal card | AC 1, AC 2, AC 3 only: show `formatHhMmTime(prescription.localTime)` (omit when missing) in a shared helper; no change to due / overdue logic or to `windowEndsAt`. Tests: the helper bullet and the "Diet (and Today) render" bullet. | D-MFX2-1 | `today/mealTime.ts` (+ test), `DietTab.tsx`, `TodayTab.tsx`, `PlannedMealSheet.tsx`, `SomethingDifferentSheet.tsx`, `food/AteOutForm.tsx`, `trainer/diet/model.ts`, `trainer/reviewSheetContent.ts`, their tests that assert a clock time | M |
| **MFX-2-1b** · due / overdue follow the planned time | AC 4, AC 5, AC 6: `mealDueStatusLabel` / `nextUp` from the planned instant; API `windowEndsAt` = planned instant + confirmation hours; recompute unlogged rows. Tests: the `nextUp` bullet and the API bullet. Needs a staging API deploy before its device run. | D-MFX2-2, D-MFX2-3 (**start only after Firoz confirms D-MFX2-3**; if he picks "count from midnight", drop AC 5 and the API files and keep only the UI part of D-MFX2-2) | `nextUp.ts` (+ test), `packages/core/src/timezone.ts` (+ test), `apps/api/src/domain/assignment-schedule.ts`, `meal-times-update.ts` (+ tests), Maestro `meal-log.yaml` / `today.yaml` only if a stable assertion exists | M |

Both parts still wait for MFX-1's **MFX-5** (Diet) and **MFX-2** (Today) to merge. 1b also waits for 1a. If 1b moves `windowEndsAt` past midnight (late dinners), the trainer review panel's day label is fixed separately by [MVPF-1](../MVP-FIX/MVPF-1.md).

## Outcome
Every meal card (Diet, Today, the planned-meal sheet, something-different and ate-out subtitles, trainer diet/review clock labels) shows the time the trainer (or the trainee's TR-24 override) scheduled, such as 8:00 am, 1:30 pm, 5:00 pm, 8:30 pm. None of them show 12:00 am just because the logging window opens at midnight. "Overdue", "due now" and the countdown follow that planned time, not midnight.

## Context
- Firoz, 1 Dec 2026 (t542u), Diet tab, trainee Rahul: Breakfast 12:00 am Overdue, Lunch 12:00 am, Snack 12:00 am, Dinner 12:00 am, each "Not logged yet". The trainer had scheduled different times for each meal.
- Decisions **D-MFX2-1**, **D-MFX2-2**, **D-MFX2-3**. Binding: foundation D24 (reminders and meal windows follow the meal times); `packages/contracts/src/plan.ts` (`localTime` is "Trainee-local clock time. Not a generation window.").
- **Depends on MFX-1:** do not start until [MFX-5](../MFX-1/MFX-5.md) (DietTab) and [MFX-2](../MFX-1/MFX-2.md) (TodayTab, nextUp) have merged. Re-check the gaps on that `main`. If either is still open, stop and report; do not edit those files on top of an in-flight PR.

## Gap list
Written against `main` at `fc0b6518`; re-check on the latest `main` after the MFX-1 dependencies merge.

The planned clock time is saved and returned. The Diet screen formats the wrong field.

- Trainer plan editor writes `mealPrescription.localTime` as `HH:mm` (`MealProperties.tsx`, `PlanCompositionEditor.tsx`, `PlanBuilder` validation blocks publish without a time). Seed templates already have distinct times (`apps/api/src/seed/demo/generator/templates/diets.ts`: 08:00, 13:30, 17:00, 20:30, and similar).
- Assignments store that prescription JSON and the API returns it as `prescription` (`mappers.ts` `mapMealAssignment`). Trainee overrides are merged into the same `prescription.localTime` (`meal-times-update.ts` `recomputeMealAssignmentTimes`).
- The logging window is a different field. `mealWindowForLocalDate` (`packages/core/src/timezone.ts:95-106, 126-132`) always opens at local midnight (`hour, minute, second = 0, 0, 0`) and ends at midnight + `confirmationWindowHours`. `assignment-schedule.ts` uses that window for every meal on the day, ignoring `localTime`. Default `confirmationWindowHours` is 6 (`packages/core/src/configuration.ts`), so after 6:00 am every unlogged meal is `overdue`.
- Diet formats `formatClockTime(meal.windowStartsAt, timeZone)` in three places: `DietTab.tsx:994` (planned row), `:1201` (today row), `:1406` (focus card). That is why every card reads "12:00 am". The same mistake is in `TodayTab.tsx:1116, 1323, 1343`, `PlannedMealSheet.tsx:44`, `SomethingDifferentSheet.tsx:383`, `food/AteOutForm.tsx:427`, `trainer/diet/model.ts:92-94` (`mealTimeLabel`), and `trainer/reviewSheetContent.ts:237`.
- The meal-plan overlay already does this correctly: `AssignedMealPlanScreen.tsx:286-287` uses `formatHhMmTime(meal.localTime)`. So does `WidgetTipsScreen.tsx:156`. `sortMealsByTime` already prefers `prescription.localTime`. There is already a workout-side comment for the identical midnight bug (`today/workoutTime.ts:3-11`).
- Due labels use the midnight window: `mealDueStatusLabel` / `nextUp` (`nextUp.ts:53-68, 111-128`) treat `windowStartsAt` as the meal time and `windowEndsAt` or `meal.status === "overdue"` as Overdue. The focus card is why Firoz saw "Overdue" on Breakfast (first unlogged meal) and not as a chip on the later cards.

## Acceptance criteria
- [ ] Diet, Today (hero and meal list), Planned meal sheet, Something different, Ate out, trainer diet `mealTimeLabel`, and trainer review meal clock all show `formatHhMmTime(prescription.localTime)` when it is set (e.g. "8:00 am", "1:30 pm"). They never show "12:00 am" solely because `windowStartsAt` is local midnight.
- [ ] If `localTime` is missing, the clock time is omitted (no invented midnight).
- [ ] A trainee override already stored on `prescription.localTime` is the time that is shown. Do not add a second override path.
- [ ] Due / Overdue / countdown follow D-MFX2-2 (planned instant, not midnight). A lunch at 13:30 is not Overdue at 10:00 am. A breakfast at 08:00 is Overdue once its logging window has ended, not at 06:00 solely because the day opened at midnight.
- [ ] New and recomputed meal assignments follow D-MFX2-3: `windowStartsAt` stays local midnight; `windowEndsAt` is the planned instant plus `confirmationWindowHours` when `localTime` is present. `recomputeMealAssignmentTimes` updates `windowEndsAt` on unlogged scheduled rows for today and the future.
- [ ] Logging can still start from midnight (window open). Early logs and late logs (`logged_later`) keep their current product rules; only the window end and the visible clock change.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Existing Diet / Today / nextUp fixtures that treated `windowStartsAt` as the meal clock are updated so they still test the intended case (set `prescription.localTime`, and assert the formatted `HH:mm`, not `formatClockTime(windowStartsAt)`).

## Tests to add
- Helper: `localTime` "08:00" / "13:30" formats as "8:00 am" / "1:30 pm"; `windowStartsAt` at local midnight is ignored; missing `localTime` returns null.
- Diet (and Today) render: four meals with distinct `localTime` and a shared midnight `windowStartsAt` show four distinct clock times and never "12:00 am".
- `mealDueStatusLabel` / `nextUp`: at 10:00 in `Asia/Kolkata`, breakfast 08:00 may be due or overdue according to D-MFX2-2 and the configured confirmation hours; lunch 13:30 is still a countdown, not Overdue, even if `windowStartsAt` is midnight and `meal.status` is still the old "overdue".
- API: placing a meal with `localTime` "13:30" and `confirmationWindowHours` 6 ends the window at 19:30 local, not 06:00. A row with no `localTime` keeps the midnight → +N hours window. Recompute after a 13:30 → 14:30 override moves `windowEndsAt` and the prescription time.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Diet tab, today, unlogged meals | Each meal shows its planned time (not 12:00 am). Overdue / due now / countdown match that time. |
| iOS | Trainee Rahul | Today hero and meal list | Same clock times as Diet. |
| Android | Trainee Rahul | Diet and Today | Same behaviour. |

A staging API deploy is required before this device run so `windowEndsAt` and server `status` match. Coding agents do not deploy.

## Out of scope (all MFX-2 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Do not edit `WorkoutTab.tsx` (MFX-1 MFX-13) or `WorkoutOverviewScreen.tsx` (MFX-1 MFX-1).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged (in particular MFX-1 MFX-5 or MFX-1 MFX-2 still open).
- A non-additive API or `packages/contracts` change turns out to be needed (the window fields already exist; only their values should change). Report it rather than widening the contract.
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX2-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build and the staging API deploy are queued after the batch, not from this task.
