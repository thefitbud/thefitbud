# Mobile bug intake, regression rule and release-candidate checklist

One repeatable procedure for a bug a tester finds in the FitBud mobile app, and for the checks Firoz runs on two real phones before a build goes to more testers. Written 29 Nov 2026 (milestone 4). No personal data, tester emails, tokens or secrets belong in a bug report, a PR or this file: say "the onboarding persona", never an address.

Related: [`physical-device.md`](physical-device.md) (installing builds), [`mobile-distribution.md`](mobile-distribution.md) (staging TestFlight / Play internal), [`store-release.md`](store-release.md) (production), [`device-gate.md`](device-gate.md) (Maestro on simulators per PR), [`qa-nightly.md`](qa-nightly.md) (nightly suite).

## 1 · Bug intake template

Copy this block into the PR or task that tracks the bug. One block per bug. Write `unknown` for a field nobody can fill; never guess.

```md
### Mobile bug: <one-line title in the tester's words>

- **Build:** iOS TestFlight build <n> / Android Play versionCode <n>; app version <x.y.z> (`apps/mobile/app.json`); commit <short SHA, or unknown>; EAS profile (`staging-store`, `preview`, `development`)
- **Phone:** <model>, <iOS / Android version>
- **Account state:** role (trainer / trainee); persona or seed state (for example "onboarding persona, intake not submitted", "client with 2 open exceptions"); online / offline / airplane; relationship state (invited, active, ended). No names, emails or phone numbers.
- **Steps to reproduce:**
  1. ...
  2. ...
- **Expected:** ...
- **Actual:** ...
- **Evidence:** screenshot / screen recording / log path (for example `docs/qa/<ID>/<file>`; a Sentry event id is fine). Check it shows no personal data before committing.
- **Severity:** P0 blocks the beta (cannot sign in, data loss, stuck flow) · P1 must fix before more invites · P2 polish
- **Status:** reported → confirmed → fixed in PR #<n> → regression check added (<path>) → verified on build <n> (<date>, <initials>)
```

Status rules:
- **confirmed** means someone other than the reporter reproduced it, or a test reproduces it (a failing test is the best confirmation).
- **verified on build N** means a person ran the reproduction steps on that installed build and the result matched "Expected". A merged PR is not verification: JS ships inside the binary, so nothing reaches a phone until the next EAS build pair.
- A bug with no regression check cannot be marked closed. If none is possible, write why and add a physical row from section 4 to the next release candidate.

## 2 · Triage and regression rule

For each **confirmed** fix, add a regression check at the **simplest layer that reproduces the failure**, in the same PR. Go down the table and stop at the first row that can reproduce it. The check must fail on the old code (mutation-check it: revert the fix, see the test fail), per AGENTS.md "Tests".

| # | The failure is in... | Add the check here | Command (repo root) |
|---|---|---|---|
| 1 | A pure rule (grouping, formatting, dates, state derivation) | Unit test in `packages/core/src/*.test.ts`, or in an app lib next to its source (for example `apps/mobile/src/screens/intakeSteps.test.ts`) | `pnpm --filter @fitbud/core test` · `pnpm --filter @fitbud/mobile test` |
| 2 | Server behaviour: ownership, idempotency, versions, validation, sync | API / contract test in `apps/api/src/routes/*.test.ts` (for example `workouts.idempotent.test.ts`, `sync.test.ts`) or in `packages/contracts` | `pnpm --filter @fitbud/api test` |
| 3 | What a mobile screen shows or does for a given state (loading, error, double tap, keyboard, copy) | Component test beside the screen in `apps/mobile/src/**/*.render.test.tsx` or `*.test.tsx` (for example `IntakeScreen.submit.render.test.tsx`), using the real api-client against a fake transport that keeps server versions | `pnpm --filter @fitbud/mobile test` |
| 4 | Trainer web only | Playwright e2e in `apps/trainer-web/e2e/*.spec.ts` | `cd apps/trainer-web && FITBUD_API_PORT=8788 FITBUD_WEB_PORT=5174 pnpm test:e2e` (at most two concurrent e2e sessions, see CLAUDE.md) |
| 5 | A multi-screen journey, navigation, real native rendering, a platform difference (back button, keyboard overlap, offline queue) | Maestro flow: a device-gate flow in `apps/mobile/.maestro/device/<task>/`, or a journey flow `apps/mobile/.maestro/flows/v3/F<nn>-*.yaml`. Rules in `apps/mobile/.maestro/README.md` (assert-no-crash after every screenshot, no per-platform file forks) | `gh workflow run device.yml --repo thefitbud/thefitbud --ref <branch> -f flows=launch,flows/v3/F31*.yaml` (inputs in `scripts/qa/device/README.md`); harness checks: `node --test "scripts/qa/**/*.test.mjs"` |
| 6 | Only a real phone shows it: real push delivery (APNs / FCM), real Wi-Fi / cellular / airplane switching, lock-screen Live Activity, store-build signing, HealthKit / Health Connect | A physical row in the release-candidate checklist (section 4), plus a line in the bug block saying why nothing automated can reproduce it | n/a |

Rules:
- Pick the lowest row that can fail for the right reason. A UI bug caused by a server answer gets the row 2 test, plus a row 3 test only if the screen mishandles that answer.
- Never weaken validation, authorization or an existing test to make a fix pass.
- A mobile fix needs a new EAS build pair (Firoz) before a tester can verify it. Record the build number in the bug's status line.
- At most one review fix round, then re-scope smaller (AGENTS.md).

## 3 · Backfill: tester-reported mobile bugs found in the repo

Sources: Firoz's device findings on staging TestFlight build 5 and Play internal code 5 (23 Nov 2026; [`W14-diagnosis.md`](../specs/batches/W14-diagnosis.md), [`W14.md`](../specs/batches/W14.md)), his trainer-app list of 24 Nov (diagnosis #15–#28), and his findings on staging build 6 (`4db3f45`, 25 Nov; [`W14.md`](../specs/batches/W14.md) "Build-6 fixes"). The repo records no phone models, OS versions or per-bug Play version codes, and Firoz's screenshots are not in it, so those fields read `unknown`. Every row is **fixed in a merged PR, not yet verified on an installed build**: no re-test after build 6 is recorded (the W14 exit criteria still list "Firoz's device re-test of the 14 findings on the new builds").

Ten bugs of about twenty-eight findings are listed. The others (time-zone list #5, DOB picker and Android selection colour #14, notification and chart colours #8, wording #11, latency #1, trainer list 2 #15–#27) are in the same two docs and can be backfilled the same way.

| # | Bug (tester's words) | Build | Phone / OS | Account state | Steps / expected / actual (as sourced) | Sev | Fixed in | Regression check |
|---|---|---|---|---|---|---|---|---|
| 1 | "Submit intake" shows Loading, then the form again, stuck even after relaunch ([Z14-45](../specs/Z14-45.md)) | staging build 6 (`4db3f45`), iOS; Android runs the same code | unknown | trainee, onboarding persona, last intake step, online | Tap Submit intake. Expected: "waiting for your coach" screen. Actual: bare Loading page, then the form with a spinner. Cause: stale draft version gave 409 `ONBOARDING_VERSION_CONFLICT` and the error was wiped by a reload | P0 | [#605](https://github.com/thefitbud/thefitbud/pull/605) | `apps/mobile/src/screens/IntakeScreen.submit.render.test.tsx` |
| 2 | Intake steps "mostly blank space", no way to leave or sign out ([Z14-46](../specs/Z14-46.md)) | staging build 6, iOS | unknown | trainee, onboarding persona, intake in progress | Open intake. Expected: TR-03 layout, steps follow the form, ✕ with Finish later / Sign out. Actual: fixed five steps with one box each, no exit | P1 | [#606](https://github.com/thefitbud/thefitbud/pull/606), polish [#615](https://github.com/thefitbud/thefitbud/pull/615) | `apps/mobile/src/screens/intakeSteps.test.ts`, `IntakeScreen.layout.render.test.tsx`; Maestro `apps/mobile/.maestro/flows/v3/F01-first-install.yaml` |
| 3 | Workout logged twice, sync errors (diagnosis #13) | staging build 5 (TestFlight 5, Play 5) | unknown | trainee, active workout | Finish or discard a workout (double tap, or lock-screen log before finish). Expected: one workout. Actual: logged twice, sync errors. Exact steps: unknown | P0 | API [#529](https://github.com/thefitbud/thefitbud/pull/529), app [#550](https://github.com/thefitbud/thefitbud/pull/550) | `apps/api/src/routes/workouts.idempotent.test.ts`; `apps/mobile/src/trainee/ActiveWorkoutScreen.v3.test.tsx`, `workoutSession.actions.test.ts`; `apps/mobile/src/notifications/liveActivityOutbox.ended.test.ts` |
| 4 | Notification permission still "off" after enabling; reminders and nudges don't pop up (#10) | staging build 5 | unknown | trainee and trainer, push on in phone Settings | Enable notifications, wait for a reminder or nudge. Expected: banner, permission on. Actual: permission off, no pop-up | P0 | app [#539](https://github.com/thefitbud/thefitbud/pull/539), server Z14-4 (`[#531](https://github.com/thefitbud/thefitbud/pull/531)`), APNs env [#576](https://github.com/thefitbud/thefitbud/pull/576) | Logic: `apps/mobile/src/notifications/androidChannels.test.ts`, `foregroundHandler.test.ts`, `usePushPermission.test.tsx`. Real delivery: **missing — add at physical-device row I7 / A7** |
| 5 | Progress chart "7"s clipped; keypad hides the weight field (#6) | staging build 5 | unknown | trainee, Progress tab, logging weight | Open Progress, add weight. Expected: readable y-labels, field above keypad. Actual: labels clip to "7", keypad covers the field | P1 | [#544](https://github.com/thefitbud/thefitbud/pull/544) | `apps/mobile/src/trainee/ProgressTab.chart.test.tsx`, `apps/mobile/src/components/BottomSheet.test.tsx`; Maestro `flows/v3/F12-progress-weight.yaml` |
| 6 | Diet: cramped buttons, "isn't available" flash, portion / ate-out sheets collapsed, photo does nothing (#12) | staging build 5 | unknown | trainee, Diet tab | Log "something different", add a photo. Expected: full-screen sub-screens, photo attached. Actual: collapsed sheet, unavailable flash, photo never attached | P0 | [#549](https://github.com/thefitbud/thefitbud/pull/549), [#561](https://github.com/thefitbud/thefitbud/pull/561) | `apps/mobile/src/trainee/SomethingDifferentSheet.render.test.tsx`, `DietTab.photo.render.test.tsx`, `mealActions.test.ts`, `food/mealPhotoJobs.test.ts`, `apps/mobile/src/navigation/TraineeOverlay.mealLoad.render.test.tsx`; Maestro `flows/v3/F08-log-it-myself.yaml`, `F09-diet-edit-delete-late.yaml` |
| 7 | Lock-screen Log does nothing (iOS); Android notification differs and is not on the lock screen (#9) | staging build 5, iOS and Android | unknown | trainee, workout running | Tap Log on the lock screen. Expected: set logged in the right workout. Actual: nothing; Android shows ± steppers, not on lock screen | P1 | [#535](https://github.com/thefitbud/thefitbud/pull/535), [#550](https://github.com/thefitbud/thefitbud/pull/550) | Logic: `apps/mobile/src/notifications/liveActivityOutbox.test.ts`, `liveActivityOutboxEvent.test.ts`, `liveActivityNative.test.ts`. Lock-screen intent and rendering: **missing — add at physical-device row I4 (when a release touches Live Activity)** |
| 8 | Back exits the app on Android, does nothing on iOS (#28, Firoz list 2, 24 Nov) | staging build 5 family | unknown | trainer and trainee, any pushed screen | Press or swipe back from a sub-screen. Expected: go to the parent; only Attention (trainer) / Today (trainee) exits. Actual: exits on Android, nothing on iOS | P0 | [#545](https://github.com/thefitbud/thefitbud/pull/545), [#559](https://github.com/thefitbud/thefitbud/pull/559) | `apps/mobile/src/lib/useHardwareBack.test.tsx`, `apps/mobile/src/components/PushedScreen.test.tsx`, `apps/mobile/src/trainer/TrainerShell.nav.test.tsx`, `apps/mobile/src/trainee/traineeOverlayStack.test.ts`; Maestro `flows/v3/F30-trainer-back.yaml`, `F31-trainee-back.yaml` |
| 9 | Offline shown as an error; Today blocks pop in one by one (#3, #2) | staging build 5 | unknown | trainee, offline or slow network, Today | Open Today offline. Expected: neutral offline banner, whole-screen skeleton (TR-06e / TR-06f). Actual: crit-tinted error, partial blocks | P1 | [#546](https://github.com/thefitbud/thefitbud/pull/546) | `apps/mobile/src/trainee/TodayTab.offlineFirst.render.test.tsx`, `apps/mobile/src/sync/offlineFirst.test.tsx`; Maestro `flows/v3/F10-offline-sync.yaml`, `F27-offline-loading-errors.yaml`. Real network switching: physical row I6 / A6 |
| 10 | No RPE after a workout; View summary reopens "Save and share" (#4) | staging build 5 | unknown | trainee, just-finished workout | Finish, skip rating, tap View summary. Expected: read-only summary, rating can be added later. Actual: no way to rate, summary reopens the save sheet | P1 | API [#536](https://github.com/thefitbud/thefitbud/pull/536), app [#555](https://github.com/thefitbud/thefitbud/pull/555) | `apps/api/src/routes/workouts.feedback.test.ts`, `apps/mobile/src/trainee/WorkoutSummaryScreen.v3.test.tsx`, `apps/mobile/src/trainee/workout/rpeRating.test.ts` (the workout note shipped too: [#571](https://github.com/thefitbud/thefitbud/pull/571), [#579](https://github.com/thefitbud/thefitbud/pull/579), D-W14-34) |

Counts: 10 found, all fixed in merged PRs, none verified on an installed build yet. Eight have an automated regression check on `main`. Rows 4 and 7 have automated checks for their logic only; the user-visible result (a real push pop-up, the lock-screen Log) is missing and belongs on the physical rows below.

## 4 · Release-candidate checklist (Firoz: one iPhone, one Android phone)

Run before inviting more testers on a new build pair. Use the staging app (`com.thefitbud.mobile.staging`) for a staging-store candidate and the production app for a production candidate. Sign in with the QA accounts described in `docs/runbooks/qa-nightly.md` (emails in `apps/api/src/seed/qa/expectations.json`), not tester accounts; the demo personas in `docs/LOCAL_TESTING.md` work only on a local API. Copy these tables into the release PR or `docs/qa/RC-<build>/README.md`; keep screenshots free of personal data.

**Record first**

| Item | iOS | Android |
|---|---|---|
| Build under test | TestFlight build ____ | Play versionCode ____ |
| App version (`apps/mobile/app.json`) | ____ | ____ |
| Commit (from the EAS build page) | ____ | ____ |
| Previous beta build (upgrade rows) | build ____ | versionCode ____ |
| Phone model, OS version | ____ | ____ |

Result is **PASS**, **FAIL** or **Pending**. A FAIL becomes an intake block (section 1) the same day. Every physical row starts **Pending**: no one has run these for a release candidate yet.

### iPhone

| # | Check | Build | Result | Evidence | Date | Initials |
|---|---|---|---|---|---|---|
| I1 | Fresh install (delete the app first), sign in as a **trainee** QA persona, reach Today with no crash | | Pending | | | |
| I2 | Sign out, sign in as a **trainer** QA persona, reach Attention | | Pending | | | |
| I3 | Upgrade: install the previous beta build, sign in as a trainee with logged data, install the candidate over it (no delete). Still signed in, data intact | | Pending | | | |
| I4 | The journey(s) this release changed (list them in the release PR, one row each: ____) | | Pending | | | |
| I5 | Survives a restart: log a weight, force-quit, reopen: the value is still there and the trainer sees it on the client page | | Pending | | | |
| I6 | **Only if the release touches offline / sync:** log in airplane mode, switch Wi-Fi, cellular and airplane in turn, reconnect: the log syncs once (no duplicate), no error | | Pending | | | |
| I7 | **Only if it touches push or deep links:** with the app closed, the trainer sends a reminder; tap the push: the correct screen opens. Check `aps-environment` in the EAS build log | | Pending | | | |

### Android phone

| # | Check | Build | Result | Evidence | Date | Initials |
|---|---|---|---|---|---|---|
| A1 | Fresh install from the Play link, sign in as a **trainee** QA persona, reach Today | | Pending | | | |
| A2 | Sign in as a **trainer** QA persona, reach Attention | | Pending | | | |
| A3 | Upgrade: install the previous beta from Play, sign in with logged data, update to the candidate. Still signed in, data intact | | Pending | | | |
| A4 | The journey(s) this release changed (____) | | Pending | | | |
| A5 | Survives a restart: log a weight, force-stop the app, reopen: the value is there and the trainer sees it | | Pending | | | |
| A6 | **Only if offline / sync:** airplane-mode log, switch Wi-Fi / cellular / airplane, reconnect: synced once, no error | | Pending | | | |
| A7 | **Only if push / deep links:** tap a push with the app closed: correct screen; hardware back goes to the parent and exits only from Today or Attention | | Pending | | | |

Sign-off: the candidate goes to more testers only when every unconditional row is PASS, every conditional row that applies is PASS, and each FAIL has an intake block with an owner. Record the result and the build numbers in the batch report.
