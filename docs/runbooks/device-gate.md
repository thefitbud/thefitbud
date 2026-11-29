# Runbook · the W12 device gate

From W12 on, a mobile task merges only after the device gate ran its flows on the iOS
simulator and the Android emulator, against the local seeded API, in light and dark, with
zero crashes, red boxes or warnings (W12 prompt §3, D-W12-16). The workflow is
`.github/workflows/device.yml` ("Device gate"); the harness and every rule it applies are
described in `scripts/qa/device/README.md`. It is not a required check.

## 0. It runs by itself on mobile pull requests

A PR that changes the mobile app, a workspace package it depends on
(`packages/api-client|contracts|core|tokens|ui-mobile`), the root install or toolchain
(`pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `.npmrc`, `.nvmrc`,
`turbo.json`, `tsconfig.base.json`, `packages/config/tsconfig/`, the app icon and splash in `packages/brand/app/`) or the harness gets a
short native smoke automatically: Android and iOS, light theme, no extras, the `launch`
flows (trainee → loaded Today, trainer → loaded Attention), plus any journey whose flow file
(or a subflow or script it calls) the PR changed, plus any you list in the PR body:

```text
Device flows: z12-44, flows/v3/F08*.yaml
```

Read the result in the `device-report` check's summary: app commit, then platform × role
for the launch smoke and platform × flow for each journey, each PASS / FAIL / NOT RUN. Put
that table (or the journey rows) in the PR. The full rules (exact paths, the fan-out cap,
what is never mapped) are in `scripts/qa/device/README.md`, "On every mobile pull
request". Checks: `device-scope`, `device-harness-tests`, `device (android)`,
`device (ios)`, `device-report`. The task's full device run (both themes, extras, its own
flows) is still the dispatch below.

After a merge, the push to `main` runs the same path rules on the push's range and, when a
device-relevant path landed, the launch flows only (both platforms, light, no extras). It
keeps the native-build and AVD caches warm in `main`'s scope, which is the only scope every
PR run can restore from, so PR runs normally build from the cache. It reads no PR body,
adds no journeys and publishes nothing.

## 1. Dispatch it for your task

Run it on your PR's branch, or on `main` with `ref` set to your branch:

```bash
gh workflow run device.yml --repo thefitbud/thefitbud --ref main \
  -f ref=claude/Z12-44-workout-tab \
  -f flows=z12-44 -f roles=trainee -f platforms=both -f themes=both -f extras=all
```

| Input | Use |
|---|---|
| `ref` | the branch, tag or SHA whose app to build; empty = the branch the workflow runs from. `scripts/qa` (the harness) always comes from the workflow's own commit, so a branch made before the harness changed still gets today's gate. Maestro flows come from your ref: your own `common/` and `device/` files win, and the harness only adds flow files your branch does not have |
| `flows` | a Maestro tag (`launch`, `full`, your task's tag), several tags (`launch,z12-44`), or path globs under `apps/mobile/.maestro` (`flows/v3/F08*.yaml`) |
| `roles` | optional filter: `trainee`, `trainer`, `dual` |
| `platforms`, `themes` | `both` unless you are re-running one side |
| `extras` | `all` adds the push + lock-screen tap, Live Activity tap attempt and offline/online samples |
| `android_api` | emulator image, default 36 |

Put task-only flows in `apps/mobile/.maestro/device/<task>/` with a task tag; tag a flow
`device-offline` to run it with the device offline (the run then goes one flow at a time,
in path order; only the first flow should `clearState`). Screenshots a flow names after a
v3 screen (`takeScreenshot: TR-26e`) are saved as `TR-26e-<theme>-<platform>.png`.

```bash
gh run list --repo thefitbud/thefitbud --workflow device.yml --limit 3   # find the run
gh run watch <run id> --repo thefitbud/thefitbud                          # never cancel it
```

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

## Journeys (owner's milestone 3)

`-f flows=launch,journeys` runs the three journeys that prove the state they leave on the
server (F01 intake, F10 offline logging, F11 weekly check-in), each on a fresh fixture made
through the local API, so a rerun needs no data repair. The summary's **Journeys** table
lists them as expected and executed per theme; one that is missing or failed fails the job.
Details: `scripts/qa/device/README.md`, "Journeys that prove the saved state".

## 2. Read the result

- **Job summary** (`device (ios)`, `device (android)`; on a PR or a push to `main` also `device-report`'s outcome table): PASS/FAIL, the reasons, flows per
  theme, the first log findings, and the evidence lines (build mode and time, push method,
  lock-screen outcome, offline method, mean screenshot luminance per theme).
- **The job fails** when a flow fails in any theme, or the device log shows a crash, red
  box, LogBox, `console.error` / `console.warn`, a React warning, or never shows the app
  starting. Nothing is allow-listed without a written reason
  (`scripts/qa/device/allowlist.json`).
- **Artifacts** `device-ios` / `device-android` (14 days): `shots/`, `<platform>/summary.md`,
  JUnit and Maestro logs per theme, `logs/` (device log, crash reports, API log),
  `lockscreen/` dumps, the native fingerprint manifest.
- **Finding your run:** each dispatched run is named `Device gate · <app ref> · <flows>` (the `run-name`), so list the device.yml runs and pick the one named after your branch. Every dispatched run's `head_branch` is `main`. A PR run is named `Device smoke · PR #<n> · <branch>`.
- **`refs/device-gate/<run id>`** (dispatched runs only; a re-run is `<run id>-<attempt>`):
  the screenshots and verdict files as one commit, for cloud agent sessions, which cannot download artifacts (the artifact
  blob host is not on their network allowlist).
- Copy your screens into the repository (a cloud session uses the ref; with `gh` and
  artifact access, `gh run download <run id> --repo thefitbud/thefitbud --pattern 'device-*' --dir /tmp/device-run` works too):

```bash
git fetch origin refs/device-gate/<run id>:refs/device-gate/<run id>
mkdir -p /tmp/device-run && git archive refs/device-gate/<run id> | tar -x -C /tmp/device-run
scripts/qa/device/copy-shots.sh /tmp/device-run docs/qa/<task ID>
node scripts/qa/device/parity-gen.mjs        # adds only missing rows, to their section's table; never rewrites a row
```

Then fill your rows in `docs/qa/W12/parity.md` and list `screen ID → control → result` in
the PR (§3 items 3–4).

## 3. Timing

A full native build is about 33 minutes on iOS (arm64 only) and 8–12 on Android. When no
native input changed (every W12 task except Z12-57), the native build comes from the cache
and only the JS bundle is rebuilt and swapped in; the summary's `build` line says which.
The flows take about 7 minutes per theme per platform for the four smoke flows.

## 4. What the gate cannot prove

Real pushes through Expo/APNs/FCM, the Live Activity on a real lock screen, iOS OS
reachability, haptics and keep-awake: those go on Firoz's device checklist (Z12-58).

See also: [`mobile-bug-and-release.md`](mobile-bug-and-release.md) for the mobile bug intake template, the regression rule and the release-candidate checklist.
