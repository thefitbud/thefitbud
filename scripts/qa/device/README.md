# Device gate harness (Z12-35)

From W12 on, a mobile task is not done until it has been tapped through on devices: the
iOS simulator and the Android emulator, running the PR head as a native app, as every
role it touches, in light and dark, with zero crashes, red boxes or warnings in the
device logs (W12 prompt §3). This folder is the harness that does that, and
`.github/workflows/device.yml` runs it on GitHub-hosted runners.

The cloud sessions that build W12 run on Linux with no KVM and no Xcode, so the harness
runs in GitHub Actions, not in the session: an Android emulator on `ubuntu-latest` (with
KVM) and an iOS simulator on `macos-15`. Both are standard runners, free for this public
repository.

## Dispatching a run

Actions → **Device gate** → *Run workflow*, on the PR's branch. (The workflow only
shows up there once `device.yml` is on `main`.) From a terminal:

```bash
gh workflow run device.yml --repo thefitbud/thefitbud --ref <branch> \
  -f platforms=both -f themes=both -f flows=launch -f roles= -f extras=all
```

| Input | Values | Default | What it does |
|---|---|---|---|
| `ref` | a branch, tag or SHA | empty (the dispatched branch) | the app to build. `scripts/qa` comes from the workflow's commit; Maestro flows from `ref`, with harness flows added only where `ref` has none |
| `platforms` | `both`, `ios`, `android` | `both` | which jobs run |
| `themes` | `both`, `light`, `dark` | `both` | system themes the flows run in, one after the other |
| `flows` | comma-separated Maestro tags and/or path globs under `apps/mobile/.maestro` (union; an item matching nothing fails) | `launch` | `launch`, `full`, `device`, `trainee` …, or e.g. `flows/v3/F08*.yaml,flows/trainee/today.yaml` (`*` stays in a folder, `**` crosses folders) |
| `roles` | comma-separated `trainee`, `trainer`, `dual`, `auth` | empty | keeps only the selected flows tagged with one of these |
| `extras` | `all`, `none` | `all` | after the flows: push + lock-screen tap, Live Activity tap attempt, offline → online |
| `android_api` | an API level | `36` | the emulator image, `system-images;android-<n>;google_apis;x86_64` |

## On every mobile pull request (automatic)

Every pull request starts the workflow; its `device-scope` job decides
(`pr-scope.mjs`, from the merge commit's changed paths) and the device jobs are skipped
when nothing below changed, so the checks always exist and a skipped one never blocks.

**What triggers the smoke** (`MOBILE_RULES` in `pr-scope.mjs`; docs (`*.md`) and unit
tests (`*.test.*`, `*.spec.*`) outside the harness never do):

| Paths | Why |
|---|---|
| `apps/mobile/**` (app source, native config, `.maestro/` flows) | the app itself |
| `packages/api-client/**`, `contracts/**`, `core/**`, `tokens/**`, `ui-mobile/**` | the mobile app's workspace dependencies (`apps/mobile/package.json`; they depend only on each other and `@fitbud/config`) |
| `packages/config/tsconfig/**`, `tsconfig.base.json` | the tsconfig the packages above compile to `dist/` with (`@fitbud/config`'s ESLint, Vitest and SLO files never reach the app) |
| `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `.npmrc`, `.nvmrc`, `turbo.json` | the root install (catalog, overrides, the hoist patterns the native builds need), Node, and `pnpm build:packages`. Conservative: a lockfile change for another app also runs it |
| `scripts/qa/device/**`, `.github/workflows/device.yml`, and the shared build/report scripts the harness calls (`scripts/qa/build-android-apk.sh`, `build-ios-sim.sh`, `ios-build-helpers.sh`, `sign-ios-simulator-app.sh`, `simulator-keychain-entitlements.mjs`, `android-emulator-prep.sh`, `android-system-image.sh`, `summarize.mjs`) | the harness tests itself |

Also `packages/brand/app/` (the icon, splash and adaptive icon `apps/mobile/app.json` and
the bundle use). Not included: `apps/api`, `apps/trainer-web`, the rest of `packages/brand`
(not mobile dependencies; API changes have their own contract, authorization and e2e tests
in `ci.yml`).

`device-report` judges pull-request and push runs only. A dispatched task run picks its
own flows and roles, so its verdict stays the device jobs' gate summary.

**What a PR run does:** both platforms, **light theme only** (the simulators' default
appearance and the v3 mocks' primary set; sign-in and first-load breakage does not depend
on the theme, and dark stays covered by dispatched runs), **no extras**, native build from
the cache when no native input changed. Flows:

1. **`launch`** always: the demo trainee signs in and reaches a loaded Today, the demo
   trainer reaches a loaded Attention.
2. **Journeys the PR changed**: a changed journey flow under `apps/mobile/.maestro/flows/v3/`
   or `device/<task>/` runs itself; a changed subflow or `.js` script runs the journeys that
   call it (transitively), unless more than four do (the shared sign-in and wait subflows:
   `launch` covers those). The staging nightly flows under `flows/auth|trainee|trainer/`
   are not mapped (qa.yml runs them against staging).
3. **Journeys you opt in** with a line in the PR body, read live when the run starts:
   `Device flows: z12-44, flows/v3/F08*.yaml` (same tags and globs as the `flows` input;
   markdown around it is fine, HTML comments are ignored). An item that matches no flow
   fails `device-report`. Editing the body does not start a run: push a commit or use
   *Re-run all jobs* (the re-run reads the body again).

The longer journeys (the F-series as a whole, extras, dark) are not part of a PR run:
dispatch the gate for them as below.

**Checks** (stable names): `device-scope`, `device-harness-tests`, `device (android)`,
`device (ios)`, `device-report`. **The record** is `device-report`'s job summary: the app
commit (the PR head; the app is built from GitHub's merge commit, also shown), then one row
per platform × role for the launch smoke (PASS / FAIL / NOT RUN, never missing) and one row
per journey with platform, flow and result; each row is also a check annotation. Copy that
table into the PR when a journey matters for review. The run is named
`Device smoke · PR #<n> · <branch>`.

No secret is read (fork PRs run the same way; `device-scope` reads the PR body with the
read-only token), no staging URL is used, and nothing is ever cancelled: there is no
concurrency group, so a newer push runs alongside an older one.

## On every push to `main` (automatic, cache warming)

A push to `main` runs the same `device-scope` path rules, on the push's own
`before..after` range (a push can carry several commits; `HEAD^1..HEAD` would only see the
last merge; a new ref with no `before` falls back to `HEAD^1..HEAD`; `diffRange` in
`pr-scope.mjs`). When a device-relevant path landed, it runs the **launch flows only** on
both platforms, light, no extras; otherwise every device job is skipped. Its purpose is
the caches: GitHub lets a PR run restore caches saved on `main`, but a PR's own saves are
visible to that PR alone, so without a `main` run every new PR rebuilt the app natively
(about 30 minutes on iOS, 10 on Android). Nothing PR-specific happens on a push: no PR
body is read, no journeys are added, nothing is published to `refs/device-gate/`. The run
is named `Device smoke · main (push)`. No `schedule:` trigger exists.

## Scoped task runs (Firoz, 15 Nov 2026)

A W12 task's device run covers only the flows for the screens it changed, plus the **launch
smoke test** on iOS and Android: the app opens, sign-in works, Today loads
(`apps/mobile/.maestro/device/launch/`, tag `launch`: the demo trainee reaches a loaded
Today, the demo trainer `rahul.coach` reaches a loaded Attention). The older `smoke` flows
fail on the current app and are not part of this.

- Dispatch with `flows=launch,<task tag or flow globs>`. The list may mix tags and globs: an item
  with only letters, digits, `-` or `_` is a tag, anything else (a `/` or `*`) is a glob; the run
  is their union, and a tag or glob that matches no flow fails the dispatch, for example
  `-f flows=launch,z12-44` or `-f flows=launch,flows/v3/F08*.yaml`.
- Record in the PR which flows ran and why they cover the change.
- Before any device run, run typecheck, lint and the unit tests, and do the Expo web
  screenshot check against the v3 mocks (393x852, light and dark; method in
  `docs/qa/QT9/README.md` and `docs/qa/BT3d/QA-BT3d.md`).
- Z12-58 alone runs the full suite.

## What a run does

Per platform (jobs `device (android)` and `device (ios)`, ids `device-android` and
`device-ios`; the harness's unit tests run in their own job, `device-harness-tests`;
`device-scope` decides what runs and `device-report` writes the outcome table):

1. **Local seeded API** (`local-api.sh start`, in the background while the app builds):
   `pnpm db:reset` (or `pnpm db:reseed` once Z12-34 adds it, with `DEVICE_DB=reseed`),
   then `wrangler dev --local` on `127.0.0.1:8787` (the emulator reaches it as 10.0.2.2). Never staging, never a remote D1
   command.
2. **Build** (`build-app.sh`): the nightly build scripts, unchanged in behaviour
   (`scripts/qa/build-ios-sim.sh`, `scripts/qa/build-android-apk.sh`: staging variant,
   Release, Hermes bytecode, ad-hoc signed on iOS), with two optional hooks they now
   expose:
   - `QA_API_BASE_URL`: `http://127.0.0.1:8787` on iOS (the simulator shares the Mac's
     network), `http://10.0.2.2:8787` on Android (the emulator's view of the runner);
   - `QA_POST_PREBUILD_HOOK` = `patch-native.sh`, which edits only the **generated,
     git-ignored** native project after `expo prebuild`:
     - iOS: `NSAppTransportSecurity.NSAllowsLocalNetworking = true` (Expo's template
       normally has it already; the job log prints the stock value), and an
       `AppDelegate.mm` hook that logs every JS and native warning and error as
       `[fitbud-gate] js.warn …` / `js.error` / `native.warn` / `native.error`. A Release
       build otherwise drops warnings and writes no level next to a JS line.
     - Android: a network security config allowing plain HTTP to `10.0.2.2`,
       `127.0.0.1` and `localhost` only. The Release manifest has cleartext off (Expo
       enables it only in the debug manifest).
     - Theme, **harness-only; the shipped app follows the system from Z12-57**.
       `apps/mobile/app.json` sets `userInterfaceStyle: "light"`, which prebuild
       writes as `UIUserInterfaceStyle = Light`, so the iOS app would ignore
       `simctl ui appearance dark`. The patch sets `UIUserInterfaceStyle = Automatic`
       in the generated Info.plist. On Android that key needs `expo-system-ui`, which
       the app does not have, so React Native's `Appearance` already follows
       `cmd uimode night yes|no`; the patch only logs the generated `AppTheme`
       parent and switches it to `Theme.AppCompat.DayNight.*` if prebuild ever writes
       a light-only one. `app.json` / `app.config.js` are not changed. Each run
       records the mean screenshot luminance per theme (`shot-luma.mjs`,
       `<platform>/extras/theme.json`) as evidence that the app really switched.
   `app.config.js`, the config plugins and the native dependencies are not touched:
   native changes in W12 belong to Z12-57 only.
3. **Device**: iOS simulator `iPhone-16` on the newest iOS 18 runtime of Xcode 16.4,
   at `Asia/Kolkata` (`ios-sim.sh`). Xcode 16.4 is the newest toolchain Expo SDK 52 /
   RN 0.76 builds with (Xcode 26 is not supported, see `qa.yml`). Android: the
   `google_apis` x86_64 image at `android_api` (default 36, the latest stable), Pixel 6.
4. **Flows** (`run-gate.sh`): for each theme, `theme.sh` switches the system appearance,
   then Maestro runs the selected flows (`select-flows.mjs`) signed in as the local demo
   personas: `QA_TRAINER_EMAIL` rahul.coach, `QA_ONTRACK_EMAIL` aarav.ontrack,
   `QA_SLIPPING_EMAIL` rohan.slipping, `QA_DUAL_EMAIL` karan.dual, `QA_PASSWORD` the
   public demo password (read from `apps/api/src/seed/demo/spec.ts`), `DEVICE_THEME`
   and `DEVICE_PLATFORM`. The local API has no fixed sign-in code (that switch is
   staging-only), so the harness also passes `QA_DEV_MAIL_URL` (the runner's
   `http://127.0.0.1:<port>/dev/mail`): `common/sign-in-code.yaml` then reads the code
   it just requested from the local dev mail sink (`common/dev-mail-code.js`, run by
   Maestro on the runner) instead of `QA_OTP_CODE`. The nightly suite leaves it unset.
5. **Extras** (once, in the last theme): a push and a lock-screen tap on it, a
   lock-screen Live Activity tap attempt, and an offline → online round trip with a
   screenshot of each state. These are evidence, reported in the summary; the verdict is
   the flows and the logs. Each task states which outcome it needs (§3 item 5).
6. **Logs** (`logs.sh`, `scan-logs.mjs`) and **verdict** (`gate-summary.mjs`).

### Android adb link: steady waits, logcat restarts, one infra retry

The emulator's adb transport can drop for a few seconds (or about 30) after the snapshot
boot. Every run logs `adb: device offline` at boot. In runs 44130567993 (both attempts),
44135603252 and 44114041962 it dropped again during the light pass. Maestro failed the
running flow in 2–4 s with `Unknown error` (or dadb's `device 'emulator-5554' not found`),
and the single `adb logcat` stream exited. That truncated the log (17,972 and 11,489 lines,
against about 120,000 in a green run of the same flows), so the scan reported
`capture-empty` even though the app ran every later flow. This was the "app never starts"
flake in the W12 handoff. So:

- **Steady waits** (`android_wait_stable` in `lib.sh`): run-gate waits before the install,
  before each theme and before a retry. The link counts as steady after 8 one-second
  checks in a row in which `adb get-state` is `device`, `sys.boot_completed` is 1 and
  `pm path android` answers (`DEVICE_ADB_STABLE_CHECKS`). The waits are recorded in
  `extras/adb.json`.
- **Logcat restarts** (`logs.sh`): the stream restarts after each drop, from the last
  timestamp it wrote. Each restart is marked in the log and counted in
  `logs/<name>.reconnects` and in `extras/adb.json`.
- **One infra retry** (`infra-retry.mjs`): a failed flow runs once more only when all of
  these hold:
  - the failure is `Unknown error` or an adb transport error;
  - it failed within 15 s, too soon to reach an app screen;
  - Maestro's command log shows no completed step past launching the app;
  - the flow starts from a clean install (`launchApp` with `clearState: true`);
  - the device log for that pass shows no app crash, ANR, tombstone or red box.

  The summary always shows an **Infra retries** line, listing each retry and its outcome.
  A failure that was not retried shows the reason. A flow that fails its retry stays
  failed.

## Native-build cache

A full native build takes about 45 minutes on iOS (both simulator architectures) and 12 on
Android, and every W12 mobile task except Z12-57 is JS-only. So each job keys the built
app on its native inputs and, when nothing native changed, reuses it and swaps in only the
new JS bundle.

- **Key** (`native-fingerprint.mjs`): `apps/mobile` `app.json`, `app.config.js`,
  `eas.json`, `package.json`; `plugins/**`, `targets/**`, `modules/**` without their JS/TS;
  every external package in the installed dependency closure as `name@version` (workspace
  packages are JS and excluded, so their source changes still hit); every image and font
  under `apps/mobile` and `packages/*`; the build, signing and patch scripts; the Xcode
  version (iOS) or Java version (Android) and the runner image. The manifest of inputs is
  uploaded as `native-fingerprint-<platform>.json`.
- **Miss**: the full build (`build-app.sh`), then `actions/cache/save` of the `.app` / APK
  right after the build step, so a failing gate still saves it. iOS builds only the
  runner's architecture (`QA_IOS_ARCHS=arm64`).
- **Hit** (`swap-bundle.sh`): `expo export:embed --dev false --minify false` with the same
  variant environment (so the local API URL is inlined), Hermes bytecode with
  `react-native/sdks/hermesc` (`-emit-binary -O`, as the Release step), a check that the
  bytecode version equals the cached bundle's, then iOS: replace `main.jsbundle`, copy the
  assets, re-sign ad hoc (`sign-ios-simulator-app.sh`); Android: replace
  `assets/index.android.bundle`, drop the old signature, `zipalign`, sign with the
  well-known debug keystore (as Expo's Release template does) and `apksigner verify`.
- **Known staleness on a hit:** expo-constants' embedded config keeps the cached build's
  `extra.bundleCommit` (the dev-only commit badge, not shown in a Release build).
  Images cannot be swapped into an APK, which is why they are part of the key.
- The build mode and time are in the summary (`<platform>/extras/build.json`).

## How the gate maps to prompt §3

| §3 item | Where |
|---|---|
| 1. `ci`, `e2e`, `banned-strings` green | not this workflow: the existing required checks |
| 2. task flows on iOS sim + Android emulator, local seeded API, light + dark, every role, zero crashes/red boxes/warnings | `device.yml` inputs `flows`/`roles`/`themes`; `run-gate.sh`; `scan-logs.mjs` fails the job |
| 3. manual tap-through of every control | Maestro flows the task adds (Z12-58 writes `flows/v3/`), plus `lockscreen-tap.sh`/`find-element.mjs` for what Maestro cannot reach |
| 4. screenshots per mock ID, both themes, both platforms; parity rows | `<screen ID>-<theme>-<platform>.png` in the `device-<platform>` artifact (`shots/`), `copy-shots.sh` into `docs/qa/<task>/` or `docs/qa/W12/shots/`; `parity-gen.mjs` for the rows |
| 5. lock-screen, push, offline steps done and evidenced | `lockscreen-tap.sh`, `push.sh`, `network.sh`; results under `<platform>/extras/` and the screenshots |
| 6. what only a phone can prove goes on Firoz's checklist | see "Not covered by a simulator" below |

## Flows that need the device offline

Tag a flow `device-offline` and the harness runs it with the device offline. When any
selected flow carries that tag, the run switches to one Maestro invocation per flow, in
path order (`junit-01.xml`, `junit-02.xml` … per theme): `network.sh <platform> offline`
before a `device-offline` flow, `online` after it. The flows then share the app's state,
so only the first one should start with `launchApp: clearState: true`; the others use
`launchApp: stopApp: false` to bring the running app to the front.

Task-specific gate flows live in `apps/mobile/.maestro/device/<task>/`, outside the
nightly suite's `flows/**`, and are selected by tag or glob.

## Task checks you can dispatch

| Task | Dispatch | What it proves |
|---|---|---|
| Z12-33 (trainer cache late-write guard) | `--ref claude/Z12-33-cache-late-write -f flows=z12-33 -f platforms=both` (that branch needs this harness: merge `main` into it once Z12-35 lands) | `device/z12-33/`: Rahul signs in, loads Attention, Clients and a client, pulls to refresh and signs out; Priya signs in on the same install and sees none of Rahul's clients online or offline; Rahul signs back in and sees none of Priya's offline. Screenshots `shots/flows/rahul-*`, `priya-*`. One departure from docs/qa/Z12-33 step 8: Attention is the landing tab, so it loads online as Rahul signs in, before the device can go offline |

## Journeys that prove the saved state (owner's milestone 3)

Three user journeys whose verdict is what the API holds afterwards, not only what the
screen showed. Dispatch them with `flows=launch,journeys` (or one with `journey-f01`,
`journey-f10`, `journey-f11`). Flows: `apps/mobile/.maestro/device/journeys/`; harness side:
`journeys/` (`manifest.mjs` lists each journey's ordered flows).

| Journey | Fixture (before, per platform and theme) | Flows | Checked from the API after (as Rahul and as the client) |
|---|---|---|---|
| F01 intake | Rahul invites a fresh email with his "Quick intake — returning client"; the client accepts with a password and the invite OTP from the dev mail sink | F01-1: sign in, type step 1, Continue (save), type step 2, Android back to step 1 and back again (iOS: Back, ✕) which saves and opens "Finish later?", Keep going. **Checkpoint** (API, between the flows): still a draft, and step 2's answer, which only that leave-the-step save sent, equals what was typed. F01-2: kill and reopen (answers come back), submit, "… is building your plan", reopen (still waiting) | submitted, every answer exactly as typed, Rahul's client list shows `onboarding_submitted`, the client's read agrees. The trainer side is checked through Rahul's own trainer-scoped endpoints (`GET /onboarding/relationships/:id` and `GET /relationships` as the trainer), not a trainer screen: decided by the orchestrator for #632, since those endpoints are what the trainer apps read |
| F10 offline logging | a fresh client made coaching-active through the same calls (intake, review, configure, activate, published plan, today's meals); this run's exact weight and waist (one decimal, never `.0`) | F10-1 online; F10-2 `device-offline`: type the exact weight and waist, Sync status shows both waiting with their values, "Try sending now" says it can't reach FitBud, kill and reopen offline (offline banner, both still waiting); F10-3 online again: "All saved" without a tap | each value exactly once on this client (a duplicate, a missing one or one on another trainee fails), logged by the client, nothing else on the relationship, received by the server only after reconnect (server `createdAt` ≥ the moment the network came back); the device could reach the API before, could not at the start and end of F10-2 (Android: from inside the emulator, with `airplane_mode_on=1`; iOS: the API is stopped, curl from the Mac), and could after (`network.sh probe`) |
| F11 weekly check-in | a fresh coaching-active client; Rahul schedules today's check-in with his "Weekly coaching check-in" form | F11-1 the client sends a line carrying the run's code; F11-2 Rahul finds that client by name in Check-ins, sees the line, replies (and marks reviewed); F11-3 the client signs in again and sees it reviewed with the reply | that check-in reviewed, the marker answer once, the reply in the review, the client's read agrees |

How a run handles them (`run-gate.sh`): a selected journey makes the run go one flow at a time.
Before a journey's first flow in each theme, `journey.mjs setup` builds its fixture through the
public API (no test-only route; the dev mail sink is the one local-only endpoint) and the flows get
it as `J_*` Maestro env. A flow that fails ends the journey: its later flows are skipped and
recorded. A flow the manifest gives a checkpoint (F01-1) is followed by `journey.mjs checkpoint`,
which reads the server before the next flow; a failed checkpoint ends the journey. After its last
selected flow, `journey.mjs verify` writes `<theme>/journey-<id>.json`.

**Product retries are never silent.** Two flows may take the product's own retry once (F01-2:
"Submit intake" again after "Something went wrong on our side"; F11-1: the Today check-in card's
Try again), because the local `wrangler dev` proxy sometimes drops a POST. Each takes a screenshot
first (`journey-F01-submit-retry`, `journey-F11-checkin-card-error`); `verify` finds it, and also
lists the local API's 5xx or dropped-connection lines from the journey's part of `api.log`. Such a
pass reads **PASS (recovered by product retry: …)** in the Journeys table and `summary.json`, is
listed under "Journey warnings" and as a job warning, and two journeys in a row that needed a retry
fail the platform.
The fresh clients' passwords derive from a key that exists only in the job's environment
(`JOURNEY_KEY`); they are throwaway accounts on the runner's local D1 and are masked in
`maestro.log`.

**Expected vs executed.** `journeys-plan.json` lists the journeys the selection expects (the
`journeys` tag, a journey's tag, or any of its flows). The summary shows a table per platform
(journey × theme: PASS, FAIL or NOT EXECUTED) and a line per theme, `expected … · executed …`.
A journey expected but not executed (a filter dropped all its flows, setup crashed, a theme did
not run) or failed (a flow, a skipped flow, or a server check) fails the platform. Every check,
the fixture's client and expected values are in `summary.json`, published on
`refs/device-gate/<run id>`. Tests: `journeys/journeys.test.mjs` (missing, duplicated and
misfiled records fail the F10 verifier; an expected-but-not-executed journey fails the summary).

## Offline method per platform

- **Android: real airplane mode.** `adb shell cmd connectivity airplane-mode enable|disable`,
  read back from `settings get global airplane_mode_on`. The OS reachability signal
  changes exactly as on a phone.
- **iOS simulator: the local API is stopped**, not the network (`local-api.sh stop`,
  then `serve` + `wait` on the same D1 state). The simulator has no airplane mode and
  shares the Mac's network stack; blocking the host or the port with `pf` would also cut
  the runner's connection to GitHub, and the Network Link Conditioner is not scriptable
  on a hosted runner. Every FitBud request then fails with "connection refused", which
  is what the app's reachability probe sees offline. Not exercised on iOS: the OS
  reachability signal (NWPathMonitor / NetInfo once Z12-57 adds it) — Firoz's checklist.

## Push method per platform

The payload is built by `push-payload.mjs` in the app's real shape: the
`pushPayloadSchema` routing data (ids only), validated against the built contract, with
the text the API sends (`apps/api/src/lib/expo-push.ts`: title "FitBud", body = the
type's label), in Expo's envelope.

- **iOS: `xcrun simctl push <udid> com.thefitbud.mobile.staging <payload.apns>`.** The
  routing data is the APNs `body` key next to `aps`, exactly as the Expo Push Service
  sends it, so the banner or lock-screen entry is the app's own and a tap reaches
  `expo-notifications`' response listener and the app's routing (`openListener.ts`).
- **Android: `fcm-broadcast` when the APK has a Firebase config, else
  `shell-notification`.**
  - `fcm-broadcast`: `adb root` (the `google_apis` image allows it), then `am broadcast`
    of `com.google.android.c2dm.intent.RECEIVE` with Expo's FCM data map to the app's
    `FirebaseInstanceIdReceiver`. Used only when the APK carries `google_app_id`:
    without a Firebase config, FirebaseMessaging is not initialised and the broadcast
    would crash the app instead of testing it.
  - `shell-notification`: `adb shell cmd notification post` with the same title and
    text. Owned by the shell, so it proves the lock-screen tap mechanics only; a tap
    opens nothing. **This is what runs on CI today**: `google-services.json` is an EAS
    file secret and the gate holds no secrets. App routing of a real Android push stays
    on Firoz's device checklist.
  The method used is in `android/extras/push.json`.

## Lock-screen taps

Maestro cannot tap the lock screen. `lockscreen-tap.sh` does it:

- **iOS: `idb`** (fb-idb + idb_companion, installed best effort by the workflow: the
  Homebrew formula builds only with Xcode 26, so the step builds it with the image's Xcode
  26 and switches back to 16.4, else falls back to the prebuilt v1.1.8 release binary):
  `idb ui button HOME`, the push, `idb ui button LOCK` (twice if the first press leaves
  the display off), `idb ui describe-all --json` (springboard elements included),
  `find-element.mjs` to locate the entry, `idb ui tap x y`, then `describe-all` again to
  see whether the app is the frontmost Application. XCUITest springboard queries would
  work too but need a UI-test target compiled on the runner. Without idb the outcome is
  `unavailable` and the rest of the gate still runs.
- **Android: UiAutomator**: `KEYCODE_HOME`, the push, `KEYCODE_SLEEP`, `KEYCODE_WAKEUP`,
  `uiautomator dump`, `find-element.mjs`, `input tap` twice (the keyguard asks for a
  second tap), then `dumpsys window` for the focused package.
- **Live Activity** (`lockscreen-tap.sh <platform> <theme> live-activity "<match>"`):
  same mechanics, no push. The app starts its Live Activity (iOS) / ongoing workout
  notification (Android) itself during a workout, so a task starts a workout first
  (Z12-48). With none on screen the outcome is `not-found`.

Outcomes: `opened-app`, `tapped-no-app`, `not-found`, `unavailable`, in
`<platform>/extras/lockscreen-<target>.json`, with `lockscreen-<target>-before/after`
screenshots and the raw screen dumps under `lockscreen/`.

## Log-failure rules

`scan-logs.mjs` fails the run on any of these in the app's device log
(iOS: `xcrun simctl spawn <udid> log stream --style compact --level debug --predicate
'process == "<CFBundleExecutable>"'` plus any crash report the app wrote; Android:
`adb logcat -v threadtime`, streamed, buffers at 16 MB):

| Kind | Android | iOS |
|---|---|---|
| `crash` | `FATAL EXCEPTION` naming the app, `ANR in` the app, a native tombstone (`>>> com.thefitbud.mobile…`) | a crash report (`.ips`), or the nightly scan's patterns (`RangeError`, `SIGABRT`, `EXC_BAD_ACCESS`, uncaught exception, …) |
| `redbox` | `E ReactNativeJS/ReactNative` with RCTRedBox, LogBox, Render Error, Invariant Violation, Unhandled JS Exception | the same text at error level |
| `js-error` | `E ReactNativeJS` (console.error) | `[fitbud-gate] js.error`; without the AppDelegate patch, an error-level `[com.facebook.react.log:javascript]` line |
| `js-warn` | `W ReactNativeJS` (console.warn) | `[fitbud-gate] js.warn` |
| `rn-error` / `rn-warn` | `E` / `W ReactNative` (native side; LogBox shows these in a dev build) | `[fitbud-gate] native.error` / `native.warn` |
| `react-warning` | "Requiring unknown module", "Encountered two children", "Each child in a list", "VirtualizedLists should never be nested", "Possible unhandled promise", anywhere | same |
| `capture-empty` | the log never shows `Running "main"`: the app's output was not captured, so the scan proved nothing | same |

React's dev-only warnings (keys, nested lists, two children) are not emitted by a
Release build at all; they are caught in a dev build by
`apps/mobile/.maestro/common/assert-no-crash.yaml` (now including those five strings)
and in unit tests by the shared `packages/config/vitest/fail-on-console.js`, which fails any
vitest test, in every workspace, that calls `console.error` (D-W12-28).

**Allow-list:** `allowlist.json`, `[{ "pattern": "<regex>", "platform":
"ios|android|both", "reason": "<why>" }]`. An entry without a written reason (20+
characters) fails the scan. It shipped empty: nothing is allowed without a reason in the
PR that adds it, and every entry is temporary: its reason names the task that removes it
(the harness test checks this). Entries and their removal are batch decisions. It is
empty again: the one W12 entry (D-W12-33, the iOS shadow ADVICE) was removed by Z12-38,
which made the in-app banner's fill opaque.

## Artifacts

Each job uploads `device-<platform>` (14 days), the whole `qa-results/device/`:

```
shots/<screen ID>-<theme>-<platform>.png      screens named by the flows (takeScreenshot: TR-26e)
shots/flows/<name>-<theme>-<platform>.png     every other Maestro screenshot (older flows, failures)
shots/lockscreen-*-<theme>-<platform>.png     lock-screen before/after; offline-app, online-app
<platform>/summary.md, summary.json           the verdict (also in the job summary)
<platform>/<theme>/junit.xml, maestro.log     Maestro per theme (demo password masked)
<platform>/scan.json                          log findings
<platform>/extras/*.json                      push, lock-screen and offline evidence
logs/<platform>-device.log, *.ips, api.log    device log, crash reports, local API log
lockscreen/                                   raw idb / uiautomator dumps
```

A dispatched run also publishes its screenshots and verdict files (summaries, `scan.json`,
JUnit, extras; no logs or raw dumps) as one commit on `refs/device-gate/<run id>` (the
`device-publish` job; a re-run publishes `refs/device-gate/<run id>-<attempt>`, so no ref
is ever overwritten). It is not a branch and starts no workflow. Agents never delete these
refs; Firoz can prune old ones with `git push origin --delete refs/device-gate/<id>`. Cloud agent sessions
cannot download Actions artifacts (the blob host is not on their allowlist), so they use
this ref instead of `gh run download`:

```bash
git fetch origin refs/device-gate/<run id>:refs/device-gate/<run id>
mkdir -p /tmp/device-run && git archive refs/device-gate/<run id> | tar -x -C /tmp/device-run
scripts/qa/device/copy-shots.sh /tmp/device-run docs/qa/Z12-44
```

Copy the screen shots into the repository with `copy-shots.sh`:

```bash
gh run download <run id> --repo thefitbud/thefitbud --pattern 'device-*' --dir /tmp/device-run
scripts/qa/device/copy-shots.sh /tmp/device-run                 # -> docs/qa/W12/shots/
scripts/qa/device/copy-shots.sh /tmp/device-run docs/qa/Z12-44  # or a task's own folder
```

## Parity matrix rows

`parity-gen.mjs` keeps `docs/qa/W12/parity.md` holding one row per screen ID × theme of
`docs/design/v3/screen-profile.md` (185 screens, 370 rows). It reads every table with a
screen-ID and a theme column (the committed file has a Trainee and a Trainer table with
different columns), never rewrites an existing row, `—` placeholders included, and appends
only missing rows, each to its own section's table (TM- rows to Trainer) in that table's
columns. On the committed file it changes nothing. `--check` exits 1 when rows are
missing and writes nothing; `--stdout` prints instead of writing.

## Files

| File | Purpose |
|---|---|
| `lib.sh` | shared helpers (bash 3.2-safe: macOS runners) |
| `local-api.sh` | seed + serve / wait / stop the local API |
| `build-app.sh`, `patch-native.sh` | build against the local API; patch the generated native project |
| `ios-sim.sh` | create and boot the simulator |
| `theme.sh`, `network.sh`, `push.sh`, `push-payload.mjs` | theme, offline/online, push |
| `screenshot.sh`, `collect-shots.mjs`, `copy-shots.sh` | screenshots and their names |
| `logs.sh`, `scan-logs.mjs`, `allowlist.json` | device logs and the failure rules |
| `shot-luma.mjs` | mean screenshot luminance per theme (did the app switch theme?) |
| `lockscreen-tap.sh`, `find-element.mjs` | lock-screen notification and Live Activity taps |
| `select-flows.mjs`, `run-gate.sh`, `gate-summary.mjs` | flow selection, the run, the verdict |
| `pr-scope.mjs`, `pr-report.mjs` | pull requests: whether the smoke runs and which journeys; the app commit × platform × role/flow outcome table |
| `infra-retry.mjs` | which failed Android flows failed on the adb link and may run once more |
| `native-fingerprint.mjs`, `swap-bundle.sh` | native-build cache key; JS-bundle swap on a hit |
| `parity-gen.mjs` | parity matrix rows |
| `journeys/` | the device journeys: manifest, fixtures, API verifiers, `journey.mjs` (plan, setup, record, probe, verify) |
| `*.test.mjs` | unit tests, run by `node --test "scripts/qa/**/*.test.mjs"` |

## Not covered by a simulator (Firoz's checklist, Z12-58)

A real push from the API through Expo/APNs/FCM and its lock-screen tap on Android; the
Live Activity look and its Log/Open taps on a real lock screen; the OS reachability
signal on iOS; haptics; keep-awake; real airplane mode → log → reconnect on iOS.
