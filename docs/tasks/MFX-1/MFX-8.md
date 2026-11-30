---
id: MFX-8
title: "Meal plan: safe-area header, and find and fix the freeze"
batch: MFX-1
depends_on: []
lane: mobile
wave: 2
files_owned:
  - apps/mobile/src/trainee/AssignedMealPlanScreen.tsx
  - apps/mobile/src/trainee/AssignedMealPlanScreen.render.test.tsx
  - apps/mobile/src/trainee/TraineeShell.tsx (`tabbedOverlay` style and how the meal-plan overlay is mounted only; not the tab bar, which is MFX-2 if it changes)
  - apps/mobile/src/navigation/TraineeOverlay.tsx (only if the freeze's cause is here)
  - docs/qa/MFX-8/**
frames: []
model: sonnet
size: M
---
## Outcome
Meal plan (the "Coaching plan" screen: Diet / Meal plan / Ask {firstName}) sits below the status bar, uses theme colours, and does not freeze the app.

## Context
- Firoz, 30 Nov 2026, screenshot 7: the header draws over the status bar (time and status icons overlap "Diet / Meal plan / Ask Rahul"); the page is full-bleed. Opening it freezes the whole app until the app is killed and reopened. The parent note says the entry may be labelled Coaching plan from More; on `main` the screen is `AssignedMealPlanScreen`, opened from Diet and Today as `meal_plan` (there is no "Coaching plan" row in `MoreScreen.tsx` — use those entry points, and any other you find).
- Decision **D-MFX1-15**. The overlay is `tabbed` (`TraineeShell.tsx:179-180`): `tabbedOverlay` is `position: "absolute", top: 0, bottom: 56` with hard-coded `colors.white` (`:1573-1580`). `AssignedMealPlanScreen` is not a `<Screen>` (it uses `ThemeScope` only) and its header has no safe-area padding (`:356-364`, `minHeight: 56`, no `paddingTop` inset).

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- Missing safe-area inset on the overlay and the header: confirmed.
- Freeze: not a single obvious infinite `useEffect` in the screen itself (it is mostly `useMemo` over the plan). The implementer must find the cause before changing unrelated code. Leads:
  1. `TraineeOverlay.tsx:385-397`: the effect depends on the `overlay` object and, for every non-meal screen including `meal_plan`, calls `setMealAssignment(null)`. If the parent passes a new `overlay` identity every render, this can loop.
  2. `PushedScreen` + `tabbedOverlay` at `top: 0` fighting the status bar / a layout cycle.
  3. A parent `planState` update that remounts the overlay on every paint.
  4. Gesture or back-handler deadlock with the tab bar still mounted underneath (`tabbed` does not unmount the tabs).
  Prove the cause in the PR (a test that would fail if the loop returned, or a short note with the file and line).

## Acceptance criteria
- [ ] The header sits fully below the status bar on notched iPhones and Android cutouts. Back, title and Ask remain one row and remain tappable (44 pt).
- [ ] The overlay background uses the theme `bg` / `card`, not `colors.white`, so it follows dark mode (with MFX-1's `userInterfaceStyle` fix).
- [ ] Opening Meal plan from Diet or Today does not freeze the app. Back returns to the previous screen. The app stays usable without a force-quit.
- [ ] The cause of the freeze is identified and covered by a test or a documented repro that the fix makes fail-then-pass.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Render test: header padding / safe-area inset is applied (inject insets and assert a non-zero top padding, or assert a `SafeAreaView` / `paddingTop` from `useSafeAreaInsets`).
- A regression test for the freeze cause (for example, the overlay effect must not set state in a loop when `overlay` is a new object with the same `screen: "meal_plan"`).

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Open Meal plan from Diet (and from Today if the entry is there) | Header clear of the status bar; the app stays responsive; Back works |
| Android | Trainee Rahul | Same | Same, including cutout devices if available |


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

