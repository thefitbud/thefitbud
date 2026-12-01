---
id: MFX-9
title: "Trainer resolve from client details: no '?' loading state; next and previous"
batch: MFX-1
depends_on: []
lane: mobile
wave: 2
files_owned:
  - apps/mobile/src/trainer/ExceptionReviewScreen.tsx
  - apps/mobile/src/trainer/ExceptionReviewScreen.states.test.tsx
  - apps/mobile/src/trainer/TrainerShell.tsx (only the exception overlay props: pass display name and the client's item list / pager callbacks)
  - apps/mobile/src/trainer/ClientStatusScreen.tsx (only the onOpenException arguments)
  - apps/mobile/src/trainer/review/reviewSheetNav.ts and tests (reuse, or a thin client-scoped helper beside it)
  - apps/mobile/.maestro/flows/trainer/attention.yaml or clients.yaml (extend if a stable path exists)
  - docs/qa/MFX-9/**
frames: []
model: sonnet
size: M
---
## Split for Claude Pro (FitBud UI, 1 Dec 2026)
Run as **two PRs, one session each, in order** (same files):

| Part | Scope | Size |
|---|---|---|
| **MFX-9a** · no "?" loading | AC 1 and AC 2 only: pass the client's display name from `ClientStatusScreen` through `TrainerShell` into `ExceptionReviewScreen`; skeleton until a name exists; never `initialsFromName("")`. Tests: the first two bullets of "Tests to add". Files: `ExceptionReviewScreen.tsx` and its states test, `TrainerShell.tsx` (exception overlay props only), `ClientStatusScreen.tsx` (`onOpenException` arguments only). | S |
| **MFX-9b** · next / previous | AC 3 and AC 4: the client-scoped pager, reusing `review/reviewSheetNav.ts`. Test: the pager bullet. Maestro extension here, if a stable path exists. | S–M |

MFX-9b is lower priority (Firoz's suggestion, not a bug) and sits later in `docs/tasks/PRIORITY.md`.

## Outcome
Opening an item to resolve from a client's page shows a proper skeleton, then the client's first name (never a "?" avatar). After noting or resolving, and while the item is open, the trainer can move to the next or previous open item for that client, as on Attention.

## Context
- Firoz, 30 Nov 2026, screenshot 4: from client details, the resolve screen is blank except an orange circle avatar with "?" and a chevron ("Meal change"). Also: after noting or resolving, or while open, offer next / previous like Attention.
- Decision **D-MFX1-16**. `initialsFromName("")` returns `"?"` (`M2Layout.tsx:72`). `ExceptionReviewScreen` is opened from `TrainerShell` with only `exceptionId` (`TrainerShell.tsx:435-440`); the client page already has `displayName` and does not pass it (`:452-454`). Identity renders once `detail` exists, even if `client` / name is still empty (`:611-635`). Attention's pager lives on `ReviewSheet` / `reviewSheetNav.ts` and is not wired on this screen.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- Loading / missing name: confirmed as above. The in-file `LoadingSkeleton` is fine; it is not used once `detail` is present, which is when the "?" appears if the name has not arrived (or was never passed).
- No pager props on the client-details path. Do not change AttentionTab socket wiring (TWL-M1).

## Acceptance criteria
- [ ] From client details, the first paint is the exception skeleton (or the named header if the name was passed in). Never an avatar of "?" with a chevron and a blank body.
- [ ] The header uses the name passed from the client page immediately, and keeps it when the detail loads.
- [ ] Next / previous step through that client's open items (same order as Attention for that client). The control is present while the item is open, and after it is noted or resolved, and is hidden when there is only one item. Labels use first names only.
- [ ] Opening from Attention still works; do not regress its pager.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Open with `displayName` and no detail yet: skeleton or named header, no "?".
- Open with `detail` and an empty client name: still no "?" if a passed-in name exists; if neither exists, skeleton until a name arrives.
- Pager: two open items for the same client; next / previous move between them; after resolve, next still works.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainer | Open a Meal change (or any item) from a client's page | Named header, no "?" flash; after Note or Resolve, next / previous are available when there is another item |
| Android | Trainer | Same | Same |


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

