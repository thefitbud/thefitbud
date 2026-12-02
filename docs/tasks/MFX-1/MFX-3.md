---
id: MFX-3
title: "Progress graph and measurements update at once; unusual weights are bounded"
batch: MFX-1
depends_on: []
lane: mobile
wave: 1
files_owned:
  - apps/mobile/src/trainee/ProgressTab.tsx
  - apps/mobile/src/trainee/ProgressTab.render.test.tsx
  - apps/mobile/src/trainee/ProgressTab.chart.test.tsx
  - apps/mobile/.maestro/flows/trainee/progress.yaml (extend)
  - docs/qa/MFX-3/**
frames: []
model: sonnet
size: S
---
## Outcome
A logged weight or measurement appears on the graph and in the list immediately, and values outside the agreed ranges cannot be saved.

## Context
- Firoz, 30 Nov 2026: delay in updating the graph after weight is logged; delay in updating measurements after logging; the app allows unusual weights.
- Decisions **D-MFX1-6**, **D-MFX1-7**.

## Gap list
Written against `main` at `8cee45a2`; re-check on the latest `main`.
- `ProgressTab.tsx` `saveMeasurement`: the optimistic `setSummary` / `setCached` runs only after `await enqueueAndPush`, so a slow push leaves the graph stale. Then `await load({ soft: true })` calls `getProgressSummary` and can overwrite the optimistic row with a server payload that does not yet include it.
- Validation: only `value <= 0` is a hard reject. Weight in `(30, 250)` exclusive-outside asks for a second Save (`confirmOdd`), then **any** finite number is stored. Check-in bounds are 20–300 kg and 10–250 cm (`packages/core/src/checkin-keys.ts`).

## Acceptance criteria
- [ ] After Save, the new point is on the graph and in the list before the push finishes (D-MFX1-6). A later server refresh does not drop a still-unsent local row.
- [ ] Weight `< 20` or `> 300` kg is rejected with a short inline reason; it is never stored on a second tap. Unusual-but-legal values use the existing "looks unusual. Tap Save again to confirm." line, with the D-MFX1-7 jump rule.
- [ ] Measurements (cm) reject outside 10–250 and use the same unusual-jump confirm versus the last value of that type.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Save paints the series before the push resolves; a stale `getProgressSummary` that omits the new id does not remove it while the outbox row exists.
- Hard reject 19 kg, 301 kg, 9 cm, 251 cm; confirm-then-save for a +20 kg jump inside 20–300; a second Save must not store 19 kg.
- Extend `progress.yaml` only if a log can be done safely with the QA account (no need to assert a network delay). Use the shared sign-in helper.

## Device run
| Platform | Account | Flow | Expect |
|---|---|---|---|
| iOS | Trainee Rahul | Log a normal weight | Graph and latest value update as soon as Save is pressed |
| iOS | Trainee Rahul | Log a measurement | The measurements list updates at once |
| iOS | Trainee Rahul | Try 10 kg, then a large-but-legal jump | 10 kg is refused; the jump asks for confirmation and then shows on the graph |


## Out of scope (all MFX-1 tasks)
- Product rules (`AGENTS.md`): no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`; first names only, no guessed pronouns; no percentages or streaks; dates like "Wed 21 Oct".
- Do not compare against the mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Do not change `AttentionTab` realtime sockets (TW-LAT TWL-M1 owns that).
- Working rules: no remote or deploy commands; no secrets (do not print the .p8, FCM keys, or Expo tokens); one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run.
- Agents never dispatch `device.yml`. After a reviewer PASS, the coordinator posts "ready for device run" with the SHA and the Maestro flows listed below.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A non-additive API or `packages/contracts` change turns out to be needed (report it).
- Everything else: take the recommended option and record it in the PR description as a proposed `D-MFX1-n` (the coordinator copies it into `DECISIONS.md` in its end-of-batch docs PR). Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched unit tests, opens the PR, and ends. It never polls CI, never runs its own review loop, and never dispatches `device.yml`.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Then post "ready for device run" with the SHA and flows. The EAS build (build 8) is queued after the batch, not from this task.

