---
id: DPF-3
title: "Diet: every meal stays editable, and each meal card opens and closes"
batch: DPF
depends_on: []
lane: mobile
wave: 8
files_owned:
  - apps/mobile/src/trainee/DietTab.tsx (the meal rows: `renderRow`, `renderFocusMeal`, `renderEditActions`, the `latestLoggedId` / `inlineSeenId` logic)
  - apps/mobile/src/trainee/DietTab*.test.tsx (the render tests it touches)
  - apps/mobile/src/trainee/mealActions.ts and its test (only if the diagnosis below finds the cause there)
  - apps/mobile/src/trainee/food/LoggedMealSheet.tsx (only if the cause is there)
  - apps/mobile/.maestro/flows/v3/F35-diet-edit-earlier-meals.yaml (new)
frames: []
model: sonnet
size: M
---
## Outcome
Every meal logged today can be edited while its server window is open, not just the newest one, and each meal card opens and closes (D-DPF-1).

## Context
Firoz, 10 Dec 2026, as the trainee Meera, Diet > Today:
- With meals logged up to Snack he could edit Lunch but not Breakfast. With logs up to Dinner he could not edit Breakfast or Lunch.
- Meal cards do not open and close to edit or log.

## What the code does today (and what is not yet proven)
- `DietTab.tsx:829-838` (`latestLoggedId`) picks one meal, the most recently logged. Only that card shows the inline Add photo / Edit / "Editable until" block (`:1399-1400`, `renderEditActions` `:1172`), and only until the trainee leaves Diet (`inlineSeenId`, `:873-883`, MFX-5 D-MFX1-9). Every other logged card is a compact row whose tap opens `LoggedMealSheet` (`:1294-1305`), and that sheet shows Edit only when `mealEditState(...).canEdit` (`mealActions.ts:416-441`, from the server's `editableUntil`).
- So the only visible Edit for earlier meals is behind a tap on a compact row with nothing saying so. That matches "can't edit earlier meals" as a discoverability bug, and it is what the accordion fixes.
- **Not proven:** why Lunch was editable and Breakfast was not (the code has no per-meal rule beyond `canEdit`). Candidates, in order: (1) `mealEditState` returns "none" for an entry whose id still starts with `local-` or whose meal is in `unsentIds` (`mealActions.ts:429`), i.e. the phone's own log has not been replaced by the server's copy yet; (2) the server's `editableUntil` is null because the entry was logged or edited by the coach (`meal-edit-window.ts:50-62`), for example meals Firoz logged for Meera from the trainer side; (3) the sheet path hides Edit while a photo is unfinished (`DietTab.tsx:1753-1757`).

## Do this first
Write a render test that renders the Diet day with four logged meals whose server entries carry a future `editableUntil`, and one case per candidate above. Find which case reproduces "earlier meal has no Edit". Fix that cause in the file that owns it (add it to the PR description as the root cause), then build the accordion. If nothing reproduces, say so in the PR and ship the accordion, which makes Edit visible on every card whose entry is editable.

## Design (D-DPF-1, already decided)
- Tap the card's main row to open or close it. A small chevron on the right shows the state (use the same icon set as the rest of the screen).
- Default on first show: logged meals closed (the summary row you see now); the next unlogged meal whose window has opened open (that is today's `focusMealId` card); other unlogged and locked meals closed. Open or closed is kept while Diet stays mounted; logging a meal closes it and opens the next unlogged one.
- An open logged card shows, for every logged meal and not only the latest: what was logged (the item names and kcal already on the row are enough), Add photo, Edit, and "Editable until …" when `canEdit`, or the lock line and Ask <coach> when the window is closed (today's sheet wording, reused, not rebuilt). `LoggedMealSheet` stays for those locked and detail cases; keep its Edit as is.
- Remove `inlineSeenId` (every card now has its own open state); keep the "Edited" tag and coach-log badge.
- An open unlogged card shows the planned items and the log actions it has today ("Eaten as planned", "Something different"). No new settings.
- Keep the heading "Meals" and the "n of m logged" line (F10 asserts them). Keep the accessibility labels `<name>, logged` / `<name>, planned` on the toggle and add `accessibilityState={{ expanded }}`.

## Acceptance criteria
- [ ] With 1, 2, 3 and all 4 meals logged, every logged meal whose entry is editable offers Edit (inline when open, and in the sheet). Earlier meals are never less editable than later ones.
- [ ] Each card opens and closes by tap; defaults as above; a card logged this session closes by itself and the next unlogged one opens.
- [ ] A past day or future day: cards open and close, but no log or Edit actions that today's rules hide stay hidden (no behaviour change from `canShowMealLogActions` / `mealEditState`).
- [ ] Offline and "not sent yet" rows keep their current wording and do not offer Edit until the server has the entry.
- [ ] Android and iOS: no layout jump when a card opens; text is never cut off.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; update the existing Diet render tests that assume the single inline Edit.

## Tests to add
- Per candidate cause in "Do this first".
- Accordion defaults, toggle, auto-advance after logging.
- Four logged meals: four Edit buttons reachable (inline when open).

## Device run
New flow `F35-diet-edit-earlier-meals.yaml` (trainee, on-track account as `F09-diet-edit-delete-late.yaml`; header and sign-in block copied from it): Diet; log every meal whose window is open through "Something different" > "Log it myself" or "Eaten as planned" (guard each step with `when: visible`, because windows follow the clock; the flow must log at least two meals or assert and stop with a clear message); open each logged card and assert "Edit" is visible on each; tap Edit on the first logged meal, assert "Change this log" or the prefilled screen, go back without saving. Update `F09` only if its steps assumed the single inline Edit. Writes meal logs to the local DB, which each run re-seeds.

Flows for "ready for device run": `launch`, `flows/v3/F07*.yaml`, `flows/v3/F08*.yaml`, `flows/v3/F09*.yaml`, `flows/v3/F35*.yaml`.
