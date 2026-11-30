---
id: MFX-4
title: "iOS Steps stays Connected after a relaunch"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/steps/useStepsSetup.ts
  - apps/mobile/src/trainee/steps/StepsSetup.test.tsx
  - apps/mobile/src/lib/health/syncController.ts
  - apps/mobile/src/lib/health/syncController.test.ts
  - docs/qa/MFX-4/**
frames: []
model: sonnet
size: S
---
## Outcome
After the trainee connects Apple Health, More → Steps still says Connected after the app is killed and reopened, and today's steps still load.

## Context
- Firoz, 30 Nov 2026, iOS: connecting works, then a relaunch shows Not connected. Screenshot 1 is the Connected state just after connecting.
- Decision **D-MFX1-8**.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `useStepsSetup.ts:93-100`: on iOS, Connected is `permission === "granted"` or (`"requested"` and the in-memory snapshot is currently `"synced"`). HealthKit typically reports `"requested"`, not `"granted"`.
- `syncController.ts:58`: `syncedAt` starts `null` every process. The iOS override at `useStepsSetup.ts:158-160` (`snapshot.syncedAt !== null`) therefore fails on a fresh launch until a new sync finishes. `wasAsked` is already persisted (`fitbud.steps.permissionAsked`), but "connected" is not.

## Acceptance criteria
- [ ] A successful connect or auto-sync persists a connected flag in the existing secure store. After a process restart, the screen shows Connected from that flag and syncs in the background.
- [ ] The screen only returns to Not connected after a definite denial or a failed permission check, not because `syncedAt` was memory-only.
- [ ] Today steps still refresh when Connected. Copy stays the existing "Connected" / "Not connected" pills.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- After a successful sync, a new `useStepsSetup` mount (fresh in-memory controller snapshot) still reports `kind: "connected"` when the persisted flag is set.
- Clearing the flag / a denied result shows `connect`.
- Do not add a Maestro flow that depends on HealthKit in CI; device run covers it.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Connect Apple Health, force-quit, reopen, More → Steps | Still Connected; Today steps are a number, not "Set up" |
| Android | Trainee | Connect Health Connect, relaunch | Still Connected (no regression) |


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

