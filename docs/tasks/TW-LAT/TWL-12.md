---
id: TWL-12
title: "Review panel: parallel loads, item cache, next-item prefetch, header from cache"
batch: TW-LAT
audit_gaps: "7"
depends_on: [TWL-11, TWF2-1]
lane: web
wave: 5
files_owned:
  - apps/trainer-web/src/components/ExceptionDrawer.tsx (data loading only) and its tests
  - docs/qa/TWL-12/**
frames: []
model: sonnet
size: M
---
## Outcome
Stepping through exceptions in the review panel is near-instant: the exception and its source load together, the next item is prefetched, and the header no longer loads the whole workspace.

## Context
- Audit gap 7 (impact M/H; the mobile ReviewSheet gap Z14-3 fixed). Design system §5.10: do not change the resolver's layout, order, controls or copy.
- Waits for TWL-11 (client-meta cache) and TWF2-1 (TWF-2 edits the panel's selection header; keep it).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `ExceptionDrawer.tsx:576-616` awaits the exception, then its assignment or check-in; `:707-735` awaits the full workspace for the header, then responsiveness; `:274-297` `loadItemSources` fetches a source per list item; each step repeats 2 serial rounds.

## Acceptance criteria
- [ ] Exception and source fetched in parallel when the list item carries the source id; items cached by id; the next item prefetched after the current one renders.
- [ ] Header from the client-meta cache; full workspace not fetched for the header.
- [ ] `loadItemSources` fetches each source once per panel open (cached), not on every step.
- [ ] No visual or copy change (§5.10); existing drawer tests unchanged and green.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Drawer test: step to next item → no new network round when prefetched. Mutation-check.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-12/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging trainer-web deploy. No API change (embedding the source summary in `GET /exceptions/relationships/:id` is optional and not in this task).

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
