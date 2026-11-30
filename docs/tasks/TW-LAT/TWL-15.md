---
id: TWL-15
title: "Client Plan: one `listPlans` for draft + scheduled; plan exercises carry thumbnails"
batch: TW-LAT
audit_gaps: "14"
depends_on: [TWF2-4]
lane: web+api
wave: 4
files_owned:
  - apps/trainer-web/src/pages/ClientPlanPage.tsx (data loading only) and ClientPlanPage.test.tsx
  - apps/trainer-web/src/components/ui/LibraryThumb.tsx and its tests (skip the per-id lookup when a thumbnail is embedded)
  - apps/api/src/routes/plans.ts (list filter and plan-version exercise thumbnails only) and tests
  - packages/contracts/src/plan.ts (optional `thumbnailUrl` on plan-version exercises; list filter accepting several statuses)
  - docs/qa/TWL-15/**
frames: []
model: sonnet
size: M
---
## Outcome
The Plan tab makes 2–3 requests instead of 7–8, and the plan builder stops calling `/libraries/exercises/:id` (~800 ms) for every exercise without a thumbnail.

## Context
- Audit gap 14 (impact M). **D-TWLAT-7**. Waits for TWF2-4 (TWF-2 converts the Plan page's buttons; keep them).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `ClientPlanPage.tsx:723-760` and `:490-505`: 4 `listPlans` calls (draft, scheduled, history, total) plus version and consistency calls.
- `LibraryThumb.tsx:63-94` fetches `/libraries/exercises/:id` per exercise lacking a thumbnail.

## Acceptance criteria
- [ ] Draft and scheduled come from one `listPlans` with `versionStatus` in `[draft, scheduled]`; total count from the same response if the API can return it cheaply.
- [ ] Plan-version exercises include optional `thumbnailUrl` (signed as Z14-48 does); `LibraryThumb` uses it and skips the lookup.
- [ ] Same screens on the seed.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Page test: request count; LibraryThumb test: no lookup when embedded. API tests for the filter and thumbnails. Mutation-check.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-15/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging API + trainer-web deploys (no migration). No mobile build (additive fields).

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
