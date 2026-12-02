# QA nightly and device-gate work: where it stands (handoff, 30 Nov 2026)

**Read this first if you are an agent picking up FitBud QA work.** This page covers one owner assignment (29–30 Nov 2026), run by a Claude Code orchestrator session plus implementer, reviewer and fix subagents. It says what was done, what is half-done and what is next. Every claim has a PR or run link; check `main` before acting, because it may have moved.

## The assignment, in short

1. **Fix the failing nightly** (`.github/workflows/qa.yml`, staging suites api / web / android / ios), and make reports say which versions they tested.
2. **Make mobile PRs exercise the app automatically:** a short native smoke via `.github/workflows/device.yml` (local API + demo seed). Trainee → loaded Today and trainer → loaded Attention, on Android and iOS.
3. **Strengthen three journeys** that could pass while users still saw a bug: F10 offline logging, F01 intake submission, and the weekly check-in round trip. Each needs isolated fixtures, an independent server read, and expected-vs-executed journeys in the run summary.
4. **A repeatable bug and release procedure** in the runbooks, including an RC checklist for physical phones.

Owner actions agents can't do (deploys, secrets, store builds, repo settings) are listed under "Owner actions".

## Status at a glance

| # | Milestone | State | PRs |
|---|---|---|---|
| 1 | Nightly fix | **Code merged; staging not re-verified** (needs a staging redeploy) | #622, #625, #627, #626, #635 merged |
| 2 | Device smoke on mobile PRs | **Live, not yet reliable after 00:00 IST** (fix attempt #637 closed, branch kept) | #623, #633 merged; #637 closed |
| 3 | Journeys F10 / F01 / check-in | **Not merged: #632 closed, work kept on branch `claude/qa-device-journeys`** | #632 closed |
| 4 | Bug and release procedure | **Done** | #628, #634 merged |
| — | Product bug: Android 16 hardware back closes the app | **Fixed and merged** (testers need a new EAS build) | #636 merged |

## Every PR from this work

| PR | Branch | What it is for | State |
|---|---|---|---|
| [#622](https://github.com/thefitbud/thefitbud/pull/622) | `claude/qa-web-staging-specs` | M1: trainer-web staging Playwright specs follow the v3 shell (exception review, private notes, Settings) | Merged |
| [#623](https://github.com/thefitbud/thefitbud/pull/623) | `claude/qa-device-pr-smoke` | M2: `device.yml` runs the native launch smoke automatically on mobile PRs and on pushes to main; scope, report and journey mapping | Merged |
| [#625](https://github.com/thefitbud/thefitbud/pull/625) | `claude/qa-api-d1-busy-version` | M1: API answers a D1 import-busy refusal with 503 DATABASE_BUSY (cherry-picks #453); `/health` reports the deployed commit (`release`) | Merged |
| [#626](https://github.com/thefitbud/thefitbud/pull/626) | `claude/qa-mobile-nightly-flows` | M1: nightly Maestro flows (auth, trainee, trainer) rewritten for the v3 app; meal-log really logs; seed guarantee extended to android/ios | Merged |
| [#627](https://github.com/thefitbud/thefitbud/pull/627) | `claude/youthful-darwin-wjml5i` | M1: suites wait for the last seed import (cherry-picks #454); queue-ios self-read retry and one queue order; meal-confirm seed guarantee; report records tested versions | Merged |
| [#628](https://github.com/thefitbud/thefitbud/pull/628) | `claude/qa-mobile-bug-release-procedure` | M4: `docs/runbooks/mobile-bug-and-release.md` (intake template, regression rule, 10 backfilled bugs, RC checklist) | Merged |
| [#632](https://github.com/thefitbud/thefitbud/pull/632) | `claude/qa-device-journeys` | M3: F10 offline, F01 intake and weekly check-in journeys with isolated fixtures, API verifier, expected-vs-executed summary | **Closed without merging** (30 Nov): the fix round regressed F01 (Android) and F10 (iOS); the branch is kept, so resume from a83f02c6 |
| [#633](https://github.com/thefitbud/thefitbud/pull/633) | `claude/qa-android-signin-flake` | M2 reliability: Android password sign-in types the email reliably (testID `sign-in-identifier`, focus wait, read-back) | Merged |
| [#634](https://github.com/thefitbud/thefitbud/pull/634) | `claude/qa-runbook-links` | M4: links the procedure from `qa-nightly.md` and `device-gate.md` | Merged |
| [#635](https://github.com/thefitbud/thefitbud/pull/635) | `claude/qa-checkin-refused-not-sent` | Product bug: an already-accepted check-in reads as sent, not as an error beside Send | Merged |
| [#636](https://github.com/thefitbud/thefitbud/pull/636) | `claude/android16-back-handler` | Product bug: Android 16 hardware back closes the app (predictive back opt-out) | Merged (30 Nov) after a fresh review |
| [#637](https://github.com/thefitbud/thefitbud/pull/637) | `claude/qa-launch-smoke-any-hour` | M2 reliability: launch smoke passes after midnight IST (Workout chip, banner testID; seed IST-day test) | **Closed without merging** (30 Nov): its shared-subflow change left 4 journeys failing in its own run; the branch is kept |
| [#638](https://github.com/thefitbud/thefitbud/pull/638) | `claude/qa-handoff-summary` | This handoff page | Merged with this page |
| [#453](https://github.com/thefitbud/thefitbud/pull/453), [#454](https://github.com/thefitbud/thefitbud/pull/454) | `fix/d1-import-busy-503`, `fix/qa-seed-before-suites` | Earlier unmerged hotfixes (17 Nov), reused by cherry-pick into #625 and #627 | Closed (superseded) |
| [#521](https://github.com/thefitbud/thefitbud/pull/521) | `cursor/z12-61-v3-flows-db78` | Older Cursor PR (Z12-61, 21 Nov), not from this work | Closed: stale and conflicting; possibly open findings listed in its closing comment |

Not from this work, but merged by other sessions while it ran and relevant to it: #630 (flaky mobile render tests) and #629 (Z14-55, e2e images settled before counting).

## 1. Nightly fix: merged

**What broke** (evidence from nightly runs [46211388010](https://github.com/thefitbud/thefitbud/actions/runs/46211388010), commit c6f8a6c, and [46100181130](https://github.com/thefitbud/thefitbud/actions/runs/46100181130), commit 6d0267d; every nightly since at least 19 Nov failed). There were several independent causes, not one shared one:

| Suite | First failure | Cause | Fixed in |
|---|---|---|---|
| api | `POST /auth/login signs in trainer` → 500 INTERNAL_ERROR | It ran during `seed-android`'s D1 import (01:32:53–01:33:00 UTC). D1 refuses all queries while an import runs | [#627](https://github.com/thefitbud/thefitbud/pull/627) (every suite `needs: seed-ios`) and [#625](https://github.com/thefitbud/thefitbud/pull/625) (the API answers 503 DATABASE_BUSY + Retry-After; the cron skips the tick) |
| api | meals confirm → 422 LOG_TIME_BEFORE_WINDOW | GitHub starts the "02:00 IST" cron 4–8 h late (06:00–10:30 IST), and all of QA Aarav's unlogged meals open at 13:00 IST or later | #627: seed guarantee `loggableMealsOnTrack` (an unlogged required meal from the day before); the test picks only meals whose window has opened and fails if the guarantee is missing |
| ios (28 Nov) | `queue-ios`: "no started queue-ios job" 1 s in, so iOS never ran (partial) | The Actions API briefly lists the run's own queue job as `queued` | #627 (self-read retry up to 3 min; `queue-ios` needs `queue-android`, so the two queues can't deadlock across runs) |
| web | 3 specs: no `?exception=`, no "Visible to" switch, no "More" link | `e2e-staging` specs predate the v3 / W13 / W14 trainer-web redesign | [#622](https://github.com/thefitbud/thefitbud/pull/622) |
| android / ios | 11/13 and 10/13 Maestro flows | the nightly flows (`apps/mobile/.maestro/flows/{auth,trainee,trainer}`) predate the v3 app | [#626](https://github.com/thefitbud/thefitbud/pull/626) (all flows rewritten; meal-log now really logs, and the guarantee covers the android and ios suites too) |

**Versions under test:** the nightly could not tell which API or web build staging served. Now `/health` returns `release` (the deploy's `SENTRY_RELEASE` commit, #625), and the web build carries `<meta name="fitbud-build">`. The report job writes `summary.json → versions` and warns when staging serves a different commit from the run (#627; documented in `docs/runbooks/qa-nightly.md`).

**Product bug found and fixed:** [#635](https://github.com/thefitbud/thefitbud/pull/635). A check-in already accepted by the server (an earlier offline send drained in the same push) was shown as an error beside the Send button. It now re-reads the check-in and shows done only when the server says submitted. A refused check-in was never shown as "Sent"; an early report claiming that was wrong.

**Device-gate evidence for #626** (local API, demo seed): [46318086750](https://github.com/thefitbud/thefitbud/actions/runs/46318086750). Android 13/13. iOS 9/13: all 4 failures are one open finding, a "reviewed your check-in" banner still up after 15 s (see Open items).

**Not yet done:** a green staging run. Staging must be redeployed from `main` first (owner action). Then the next nightly, or a `qa.yml` dispatch from `main`, is the verification. Read the "Tested:" line in its job summary.

## 2. Device smoke on mobile PRs: live

- [#623](https://github.com/thefitbud/thefitbud/pull/623): `device.yml` runs on every pull request. The `device-scope` job (`scripts/qa/device/pr-scope.mjs`) decides from the merge diff whether mobile-relevant paths changed: `apps/mobile`, its workspace packages, `packages/brand/app/`, root toolchain files and the harness. If they did, it runs both platforms, light theme, the `launch` flows, plus any journey whose flow files changed, plus `Device flows:` opt-ins from the PR body. `device-report` (`pr-report.mjs`) writes the app commit × platform × role/flow table and fails on any NOT RUN or FAIL row. A `push: main` run (launch only) keeps the native-build and AVD caches warm. There is no concurrency group (never cancel runs).
- **Check names:** `device-scope`, `device-harness-tests`, `device (android)`, `device (ios)`, `device-report` (`device-publish` runs on dispatch only).
- **Evidence:** [46268197345](https://github.com/thefitbud/thefitbud/actions/runs/46268197345) passed all four role/platform outcomes in about 23 min (Android 8m15s, iOS 21m27s) with warm caches. A cold run took about 47 min.
- [#633](https://github.com/thefitbud/thefitbud/pull/633) fixed an Android sign-in flake: the typed email sometimes didn't stick after a cold launch, in 3 of 5 attempts. The email field now has testID `sign-in-identifier`; on Android, `common/enter-email.yaml` (called by `common/sign-in-password.yaml`, `common/sign-in-code-request.yaml` and every journey that types an email, #641) waits for focus, types once and reads the value back.
- **Open problem:** the fix attempt [#637](https://github.com/thefitbud/thefitbud/pull/637) was closed without merging (see Open items, item 1). The launch smoke fails in every run started after 00:00 IST, because the demo trainee's Today state changes (a workout still to do; a reviewed check-in card). The flows assert the Workout chip and the banner testID instead. Until a fix lands, the device checks are unreliable for part of each day, so **do not make them required in branch protection yet.**

## 3. Journeys: PR #632 closed, work kept on its branch

[#632](https://github.com/thefitbud/thefitbud/pull/632), branch `claude/qa-device-journeys`, head a83f02c6:

- **Fixtures:** each journey makes a fresh client per platform and theme through the real API (invite, OTP via the local dev mail sink, accept; then intake, review, activation and plan publish as needed). Code: `scripts/qa/device/journeys/`.
- **Verifier:** `journey.mjs verify` reads the server through the API as the trainer and as the client, never the UI:
  - **F10:** exact weight and waist, once each, on the right trainee, created after reconnect. Offline proofs: Android `nc` from the emulator plus airplane mode; iOS stops the local API.
  - **F01:** submitted answers exact; the trainer sees `onboarding_submitted`.
  - **F11:** a check-in with a unique marker, reviewed with a reply; the client sees reviewed.
- **F10 negative tests** in `journeys.test.mjs`: missing, duplicated, wrong trainee, near value, no offline proof, early log.
- **Summary:** a journey × theme table with PASS / FAIL / NOT EXECUTED; a missing journey fails the platform (shown in run [46270572728](https://github.com/thefitbud/thefitbud/actions/runs/46270572728)).
- **Best run:** [46328093312](https://github.com/thefitbud/thefitbud/actions/runs/46328093312), all 3 journeys pass on Android and iOS in light and dark, each run twice with no data repair. It used the **Android API 35** emulator, because F01 fails on API 36 due to the Android 16 back bug (#636).
- **Review state:** a fresh review asked for fixes. Commit a83f02c6 addresses finding 1 (F01 is now split at kill/reopen, with an API checkpoint proving the back/✕ save) and finding 2 (one-time product retries show as "recovered by product retry"). **Not confirmed done:**
  - finding 3: limit ANR-dialog dismissal in `run-gate.sh` to the launcher/system UI;
  - finding 5: `pr-scope.mjs` should schedule journeys when `scripts/qa/device/journeys/*.mjs` changes, and expand a single journey-flow opt-in;
  - a device run on the final head;
  - the reviewer's re-check.
- **Decision recorded:** the trainer side of F01 is verified through trainer-scoped API reads, not a trainer screen.

## 4. Bug and release procedure: done

- [#628](https://github.com/thefitbud/thefitbud/pull/628): `docs/runbooks/mobile-bug-and-release.md` holds:
  - a bug intake template (build, phone/OS, account state, steps, expected, actual);
  - a regression-layer decision table (unit → API → component → web e2e → Maestro → physical only when nothing automated reproduces it);
  - a backfill of 10 tester-reported bugs from `docs/specs/batches/W14-diagnosis.md` and the W14 build-6 section, each with its fix PR and regression check;
  - a release-candidate checklist for one iPhone and one Android phone: record the TestFlight build / Play versionCode; fresh install; upgrade from the previous beta; the changed journey; a write that survives a restart; network switching and notification taps when relevant.
  - All physical rows are **Pending**.
- [#634](https://github.com/thefitbud/thefitbud/pull/634) linked it from `qa-nightly.md` and `device-gate.md`. `physical-device.md`, `store-release.md` and `mobile-distribution.md` were linked in #628.

## Product bug: Android 16 back closes the app (PR #636 merged)

[#636](https://github.com/thefitbud/thefitbud/pull/636), branch `claude/android16-back-handler`:

- **Bug:** with targetSdk 36 on Android 16, predictive back stops calling `Activity.onBackPressed()`, and RN 0.76's `ReactActivity` relies on it. So every `BackHandler` is silent and back closes the app. Intake answers are lost (Z14-46, D-W14-24, W14 diagnosis #28).
- **Fix:** the config plugin `apps/mobile/plugins/withPredictiveBackDisabled.js` sets `android:enableOnBackInvokedCallback="false"`, with a config test.
- **Status: merged (30 Nov) after a fresh review** (root cause confirmed in RN 0.76.9 `ReactActivity.onBackPressed`; config test mutation-checked). Device: on API 36 (run [46334993241](https://github.com/thefitbud/thefitbud/actions/runs/46334993241)), launch and F31 trainee back PASS; F30 fails the same way on API 35 ([46334995655](https://github.com/thefitbud/thefitbud/actions/runs/46334995655)), so that is unrelated. Real phones need a new EAS build.

## Known failures on `main` (recorded 1 Dec 2026, QA-2)

These fail on `main` itself, so a PR's device report showing them is not caused by the PR. Proof run: [46647922431](https://github.com/thefitbud/thefitbud/actions/runs/46647922431) on `main` 40f61315.

| Flow | Fails at | Platform |
|---|---|---|
| `device/z12-36/2` | the "Something different" step | both, as in the proof run |
| `device/z12-36/3` | `id: workout-day-cta` not found | Android |
| `device/z12-36/3` | "Log set" failure | iOS |
| F15 | `"SIGN-IN" is visible` | Android |
| F15 | `"Coached by Rahul.*" is visible` | iOS |
| F31 | `Element not found: Id matching regex: tab-progress` | iOS |

F15, F31 and z12-36/3 (iOS) added from FitBud UI device pass run [46855985757](https://github.com/thefitbud/thefitbud/actions/runs/46855985757) on `main` 5e58d02 (2 Dec 2026).

## Open items, in priority order

Every PR from this work is now merged or closed; nothing is open. The next agent should:

1. **Make the launch smoke pass at any hour.** Start from branch `claude/qa-launch-smoke-any-hour` (PR #637's closing comment has the evidence). Its idea works: assert the Workout chip, and wait on the banner by testID, not its copy. But changing the shared subflows left Z12-36 Today/Diet, F15, F31 and F33 failing in its run. Compare each with a `main` run at the same IST hour before deciding what the change caused. Until this lands, the PR device checks are unreliable after 00:00 IST.
2. **Fix the Android sign-in read-back flake.** Since #633, the email field sometimes still holds the placeholder (runs 46335888469 and 46335088756). It now fails loudly instead of retrying, but it fails PR runs.
3. **Resume the journeys.** Branch `claude/qa-device-journeys` at a83f02c6 (PR #632's closing comment): fix the F01 Android "Step 1 of 2" and F10 iOS offline-weight regressions, finish review findings 3 (ANR-dismissal scope) and 5 (pr-scope for journey scripts and single-flow opt-ins), run `flows=launch,journeys` on both platforms (API 36 now works with #636), get a fresh review, open a new PR.
4. **F30 trainer back** fails at `id: client-status is visible` on API 35 and 36 (runs 46334993241, 46334995655). It is existing and separate from #636.
5. **Staging verification of milestone 1:** after the owner's redeploy, read the next nightly's `summary.json` (status, `versions`, warnings).
6. **Follow-ups** (suggested, not started):
   - The iOS "reviewed your check-in" banner stays up longer than 15 s on the simulator (`apps/mobile/src/components/notice/NoticeHost.tsx` pan hold without release, or re-enqueue).
   - Move the remaining flows that tap the email placeholder to the `sign-in-identifier` pattern: F01, F02, F02b, F16, F17 and `device/z12-29|36|44|46`.
   - `api-smoke` never receives the seed run's dated `expectations.json`, so the "seeded loggable workout" tests always skip.
   - Intermittent iOS "Something went wrong" match in `common/assert-no-crash.yaml`.
   - Possible: on Android 15, the trainee Sync status Back button sits under the status bar (run 46296016601).
   - The possibly-open trainer findings from the closed #521 (zero counts while loading, the "Client" default name, Resolve disabled while reloading, the en-dash, the Android dark switch colour).
   - Before any future targetSdk bump (37+): the #636 opt-out is temporary; the real fix is RN 0.79+ / Expo SDK 54+.

## Owner actions (agents can't do these)

- Redeploy staging from `main`: `pnpm --filter @fitbud/api deploy:staging` and `pnpm --filter @fitbud/trainer-web deploy:staging`. Then confirm the nightly's "Tested:" line shows the run commit.
- After the launch smoke is fixed (item 1 above) and a week of PR runs stays green: add `device (android)`, `device (ios)`, `device-report` and `device-harness-tests` to the `main` ruleset's required checks. They skip, which counts as passing, on non-mobile PRs.
- #636 is merged: make a new EAS build so Android 16 testers get the back fix (it is a manifest change; a JS update can't carry it).
- Run the RC checklist in `docs/runbooks/mobile-bug-and-release.md` on the next release candidate.
- Optional: enable "Allow auto-merge" (strict up-to-date checks plus a fast-moving `main` made merges race).

## Decisions taken without waiting (decide-and-note)

- Accepted #454's trade-off: suites start after the last seed import, about 3 min later.
- The `loggableMealsOnTrack` seed guarantee covers the api, android and ios suites (not web), by un-logging the on-track client's latest required meal before the reference date.
- `device.yml` gets `push: main` (launch only) to keep caches warm.
- `apps/api` changes do not trigger the device smoke; API changes have their own contract, authorization and e2e tests.
- The F01 trainer side is verified through the API, not a trainer screen.
