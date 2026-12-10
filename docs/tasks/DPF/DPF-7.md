---
id: DPF-7
title: "Seed and timing hardening for the device pass (F20, F21, F25, F28, F04, F05, F33) and a light-theme default"
batch: DPF
depends_on: [DPF-1, DPF-6]
lane: mobile (Maestro) + a small workflow default
wave: 8
files_owned:
  - apps/mobile/.maestro/flows/v3/F20-triage-nudge.yaml (second-theme branch only)
  - apps/mobile/.maestro/flows/v3/F21-review-resolve-notes.yaml
  - apps/mobile/.maestro/flows/v3/F25-clients-activity.yaml
  - apps/mobile/.maestro/flows/v3/F28-settings-inperson-signout.yaml
  - apps/mobile/.maestro/flows/v3/F04-plan-deviation.yaml
  - apps/mobile/.maestro/flows/v3/F05-exercise-detail-rest.yaml
  - apps/mobile/.maestro/flows/v3/F33-workout-note.yaml
  - apps/mobile/.maestro/device/z12-44/open-workout-tab.yaml, ist-days.yaml, finish-session.yaml (only if F33 needs them)
  - .github/workflows/device.yml (only the `themes` input default and its description)
  - scripts/qa/device/README.md (chunking guidance)
frames: []
model: sonnet
size: M
---
## Outcome
The full device pass runs without flows failing for seed, clock or load reasons, in chunks that fit the job time limits.

## Context
The pass on `b75a5323` hit the limits (Android 2 h, iOS 150 min) and, in the part that ran, these flows failed for reasons outside the app's behaviour. The device job uses one local database per job, so the light run spends seed state the dark run needs. Written against `main` at `b5ef3b3c`; re-check each item.

## Fix list
1. **F20, F21, F25, second theme.** In dark (after light on the same seed) the client's open items are gone, so F21 finds no "Review Rohan..." row and F25's "Remind..." shows the toast "Nothing open to remind about" instead of the sheet (`ClientStatusScreen.tsx:334-335`). F21: wrap the Review / resolve path in `when: visible: "Review Rohan.*"` and assert the "nothing left" state otherwise (the pattern F11 uses for "Next check-in"). F25: accept either outcome, `extendedWaitUntil: visible: "about|Send reminder|Close|Cancel|Nothing open to remind about"`, and tap Close only when the sheet is up. F20: only the second-theme branch. (DPF-1 fixes the raw text this exposed; this task is the flow side.)
2. **F25, tab wait.** `tab-attention` then `attention-screen` within 5000 ms (flow lines ~108-111) is flaky under emulator load. Raise to 20000 and also assert `notVisible: "Loading summary"`, which is what Z14-3's "no skeleton" check is about.
3. **F28, load wait.** `F28-settings-inperson-signout.yaml:27-29` waits only 30 s for `notVisible: ".*Loading.*"`; the skeleton ("Loading summary", `NeedsYouView.tsx:189-191`) was still there at 30 s. Use the shared `.maestro/common/wait-attention-loaded.yaml` (90 s) that other flows use.
4. **F04, Undo toast.** After "Skip set 3" took 18 s to settle on the emulator, the next assert ran after the 6 s Undo toast (`SKIP_UNDO_MS = 6000`, `ActiveWorkoutScreen.tsx:148`) had gone, though the skip was sent ("2 of 3 sets"). Do not assert a 6 s toast after a slow tap: assert the durable result (the set count or "skipped" state) instead. No app change.
5. **F05, How to do it row (Android light, iOS light; Android dark passed).** The "More" sheet for the first exercise offered only "History and records" and "Ask <coach> about this". `exerciseHasHowTo` (`ExerciseDetailScreen.tsx:38-50`) hides the row when the exercise has no instructions, muscles or equipment; failing on 3 of 3 light attempts says the seed data of that exercise is thin, not a load race. First check the seed metadata for the exercise the flow opens (`More for .*`, index 0). Fix the seed if it lacks how-to data, or make the flow open an exercise that has it. Only if the seed is complete and the row still appears late, wait for it with `extendedWaitUntil`. F04 and F05 on iOS dark failed only because light failed mid-workout (cascade): no separate fix.
6. **F33, day dependence.** The flow needs an unfinished session today. The seed makes Wednesday a rest day for QA_SLIPPING, and `ist-days.yaml` selects yesterday after about 22:00 IST, so it fails by weekday and hour. Make it pick a day: if the selected day is a rest day or a past day, tap the next day in the week strip that has a workout (or use a trainee with a session every day, or seed a session for `today` at device-run time, since `pnpm db:reset` runs on the runner). Acceptance spot-check: a Wednesday and a late-evening run.
7. **Light default, chunking.** In `device.yml`, change the `themes` dispatch input default from `both` to `light` (and its description: "dark is a separate dispatch of the changed flows"). Nothing else in the workflow: no sharding, no timeouts, no new jobs, no change to the PR-smoke or push triggers. In `scripts/qa/device/README.md` add a short "Running the full pass" section: dispatch one platform at a time, in chunks of about 10 flows (`F01-F10`, `F10b-F15`, `F16-F25`, `F26-F33`), light first; dark only for the flows a change touched.

## Acceptance criteria
- [ ] The flows above pass on Android in one light dispatch and, for F20/F21/F25 only, in a dark dispatch after light on the same job.
- [ ] F33 passes on any weekday and any hour (spot check).
- [ ] `device.yml` diff is the `themes` default and its description only. qa-scripts stays out of the required checks.
- [ ] No app source changed (`git diff --stat` shows only `.maestro/**`, `device.yml`, the README).
- [ ] `pnpm test` (harness tests) passes.

Flows for "ready for device run": `flows/v3/F20*.yaml`, `F21`, `F25`, `F28`, `F04`, `F05`, `F33` (all `flows/v3/`), one platform per dispatch, in two chunks (F04, F05, F20, F21; F25, F28, F33).
