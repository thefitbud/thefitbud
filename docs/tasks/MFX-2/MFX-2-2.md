---
id: MFX-2-2
title: "Workout log: rest timer clears after the last set, and on Finish or Discard"
batch: MFX-2
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/ActiveWorkoutScreen.tsx
  - apps/mobile/src/trainee/ActiveWorkoutScreen.v3.test.tsx
  - docs/qa/MFX-2-2/**
frames: []
model: sonnet
size: M
---
## Outcome
Once every set in the session is logged or skipped, the rest bar is gone. Finish and Discard also clear any running rest and the "Rest done" bar. Rest still starts after a set when more sets remain, including the last set of an exercise that is not the last set of the workout.

## Context
- Firoz, 1 Dec 2026 (t542u), Lower body A: Sets 12/12 with every exercise ticked, but the bottom bar still showed "Rest 0:54" with −15 / +15 / Skip. He tapped every set ✓ quickly and did not skip rest.
- Decision **D-MFX2-4**.
- Do **not** edit `WorkoutTab.tsx` (MFX-1 MFX-13 owns it). That file only passes `rest` and `onRestChange` through so the rest survives minimise. Start and clear logic belongs in `ActiveWorkoutScreen.tsx`.

## Gap list
Written against `main` at `fc0b6518`; re-check on the latest `main`.

- `commitLog` (`ActiveWorkoutScreen.tsx:571-600`) always calls `startRestForSet` on a first log (`:594-599`), including the last set of the session. There is no check against `sessionSetCounts` after the optimistic `logSetLocally`.
- `startRestForSet` (`:556-561`) replaces the single `RestWindow` (`endsAt` / `seconds`). Quick taps do not stack timers; each new first-log overwrites the previous countdown. That is why a rapid 12/12 still shows a freshly started rest (the last set's rest). Keep the replace behaviour.
- `skipWithUndo` (`:654-666`) never clears rest. Skipping the last remaining set leaves a rest that was started by the previous log.
- `finishWorkout` (`:772`) and `discardWorkout` (`:801`) already call `setRest(null)` but do not clear `restDone`, so a just-finished "Rest done · Next: finish workout" bar (`:436-441`, `:1039-1040`) can remain. Pause already clears both (`:715-716`).
- The dock renders `RestBar` whenever `resting` is true (`:1026-1038`), with no "session still has pending sets" guard.

## Acceptance criteria
- [ ] After the last remaining pending set is logged (including a rapid sequence of ticks with rest still running), the rest bar and the "Rest done" bar are not shown. `rest` and `restDone` are cleared; no new rest is started.
- [ ] Logging a set when at least one set is still pending still starts (or replaces) a rest, including between the last set of one exercise and the first set of the next.
- [ ] Skipping the last remaining pending set also clears rest and `restDone`. Skipping a set when others remain does not have to start a rest (today it does not).
- [ ] Finish and Discard clear both `rest` and `restDone`.
- [ ] Quick taps still use one rest window: a new first-log replaces the running rest; timers are not stacked.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
Extend `ActiveWorkoutScreen.v3.test.tsx` (the file already has a "rest bar (W-05a, W-05b)" block).
- Log every set of a short session (two or three sets). After the last tick, the rest bar ("Rest", "Skip rest", −15 / +15) is not present.
- Log the first of two sets: the rest bar is present; logging the second set while that rest is still running clears it (replace-then-clear, not a second timer).
- Skip the last remaining set while a rest is running: the rest bar is gone.
- After a rest has ended on a mid-session set, Finish (or Discard) is not showing the "Rest done" bar.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Start a workout, tick every set quickly without skipping rest | After the last tick, Sets n/n, no rest bar. Finish still works. |
| iOS | Trainee Rahul | Log one set, let rest run, Finish or Discard | Rest bar and Rest-done bar are gone. |
| Android | Trainee Rahul | Same two flows | Same behaviour. |

`apps/mobile/.maestro/flows/trainee/workout-log.yaml` already logs a set, skips rest, logs the rest, and finishes. Do not rewrite that flow unless a stable "no rest bar after the last set" assertion can be added without racing the countdown. Agents never dispatch `device.yml`.

## Out of scope (all MFX-2 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Do not edit `WorkoutTab.tsx` (MFX-1 MFX-13) or `WorkoutOverviewScreen.tsx` (MFX-1 MFX-1).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX2-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build is queued after the batch, not from this task.
