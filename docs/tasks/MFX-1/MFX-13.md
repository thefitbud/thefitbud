---
id: MFX-13
title: "Workout tab: offline copy is not duplicated or shown out of context"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/WorkoutTab.tsx
  - apps/mobile/src/trainee/WorkoutTab.render.test.tsx
  - apps/mobile/src/trainee/WorkoutTab.pendingSummary.test.tsx (only if the copy is asserted there)
  - docs/qa/MFX-13/**
frames: []
model: sonnet
size: S
---
## Outcome
On the Workout tab, "Saved on phone · Not sent yet" appears only when something is actually waiting in the outbox. The unavailable-plan card does not repeat "Couldn't load your plan" in the title and the body.

## Context
- Firoz, 30 Nov 2026, screenshot 6 (Workout, 25 Nov): red "You're offline. We'll retry when you're back.", grey "Saved on phone · Not sent yet", and a card titled "Couldn't load your plan" whose body starts with the same sentence.
- Decision **D-MFX1-19**.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `WorkoutTab.tsx:1269-1273`: `props.offline` always paints "Saved on phone · Not sent yet", with no check for waiting outbox rows.
- `WorkoutTab.tsx:1306-1320`: the card title is "Couldn't load your plan" and the body is `PLAN_UNAVAILABLE_MESSAGE`, which (shared with Today, `TodayTab.tsx:187`) is "Couldn't load your plan. Check your connection and try again" — duplicated title and body.

## Acceptance criteria
- [ ] "Saved on phone · Not sent yet" shows only when at least one workout-related (or, if cheaper and still accurate, any) outbox row is waiting or refused-and-kept. Offline with an empty outbox shows only the existing red / banner offline copy.
- [ ] Unavailable-plan card: title "Couldn't load your plan"; body "Check your connection and try again." plus Try again. Do not change Today's own use of the shared constant unless you split the constant so Today does not regress.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Offline, empty outbox: no "Saved on phone · Not sent yet."
- Offline, a waiting workout row: the line is visible.
- Unavailable card body does not start with "Couldn't load your plan."

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Workout tab in airplane mode, nothing waiting | Offline banner only; plan card body does not repeat the title |
| iOS | Trainee Rahul | Log or start a workout offline, open Workout | "Saved on phone · Not sent yet" is appropriate |


## Out of scope (all MFX-1 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX1-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build (build 8) is queued after the batch, not from this task.

