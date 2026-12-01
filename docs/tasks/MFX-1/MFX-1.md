---
id: MFX-1
title: "Dark mode follows the system on iOS, and remaining screens opt in (including workout preview)"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/app.json (userInterfaceStyle only)
  - apps/mobile/app.config.js and apps/mobile/app.config.test.ts (only if userInterfaceStyle is set or asserted here)
  - apps/mobile/src/providers/ThemeProvider.tsx (comment only, unless a one-line helper is required)
  - apps/mobile/src/trainee/WorkoutOverviewScreen.tsx and its tests
  - apps/mobile/src/trainee/workout/coach-logged/CoachLoggedWorkoutScreen.tsx and its tests
  - any other mobile screen still missing `<Screen v3>` / ThemeScope, except AssignedMealPlanScreen and TraineeShell tabbedOverlay (MFX-8)
  - docs/qa/MFX-1/**
frames: []
model: sonnet
size: M
---
## Scope cap for Claude Pro (FitBud UI, 1 Dec 2026)
Un-opted `<Screen>` call sites on `main` at `35e9974a` (non-test): `WorkoutOverviewScreen.tsx`, `CoachLoggedWorkoutScreen.tsx`, and the trainer client-log screens `ClientLogWorkoutScreen.tsx`, `clientlog/meal/ClientLogMealScreen.tsx`, `clientlog/measurement/ClientLogMeasurementScreen.tsx`. That list is the whole audit: do not search further. Opt a screen in only when it is `v3` plus a token swap for its v2 colours; if it needs layout or component changes, list it in the PR as follow-up F-MFX2-1 instead of restyling it. No other screens (`app.json` and the tests in `files_owned` are still in scope).

## Outcome
On a phone in Dark Mode, the trainee and trainer apps (including the workout preview) render the dark tokens on iOS as well as Android. Screens that were still locked to light opt in.

## Context
- Firoz, 30 Nov 2026, build 7 (iOS TestFlight): "Dark mode didn't work on iOS." Separately: "Workout preview is in light mode even though I am using dark mode."
- Decisions **D-MFX1-1**, **D-MFX1-2**. Binding: D-W12-12 (system theme, no in-app switch), D-W12-13 (native config).
- Z12-57 (PR #513) was supposed to set `userInterfaceStyle` to `"automatic"` and did not: `apps/mobile/app.json` is still `"light"`, and `ThemeProvider.tsx` still says the pin lasts "until Z12-57". That pin is why `Appearance` stays light on iOS, so every `<Screen v3>` stays light. Android already follows the system.
- `WorkoutOverviewScreen.tsx` uses `<Screen>` without `v3` and hard-coded v2 colours (`colors.indigo` on the back control), so even after the pin is lifted (and already on Android dark) the preview stays light.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `apps/mobile/app.json:6`: `"userInterfaceStyle": "light"`.
- `WorkoutOverviewScreen.tsx:195`: `<Screen>` has no `v3`.
- `CoachLoggedWorkoutScreen.tsx`: `<Screen>` has no `v3`.
- Audit the other non-test `<Screen` call sites without `v3` (trainer client-log screens are likely). Do not take `AssignedMealPlanScreen` or `TraineeShell` `tabbedOverlay` (MFX-8).

## Acceptance criteria
- [ ] `userInterfaceStyle` is `"automatic"`. On iOS, `Appearance.getColorScheme()` follows the system, and an opted-in screen uses `themes.dark` when the system is dark.
- [ ] Workout preview (`WorkoutOverviewScreen`) and coach-logged workout follow the system. No hard-coded v2 palette on those screens.
- [ ] Every other in-scope un-opted screen either opts in, or is listed in the PR with a reason it cannot. Status bar still follows `useBarScheme`.
- [ ] Existing ThemeProvider tests still pass; add or extend a test that documents `userInterfaceStyle: "automatic"` (app.config / app.json test).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Assert `app.json` (and app.config if it exposes the key) has `userInterfaceStyle` `"automatic"`.
- Render tests: `WorkoutOverviewScreen` under a faked system dark scheme uses dark tokens (same pattern as `ThemeProvider.render.test.tsx`).
- Mutation-check: a test fails if `WorkoutOverviewScreen` is mounted without `v3` / `ThemeScope`.

## Visual check
- Capture workout preview and one already-migrated tab (Today) in system dark and light, iOS and Android, into `docs/qa/MFX-1/`. Judge against v3 tokens, not the mocks.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee (Rahul's client) | System Dark Mode, open Today, Workout preview, Diet, More | Screens are dark; preview is not a light island |
| iOS | Trainer | System Dark Mode, Attention and a client | Screens are dark |
| Android | Trainee | System dark and light, same screens | Still follows the system; no regression |
| Both | Trainee | System Light Mode | Stays light |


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

