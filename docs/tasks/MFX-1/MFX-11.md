---
id: MFX-11
title: "Trainer check-in review: loading state is a body skeleton, not a '?' header"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainer/CheckinReviewScreen.tsx
  - apps/mobile/src/trainer/checkinReview/* tests that cover this screen's loading state
  - apps/mobile/.maestro/flows/trainer/checkin-review.yaml (extend if a loading assertion is stable)
  - docs/qa/MFX-11/**
frames: []
model: sonnet
size: S
---
## Outcome
While a check-in review is loading, the trainer sees a labelled skeleton in the body. The client header is not painted with an empty name or a "?" avatar, and the loading indicator is not a misplaced empty view.

## Context
- Firoz, 30 Nov 2026: "Misplacement of loading in Checkin reviews."
- Decision **D-MFX1-18**. `CheckinReviewScreen.tsx` (~398-412): when `loading && !context` it renders an empty `View` with `styles.skeleton` and `accessibilityLabel="Loading"`, then **always** renders the header with `ClientAvatar` and `ClientNameLink` using `name`, which is empty until context arrives (`initialsFromName("") === "?"`).

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- If the name is already known from the opener, it may be passed in (same idea as MFX-9) and shown immediately; if it is not known, keep the skeleton and do not mount the header until `context` (or a passed name) exists.
- Check `CheckinsTab` / `checkinsList/List.tsx` only if the misplaced indicator is actually on the list (loading clears rows and shows a list skeleton under the title and tabs). The primary bug is the review screen. Do not take list files unless the cause is there; if it is, note it in the PR and stop rather than expand `files_owned` silently — actually, if a brief look shows the list is fine, leave it.

## Acceptance criteria
- [ ] Loading: a labelled body skeleton, no "?" avatar, no empty-name header, no unlabelled empty `View` as the only loading UI.
- [ ] Once loaded, the existing review layout is unchanged (photos, mark reviewed, and so on).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Render with `loading` and no context: skeleton is present; no "?" / empty `ClientAvatar`.
- Render with context: the existing header and body show, no skeleton.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainer | Open a check-in from Check-ins (slow network if possible) | Skeleton in the body; then the named review. No "?" flash |
| Android | Trainer | Same | Same |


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

