---
id: MFX-5
title: "Diet: edit and photo on any logged meal; meals collapse when the trainee comes back"
batch: MFX-1
depends_on: []
lane: mobile
wave: 2
files_owned:
  - apps/mobile/src/trainee/DietTab.tsx
  - apps/mobile/src/trainee/DietTab.edit.render.test.tsx
  - apps/mobile/src/trainee/DietTab.photo.render.test.tsx
  - apps/mobile/src/trainee/food/LoggedMealSheet.tsx and its tests if present
  - apps/mobile/.maestro/flows/trainee/meal-log.yaml (extend)
  - docs/qa/MFX-5/**
frames: []
model: sonnet
size: M
---
## Outcome
Any meal still inside the 24-hour edit window can be edited or given a photo from its opened sheet. A just-logged meal may show those actions inline. Leaving the screen and coming back collapses every meal.

## Context
- Firoz, 30 Nov 2026: the row Edit works; Edit inside the opened sub-container does not, for an earlier meal. Edit / Add photo only appear on the most recently logged meal; they should appear when any editable meal is opened. A meal logged just now may keep those actions as the next step. After the trainee goes to another screen and comes back, all meals are collapsed (Today meals the same way if that list is in this file).
- Decision **D-MFX1-9** (supersedes TR-07m4 for visibility). The 24-hour window remains the server's `editableUntil` (D-W14-22).

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `DietTab.tsx:826-836, 1134-1139, 1366`: `latestLoggedId` is the only card that calls `renderEditActions`. Every other logged card is compact.
- `DietTab.tsx:1711-1744` and `LoggedMealSheet.tsx`: the sheet does pass `onEdit` / `onAddPhoto`, but Edit is wrapped in `closeViewThen` (`DietTab.tsx:881-887`), which on iOS waits for `onClosed`. If that callback does not fire, Edit on a previous meal's sheet does nothing. `onEdit` is also omitted when `viewPhotoBusy`.
- Expansion / `viewMealId` / the latest-logged inline actions are not reset when the tab becomes inactive (`active` is already a prop on other trainee tabs; Diet should clear them on blur / when the screen unmounts or `active` becomes false).

## Acceptance criteria
- [ ] Opening any logged meal still inside `editableUntil` shows Edit, Add photo (if no photo yet) and Remove, and each action works.
- [ ] A meal logged during this visit may show inline Edit / Add photo as the next action.
- [ ] Leaving Diet (or the Today meals list, if it shares this state) and returning shows every meal collapsed. Re-opening a meal shows the actions again when the window allows.
- [ ] The iOS close-then-open race is gone: Edit from the sheet always opens the editor.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Two logged meals: opening the earlier one shows Edit / Add photo and `onEdit` runs (including the iOS close path).
- After logging the latest meal, inline actions show; after `active` flips false then true, they are gone and no sheet is open.
- Extend `meal-log.yaml` only for a stable assertion (open an older logged meal, Edit is visible). Use the shared sign-in helper.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Log a meal, then open an earlier logged meal | Sheet Edit and Add photo work on the earlier meal |
| iOS | Trainee Rahul | Log a meal, go to Workout, return to Diet | All meals collapsed; the just-logged one is not still expanded |
| Android | Trainee Rahul | Same two flows | Same behaviour |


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

