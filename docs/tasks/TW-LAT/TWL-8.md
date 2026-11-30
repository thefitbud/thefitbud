---
id: TWL-8
title: "Client page loads in one parallel round; the layout's duplicate inbox call goes"
batch: TW-LAT
audit_gaps: "6"
depends_on: [TWL-7, TWF2-3]
lane: web
wave: 3
files_owned:
  - apps/trainer-web/src/pages/ClientWorkspaceLayout.tsx and its tests
  - apps/trainer-web/src/pages/ClientOverviewPage.tsx (data-loading effects only)
  - apps/trainer-web/src/components/workspace/ResponsivenessPanel.tsx (fetch only)
  - docs/qa/TWL-8/**
frames: []
model: sonnet
size: M
---
## Outcome
Opening a client fires the workspace, exceptions, notes, week and responsiveness reads together instead of in 3 serial rounds (~2 s of server time end to end today), and the inbox is no longer fetched twice.

## Context
- Audit gap 6 (impact M/H), same idea as mobile Z14-3's "client page in one parallel round". **D-TWLAT-5**.
- Waits for TWL-7 (badge store gives the submitted count) and TWF2-3 (TWF-2 edits the same Overview and Responsiveness files).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `ClientWorkspaceLayout.tsx:97-100` awaits the workspace, then the inbox; children (`ClientOverviewPage.tsx:240-255` exceptions, `:379-392` notes and week, `ResponsivenessPanel.tsx:215-220`) mount only after the gate at `ClientWorkspaceLayout.tsx:160`.

## Acceptance criteria
- [ ] All Overview reads start in the same tick as the workspace read (they need only `relationshipId`); the header renders when the workspace returns, each card when its own data returns.
- [ ] The layout makes no `/checkins/inbox` call; the submitted count comes from the workspace payload (it already has counts) or the TWL-7 store.
- [ ] Switching clients does not flash "Loading client workspace…" over cards whose data is already there (header skeleton only).
- [ ] Errors stay per card; the page error only when the workspace itself fails.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Layout test: request start order (all started before the workspace resolves). Mutation-check: fails if the gate returns.
- No inbox call from the layout.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-8/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging trainer-web deploy. No API change.

## Out of scope (all TW-LAT tasks)
- Gap 10 (per-D1-trip cost from India, Smart Placement hints, D1 read replication): waiting on Firoz, see `OPEN-QUESTIONS.md`. Do not change `wrangler.toml` placement or D1 settings.
- Product rules (AGENTS.md): D1 and the API stay authoritative; realtime events stay hints (ids, type, server version), never payloads; everything stays correct without realtime; no raw error text on screen; first names only; dates like "Wed 21 Oct".
- No new UI copy or layout beyond what the task states (loading states may change from one skeleton to per-section skeletons using the existing components).
- Working rules: no remote or deploy commands; no secrets; one branch `claude/<ID>-<slug>`, one PR `<ID>: <summary>` off the latest `main`, updated by merging `main` (never rebase or force-push); never cancel an Actions run. Do not touch PR #177, PR #307, Z10-7 or any Z16-* spec.

## Stop conditions
- A file outside `files_owned` must change, or a shared file is needed before its earlier holder has merged.
- A migration, a destructive data change, a change to published-plan immutability, or a change to who can read what (ownership) that this spec does not state.
- A remote or deploy command, a secret, production data, or a placement / D1 configuration change would be needed.
- Everything else: take the recommended option and record it in the PR description as a proposed `D-TWLAT-n` (the coordinator copies it into `DECISIONS.md` in its end-of-batch docs PR). Never wait for a human.

## Merge
- The implementer runs `pnpm lint`, `pnpm typecheck`, `pnpm test` (and the touched e2e specs on spare ports for web), opens the PR with before/after request counts or query counts, and ends. It never polls CI or runs its own review loop.
- The coordinator waits once for `ci`, `e2e` and `banned-strings`, starts a fresh reviewer against this spec, and merges with a merge commit after PASS. At most 2 fix rounds, each a fresh agent.
