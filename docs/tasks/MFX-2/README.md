# MFX-2 · mobile bug-fix batch (Firoz, 1 Dec 2026)

> **Order and parallelism (1 Dec 2026, Claude Pro):** [docs/tasks/PRIORITY.md](../PRIORITY.md) wins over the waves and "can run in parallel" notes below. One task per session; split tasks follow the "Split for Claude Pro" table in their file.

**Status:** Draft, written 1 Dec 2026 (IST) by the planning agent against `main` at `fc0b6518`, from Firoz's staging iPhone report (t542u) and three screenshots (trainee Rahul, Diet tab and an in-progress Lower body A session).
**Design source:** `docs/design/v3/DESIGN-SYSTEM-v3.md`, `packages/ui-mobile` tokens and text variants, `apps/mobile/src/components/*`, `AGENTS.md`. **Do not compare against the mocks**: Firoz said on 30 Nov 2026 that they are inconsistent. Decisions: [DECISIONS.md](DECISIONS.md) (`D-MFX2-n`). There are no open questions for Firoz in this batch.
**Coordinator prompt:** [RUN-MFX-2-prompt.md](RUN-MFX-2-prompt.md).

## Overlap with MFX-1

MFX-1 is already on `main` as task files only (PR #643, `fc0b6518`). Its implementers may still be in flight. This batch must not collide with them.

| MFX-1 task | Files it owns that this batch also needs | What to do |
|---|---|---|
| [MFX-5](../MFX-1/MFX-5.md) | `apps/mobile/src/trainee/DietTab.tsx` and its Diet tests | **MFX-2-1 waits** until MFX-5 has merged. |
| [MFX-2](../MFX-1/MFX-2.md) (Today) | `apps/mobile/src/trainee/TodayTab.tsx`, `today/*`, `nextUp.ts` | **MFX-2-1 waits** until that Today task has merged. |
| [MFX-13](../MFX-1/MFX-13.md) | `apps/mobile/src/trainee/WorkoutTab.tsx` | MFX-2-2 must **not** edit WorkoutTab. Rest start/clear lives in `ActiveWorkoutScreen.tsx`; WorkoutTab only passes `rest` / `onRestChange` through. |
| [MFX-1](../MFX-1/MFX-1.md) (dark mode) | `WorkoutOverviewScreen.tsx` (v2 `colors.indigo` leftovers, D-MFX1-2) | MFX-2-3 must **not** take that file. Leftover v2 indigo on unmigrated screens stays with MFX-1. |

MFX-2-2 and MFX-2-3 own disjoint files that MFX-1 does not, and can start as soon as those files are free.

Open PRs at the time of writing (trainer web TWF-1 #640, Maestro sign-in helper #641) do not overlap this batch. New or edited mobile Maestro flows must use `apps/mobile/.maestro/common/sign-in-password.yaml` (or the code-request helper) and must not tap the email placeholder.

## Tasks and waves

Sonnet is the default. No Opus task in this batch.

| Task | Title | Size | Model | Wave | Depends on |
|---|---|---|---|---|---|
| [MFX-2-1](MFX-2-1.md) | Meal cards show the planned clock time, not 12:00 am; due/overdue follow that time | L | sonnet | 1 | MFX-1 MFX-5 and MFX-1 MFX-2 (Today) merged |
| [MFX-2-2](MFX-2-2.md) | Rest timer clears after the last set (and on Finish / Discard) | M | sonnet | 1 | — |
| [MFX-2-3](MFX-2-3.md) | Workout target legend does not name the colour; coach (periwinkle) tokens stay | S | sonnet | 1 | — |

Wave 1 tasks own disjoint files. MFX-2-1 is blocked only on the two MFX-1 file holders above.

## File overlaps

| File | Owner | Also mentioned by |
|---|---|---|
| `apps/mobile/src/trainee/DietTab.tsx` and its Diet tests | MFX-2-1 | MFX-1 MFX-5 (must have merged first) |
| `apps/mobile/src/trainee/TodayTab.tsx`, `nextUp.ts`, and their tests | MFX-2-1 | MFX-1 MFX-2 (must have merged first) |
| `apps/mobile/src/trainee/today/mealTime.ts` (new helper, or equivalent) | MFX-2-1 | — |
| `apps/mobile/src/trainee/PlannedMealSheet.tsx`, `SomethingDifferentSheet.tsx`, `food/AteOutForm.tsx` | MFX-2-1 | — |
| `apps/mobile/src/trainer/diet/model.ts`, `apps/mobile/src/trainer/reviewSheetContent.ts` | MFX-2-1 | — |
| `packages/core/src/timezone.ts` (window helper) and tests | MFX-2-1 | — |
| `apps/api/src/domain/assignment-schedule.ts`, `meal-times-update.ts` and their tests | MFX-2-1 | — |
| `apps/mobile/src/trainee/ActiveWorkoutScreen.tsx` and `ActiveWorkoutScreen.v3.test.tsx` | MFX-2-2 | — |
| `apps/mobile/src/trainee/workout/log/LogParts.tsx` (`TargetLegend` and its tests) | MFX-2-3 | — |
| `apps/mobile/src/trainee/WorkoutTab.tsx` | MFX-1 MFX-13 | MFX-2-2 must not take it |
| `apps/mobile/src/trainee/WorkoutOverviewScreen.tsx` | MFX-1 MFX-1 | MFX-2-3 must not take it |

## Build

MFX-1 already called for **staging EAS build 8**. If that build has not been queued yet, these three fixes should ride it once they merge. If build 8 has already been taken from an earlier SHA, this batch needs **build 9**. MFX-2-1 also needs a **staging API deploy** so assignment windows and overdue status match the new end times (existing unlogged rows are recomputed as part of that task). Coding agents do not run EAS, deploy, or `device.yml`. After `ci`, `e2e` and `banned-strings` are green and a fresh reviewer says PASS, the coordinator posts **ready for device run** with the SHA and the Maestro flows listed in the task.

## Follow-ups (not startable in this batch)

- **F-MFX2-1** Leftover v2 `colors.indigo` / `#4527C6` / `colors.paleLavender` on screens that have not yet opted into `<Screen v3>` (trainer client-log shells, some trainee chrome). MFX-1 already covers WorkoutOverviewScreen (D-MFX1-2). The rest is a later opt-in pass, not this bug list.
