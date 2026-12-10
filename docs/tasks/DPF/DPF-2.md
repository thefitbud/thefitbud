---
id: DPF-2
title: "Meal plan: the tab bar switches tabs and highlights the right one"
batch: DPF
depends_on: []
lane: mobile
wave: 8
files_owned:
  - apps/mobile/src/trainee/TraineeShell.tsx (`selectTabFromBar`, and the `bottom: 56` tabbed overlay frame)
  - apps/mobile/src/trainee/TraineeShell.nav.test.tsx or a new TraineeShell.tabbedOverlay.render.test.tsx
  - apps/mobile/.maestro/flows/v3/F34-meal-plan-tabs.yaml (new)
frames: []
model: sonnet
size: S
---
## Outcome
With Meal plan (or the unavailable-link screen) open, pressing a tab on the bottom bar closes it and shows that tab, and the bar highlights the tab on screen.

## Context
Firoz, 10 Dec 2026, iOS build 9 and Android build 11: on Diet > Meal plan only the top-left back button leaves the page; the bottom tabs do nothing and the bar highlights Workout while the screen is Meal plan (header "< Diet", "Meal plan", "Ask Rahul").

## Root cause
`overlayLayer()` in `TraineeShell.tsx:172-184` makes `meal_plan` and `deep_link` "tabbed" overlays: they stop above the tab bar (`tabbedOverlay` frame, `bottom: 56`, `:1624-1631`), so the bar stays visible and pressable. But the bar's handler `selectTabFromBar` (`:494-497`) only calls `setTab(next)`; it never touches `overlays`. So a press changes the tab under the overlay (the tab and its highlight move, `active={tab}` at `:1424`) while the overlay stays on top. That is why Workout lights up while Meal plan is still showing. Back works because `popTop` (`:1136-1145`) pops the stack.

## Gap list
Written against `main` at `b5ef3b3c`; re-check on the latest `main`.
- `selectTabFromBar` must also close tab-level overlays (D-DPF-2): reset the overlay stack when it holds a "tabbed" layer, and call `invalidateRelationshipDayData(relationship.id)` as `popTop` does for a tabbed overlay, so Today and Diet refresh as they do after Back. Pressing the tab already on screen closes the overlay too.
- Sheets (`something_different`, `ask_coach`) are Modals that cover the bar; fullscreen overlays hide it. Do not change them.
- `bottom: 56` is a fixed guess at the bar's height. The bar's real height is about 65 (8 + a row of at least 48 + 8 padding, taller with larger text), so the overlay can overlap the top of the bar. Measure the bar once with `onLayout` and use that height for the tabbed frame instead of 56; if that gets bigger than a few lines, leave 56 and say so in the PR.

## Acceptance criteria
- [ ] From Diet > Meal plan, pressing Today, Workout, Diet, Progress and More each closes Meal plan and shows that tab, with that tab highlighted. The same from Today > Meal plan.
- [ ] Back and the header back still return to the screen that opened it; Android hardware back unchanged (Z14-25 table).
- [ ] The tab you leave stays mounted as before (PaneBook rules: `viaTabBar`), and a tab opened this way does not remount unless it is already stale.
- [ ] The `deep_link` "unavailable" screen behaves the same.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
Render test: open `meal_plan`, press each tab id, assert the overlay is gone, the pane shown is the pressed one and `aria-selected` is on that tab only.

## Device run
New flow `F34-meal-plan-tabs.yaml` (trainee; copy the header and sign-in block from `F31-trainee-back.yaml`): Diet > open Meal plan > tap Progress > Progress visible, "Meal plan" not visible > Diet > Meal plan > tap Today > Today visible. Run on iOS and Android, light.

Flows for "ready for device run": `launch`, `flows/v3/F34*.yaml`, `flows/v3/F31*.yaml`.
