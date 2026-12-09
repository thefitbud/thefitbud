---
id: TWL-10a
title: "API: activity items carry meal name and compliance"
batch: TW-LAT
audit_gaps: "11 (API part)"
depends_on: []
lane: api
wave: 2
files_owned:
  - apps/api/src/routes/workspaces.ts (the activity list handler only) and its tests
  - packages/contracts/src/workspace.ts (`workspaceActivityItemSchema` meal variant: optional fields only)
  - apps/api/src/domain/workspace.ts (`mealActivityItem` only; approved by FitBud UI, 9 Dec 2026: the overview's `recentActivity` shares it)
  - docs/qa/TWL-10a/**
frames: []
model: sonnet
size: S
---
## Outcome
The client Activity list has what each meal row shows, so the web stops fetching every meal assignment one by one.

## Context
- Audit gap 11 (impact M; 230 calls in 7 days, p90 1.2 s). **D-TWLAT-7** (additive optional fields).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- Activity meal items carry only ids; the web calls `GET /meals/assignments/:id` per row.

## Acceptance criteria
- [ ] Meal activity items include the meal name (`title`) and what the row displays, from batched queries (no per-item query): optional `compliance` (`id`, `outcome`, `notes`, `deviationKind`, `mediaAssetId`, `loggedItems`, `loggedTotals`, `lastEditedByRole`; null when nothing logged) and `plannedEnergyKcal`.
- [ ] Optional and additive; contract tests pass; ownership unchanged.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Route test with the seed; query-count test.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-10a/README.md`.

## Deploy
- Staging API deploy (no migration). No mobile build.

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
