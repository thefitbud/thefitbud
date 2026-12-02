---
id: TWL-3
title: "API: subscriptions attention in 1–2 D1 trips instead of one per relationship"
batch: TW-LAT
audit_gaps: "1 (API part)"
depends_on: []
lane: api
wave: 1
files_owned:
  - apps/api/src/routes/subscriptions.ts (the attention handler and `latestSubscription` batching only) and its tests
  - docs/qa/TWL-3/**
frames: []
model: sonnet
size: S
---
## Outcome
`GET /subscriptions/attention` runs in a constant number of D1 queries, taking it from ~3.3 s on web (902 ms on mobile) to a few hundred ms.

## Context
- Audit gap 1 (impact H). **D-TWLAT-2**.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `routes/subscriptions.ts:286-288` calls `latestSubscription` once per relationship.

## Acceptance criteria
- [ ] At most 2 D1 statements for any relationship count (query-count test).
- [ ] Same response as before on the seed and edge cases (no subscription, several subscriptions per relationship → the latest wins with today's tie-break).
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Query-budget test (1, 10, 40 relationships). Mutation-check.
- Latest-subscription tie-break test.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-3/README.md`.

## Deploy
- Staging API deploy (no migration). Mobile benefits with no new build.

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
