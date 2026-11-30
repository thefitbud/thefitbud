---
id: TWF2-1
title: "Resolve several: a clear \"Select all\" button instead of the bare select-all checkbox"
batch: TWF-2
depends_on: ["#640"]
lane: web
wave: 1
files_owned:
  - apps/trainer-web/src/components/side-panel/BulkPanel.tsx (the "Open items" selection header only)
  - apps/trainer-web/src/components/side-panel/side-panel.css (the .sp-bulk-all* rules only)
  - apps/trainer-web/src/components/side-panel/BulkPanel.test.tsx (new or extended)
  - apps/trainer-web/e2e/twf2-1-select-all.spec.ts (new)
  - docs/qa/TWF2-1/**
frames: []
model: sonnet
size: S
---
## Outcome
In Resolve several (the side panel from Home and the centre 720 modal from the client page, both rendered by `BulkPanel`), a trainer selects every compatible item with one clearly labelled "Select all" button, and clears them with "Clear selection".

## Context
- Firoz, 30 Nov 2026: "A select all button to resolve several items side panel or center panel. Current select all check box is not intuitive."
- Decision **D-TWF2-1** (control, labels, tier, disabled rule). Design system v3-web §5.1 (button tiers) and §5.10 (resolver: restyle only, keep the flow). Shared button: `components/ui/Button.tsx`.

## Gap list
Written against `main` at `8eb7de22`; re-check on the latest `main`.
- `BulkPanel.tsx:524-538`: the "Open items" header is a `<label>` around an indeterminate checkbox (`selectAllRef`, `:135`, `:172-184`) and the text "{count} of {n} selected". There is no visible "Select all" wording; the only label is an `aria-label`.

## Acceptance criteria
- [ ] The header shows "{count} of {n} selected" (live region kept, `data-testid="bulk-count"` kept) and a `ui/Button` ghost sm reading "Select all"; after it is pressed every compatible item is checked and it reads "Clear selection"; pressing that unchecks all.
- [ ] Selecting items one by one until all compatible are checked flips the button to "Clear selection"; unchecking one flips it back.
- [ ] Disabled when there are no compatible items or the resolve form is open (same rule as today). Incompatible items are never selected.
- [ ] Keyboard: Tab reaches the button, Enter/Space toggle; focus stays on the button after toggling. 44 px hit area (`tap-targets.css` rule).
- [ ] The indeterminate checkbox and `selectAllRef` are gone; nothing else in the panel changes (order, copy, footer, per-item results, undo).

## Tests to add
- `BulkPanel.test.tsx`: Select all → all compatible checked and label flips; Clear selection; partial selection; disabled states; incompatible items untouched. Mutation-check: the test fails if the button selects incompatible items.
- `e2e/twf2-1-select-all.spec.ts`: open Resolve several from Home on the demo seed, press Select all, count reads "n of n selected", resolve form opens with n items.

## Visual check
- Capture the panel header (none / some / all selected) at 1440×900 into `docs/qa/TWF2-1/`. Judge against D-TWF2-1 and the v3-web tokens, not the mocks.

## Out of scope (all TWF-2 tasks)
- Product rules (AGENTS.md, never break): only the trainer resolves an exception; no auto-send; no percentages or streaks; dates like "Wed 21 Oct", never ISO or raw enums; ended clients are read-only; trainer web stays light only.
- Error copy: no raw error codes, HTTP statuses or `err.message` on screen; map through `userFacingMessage`. First names only, no guessed pronouns.
- Do not compare against the trainer web mocks (Firoz, 30 Nov 2026). Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main` (which contains #640), updated by merging `main` (never rebase or force-push); never cancel an Actions run.

## Stop conditions
- PR #640 (TWF-1) is not merged yet.
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- An API, contract, migration or mobile change turns out to be needed.
- Everything else: take the recommended option and record it in the PR description as a proposed `D-TWF2-n` (the coordinator copies it into `DECISIONS.md` in its end-of-batch docs PR, so tasks never share that file). Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and the touched e2e specs on spare ports, opens the PR, and ends. It never polls CI or runs its own review loop.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec and the decisions it cites, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent. Ships with a staging trainer-web deploy; no mobile build.
