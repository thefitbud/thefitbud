---
id: MFX-10
title: "Trainer More → Profile: typography and shared components"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainer/TrainerProfileScreen.tsx
  - apps/mobile/src/trainer/TrainerProfileScreen.test.tsx
  - docs/qa/MFX-10/**
frames: []
model: sonnet
size: S
---
## Outcome
Trainer Profile uses the same typography and form components as other v3 settings screens. The type is not oversized, and the layout is consistent.

## Context
- Firoz, 30 Nov 2026: "More → Profile — Font is too big and UI is not consistent."
- Decision **D-MFX1-17**. Design source: `docs/design/v3/DESIGN-SYSTEM-v3.md` typography and `Text` variants in `packages/ui-mobile/src/typography.ts` (`body`, `headline`, `subhead`, `caption`). Trainee settings (`apps/mobile/src/trainee/settings/ProfileScreen.tsx`) is the consistency reference, not the mocks.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `TrainerProfileScreen.tsx` is a hand-rolled `SafeAreaView` + `ThemeScope`, not `<Screen v3>`. Inputs are raw `TextInput` with `fontSize: 20` (`:315-327`). Bar title and links are `fontSize: 18` (`:297-302`). Labels are `fontSize: 16` but not the shared `Field` / `Text` variants. Change-password is already a `<Screen v3>` and can stay, with typography aligned if it also looks large.

## Acceptance criteria
- [ ] The profile is a `<Screen v3>` (or equivalent `ThemeScope` inside Screen) using `Field` and `Text` variants. No raw `fontSize: 20` / `18` on body or title text.
- [ ] Cancel and Save stay header text actions (brand colour, 44 pt hit area). Email and timezone stay read-only.
- [ ] Dark / light follow the system (with MFX-1's iOS pin fix).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Existing profile tests updated for the new roles / labels. A render test under system dark uses dark tokens.
- Optional: assert that styles do not use a raw `fontSize` larger than the `headline` / `title` variant (or simply that `Field` is used).

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainer | More → Profile | Type matches other settings screens; Save / Cancel work; fields are editable as today |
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

