---
id: MFX-2-3
title: "Workout target legend does not name the colour; coach (periwinkle) tokens stay"
batch: MFX-2
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/workout/log/LogParts.tsx (TargetLegend copy and its tests only; do not recolour coach tokens)
  - apps/mobile/src/trainee/workout/log/LogParts.test.tsx or the existing test file that covers TargetLegend (create or extend)
  - apps/mobile/src/trainee/ActiveWorkoutScreen.v3.test.tsx (only if it already asserts the legend sentence)
  - docs/qa/MFX-2-3/**
frames: []
model: sonnet
size: S
---
## Outcome
The set-table legend no longer says "Purple values are…". It names the coach and the action, not a colour. Target chips, target input values and the coach avatar stay on the v3 coach tokens (periwinkle).

## Context
- Firoz, 1 Dec 2026 (t542u): the workout set table uses purple for the target chip ("3 × 10 · 40 kg"), the KG/REPS target values, the input text, and the legend "Purple values are Rahul's targets. Tap ✓ to log them as is." He asked whether purple is still in our style.
- Decision **D-MFX2-5**. This is **not** a recolour. v3 still uses periwinkle as the coach accent for exactly this UI.

## Gap list
Written against `main` at `fc0b6518`; re-check on the latest `main`.

- The colour is in the style, and the set table is using the right tokens. `docs/design/v3/DESIGN-SYSTEM-v3.md`:
  - §1 Colour roles: **Coach** | Periwinkle `#5448C8` | `#A9A3FF` | "Anything that came from the coach: target chips, target values in set inputs, the coach avatar."
  - Rules: "Periwinkle means the coach. It is never a button, a link or a status."
  - Chips: "Coach target chip: `--coach-tint` fill, `--coach-ink` label."
  - Workout log: "Coach targets in inputs: `--ghost`. Coach cue avatar: `--coach`."
  - Per-area: "Targets and the target chip are periwinkle; done rows stay green; exercise names are navy; the rest-bar line is coral."
- `LogParts.tsx` already follows that: `chipPlan` / `chipPlanText` (`:931, :938`), `cellGhost` (`:1052`), coach avatar (`:948`), legend dot (`legendDot`, `:1088-1089`, `t.colors.ghost`). Do not change those colours in this task.
- The actual bug is the legend sentence in `TargetLegend` (`LogParts.tsx:642-651`): "Purple values are {owner} targets. Tap ✓ to log them as is." That names a colour (and is wrong in dark theme, where `--ghost` is `#B5B0FF`) and explains meaning by colour alone, which v3 and `AGENTS.md` both forbid ("Never rely on colour alone" / "never show state by colour alone").
- Leftover v2 `colors.indigo` / `#4527C6` on unmigrated screens (WorkoutOverviewScreen, some trainer client-log shells) is **out of scope**. WorkoutOverviewScreen is already MFX-1 (D-MFX1-2). The rest is F-MFX2-1.

## Acceptance criteria
- [ ] `TargetLegend` copy is "Unfilled values are {firstName}'s targets. Tap ✓ to log them as is." (use "your coach's" when the name is missing, as today). If "Unfilled" is unclear once a field is focused, "Target values are {firstName}'s targets. Tap ✓ to log them as is." is the fallback. The sentence does not contain "purple", "violet", "periwinkle", "grey", or "gray".
- [ ] The legend dot, target chip, ghost input values and coach avatar stay on the existing coach / ghost / coach-tint / coach-ink tokens. No switch to ink, ink2, or a neutral chip.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- `TargetLegend` with `coachFirst="Rahul"` shows "Unfilled values are Rahul's targets. Tap ✓ to log them as is." (or the fallback sentence) and does not contain "Purple".
- The same with `coachFirst="your coach"` uses "your coach's".

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Open an active workout with unlogged sets | Legend names Rahul (or "your coach"), not a colour. Target chip and values are still the coach (periwinkle) colour. |
| Android | Trainee Rahul | Same | Same behaviour, including dark mode if the screen is on system theme: still no "Purple" in the legend. |

## Out of scope (all MFX-2 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Do not edit `WorkoutTab.tsx` (MFX-1 MFX-13) or `WorkoutOverviewScreen.tsx` (MFX-1 MFX-1).
- Do not recolour coach tokens, and do not edit `docs/design/v3/DESIGN-SYSTEM-v3.md` or token packages in this task.
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX2-n`. Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build is queued after the batch, not from this task.
