---
id: MFX-7
title: "Sync: one row per check-in action, and no raw server errors"
batch: MFX-1
depends_on: ["MFX-6"]
lane: mobile
wave: 3
files_owned:
  - apps/mobile/src/sync/engine.ts
  - apps/mobile/src/sync/engine.test.ts
  - apps/mobile/src/sync/engine.outbox.test.ts
  - apps/mobile/src/sync/actions.ts (only if stable ids are applied here)
  - apps/mobile/src/sync/outboxCopy.ts
  - apps/mobile/src/sync/outboxCopy.test.ts
  - apps/mobile/src/sync/outboxCopy.sheet.test.ts
  - apps/mobile/src/trainee/settings/SyncStatusScreen.tsx and tests
  - apps/mobile/src/trainee/dataCache.ts (`messageFromSyncResults` only, if MFX-6 did not already map the code)
  - docs/qa/MFX-7/**
frames: []
model: sonnet
size: M
---
> **1 Dec 2026:** MFX-6 is split into 6a/6b/6c. This task needs only **MFX-6a** merged.

## Outcome
The Sync page never shows raw API sentences. A failed check-in draft or submit is one row, with friendly copy, Try again and Remove. Details go to Sentry.

## Context
- Firoz, 30 Nov 2026, screenshot 5: "54 items couldn't be sent" of identical "Check-in · 11:07 am, Couldn't send" rows, each with the red text "The check-in was changed after this version was loaded."
- Decisions **D-MFX1-14**, **D-MFX1-11**. MFX-6 stops the form from enqueueing drafts against a submit in flight; this task makes the outbox and the Sync page safe even if a burst already happened, and for future saves.
- `failureReason` in `outboxCopy.ts:237` falls through to `row.lastError`. `messageFromSyncResults` in `dataCache.ts:385` can also pass the API body through `userFacingMessage`. `enqueueAndPush` mints a new `mutationId` when the caller does not pass one (`actions.ts:76`), and `saveDraft` / `submit` in CheckinScreen (owned by MFX-6) did not pass a stable id, so each draft was a new row. Engine enqueue only dedupes on the same `mutationId` (`engine.ts:146-148`).

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`. Re-read MFX-6's merged CheckinScreen before changing any shared helper.

## Acceptance criteria
- [ ] `checkin.save_draft` and `checkin.submit` reuse one mutation id (and idempotency key) per check-in id. A second enqueue updates or joins the existing row; it never adds a sibling.
- [ ] `failureReason` / Sync rows map `CHECKIN_VERSION_CONFLICT` (and other unmapped codes) to the D-MFX1-11 sentence, or "Couldn't send this check-in. Try again." Never the raw API sentence. Other already-mapped codes are unchanged.
- [ ] Identical leftover rows for the same record and operation are shown as one row, with one Try again / Remove. The "N items couldn't be sent" count matches distinct logical actions.
- [ ] `lastError` may still be stored for Sentry / debugging; it is not rendered. `scripts/check-user-facing-errors.mjs` / `no-raw-error-message` stay green.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Two `save_draft` enqueues for the same check-in id → one outbox row.
- `failureReason` for `CHECKIN_VERSION_CONFLICT` (and a raw `lastError` of the banned sentence) returns the friendly copy, never the raw sentence.
- Sync status list: 3 stored rows for one check-in submit collapse to 1.
- Mutation-check: a test fails if `SyncStatusScreen` renders `lastError` verbatim.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | After a refused check-in send, open Sync | At most one Check-in row; friendly copy; Try again / Remove; no raw conflict sentence |
| Android | Trainee Rahul | Same | Same |


## Out of scope (all MFX-1 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it; for check-in photos follow D-MFX1-12).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX1-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build (build 8) is queued after the batch, not from this task.

