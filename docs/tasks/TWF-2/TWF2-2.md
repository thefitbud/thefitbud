---
id: TWF2-2
title: "Client Overview: one exceptions summary row with Review instead of every exception row"
batch: TWF-2
depends_on: ["#640"]
lane: web
wave: 1
files_owned:
  - apps/trainer-web/src/pages/ClientOverviewPage.tsx (the "Needs attention" section and the attentionRows / Review wiring only)
  - apps/trainer-web/src/pages/ClientOverviewPage.css (the .ov-attention / .ov-att* rules only)
  - apps/trainer-web/src/pages/ClientOverviewPage.test.tsx (attention cases)
  - apps/trainer-web/e2e/twf2-2-overview-summary.spec.ts (new)
  - docs/qa/TWF2-2/**
frames: []
model: sonnet
size: M
---
## Outcome
A trainer opening a client sees one compact "Needs attention" row (how many items, the most severe one, its state) with a Review button that opens the exceptions flow, and can see the rest of Overview without scrolling past a long list.

## Context
- Firoz, 30 Nov 2026: "Overview lists all rows from exceptions but a single row that says there are some exceptions and current state of client with a review button would help trainer to open exceptions from screen and also have look at other items without scrolling much."
- Decisions **D-TWF2-2** (row content), **D-TWF2-3** (what Review opens), **D-TWF2-7** (Review uses `ui/Button` Quiet, the design system's row-action tier, not legacy `tinted`).
- Product rules: only the trainer resolves; exceptions keep their source signal; state never by colour alone (the severity pill has text).

## Gap list
Written against `main` at `8eb7de22`; re-check on the latest `main`.
- `ClientOverviewPage.tsx:535-578`: the section maps every `attentionRows` item to a row with icon, title, "Open {relative}", severity pill and its own Review (legacy `Button variant="tinted"`). With several open items Overview's week, food and rail are pushed below the fold.
- `:446-460` builds `attentionRows` (severity order) and `:229` opens `ExceptionDrawer` through `?exception=<id>`; reuse both.

## Acceptance criteria
- [ ] With 0 open items the section is not rendered (as today).
- [ ] With 1+ open items exactly one row renders: severity icon of the most severe; "{n} items need attention" / "1 item needs attention"; "Most severe: {title} · open {relative}" (+ " · {k} noted by you" when k > 0); the severity pill; one Review button (`ui/Button` quiet).
- [ ] Review sets `?exception=<most severe id>`; the drawer opens on that item and its pager reaches every other open item. Closing the drawer returns focus to Review. Offline: Review disabled with the existing offline treatment.
- [ ] Ended clients: unchanged read-only behaviour (no Review if it is hidden today).
- [ ] No ISO dates, raw enums or ids on screen; first names only.

## Tests to add
- `ClientOverviewPage.test.tsx`: 0 / 1 / 3 items (one critical, one acknowledged) → one row, correct counts and copy; Review opens the most severe id. Mutation-check: fails if the list renders more than one row.
- `e2e/twf2-2-overview-summary.spec.ts`: demo client with several exceptions → one row, Review opens the drawer at "1 of n", → steps to the next.

## Visual check
- Overview at 1440×900 and 1024×768 with 1 and several items into `docs/qa/TWF2-2/`.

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
