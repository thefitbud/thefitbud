---
id: TWL-4
title: "API: `/exceptions/attention` never evaluates exceptions inside the read"
batch: TW-LAT
audit_gaps: "9"
depends_on: []
lane: api
wave: 1
files_owned:
  - apps/api/src/domain/exceptions.ts (the attention read path and a new 'evaluate stale relationships off the read path' helper) and its tests
  - apps/api/src/routes/exceptions.ts (attention handler only) and its tests
  - apps/api/src/jobs/exception-evaluation.ts and its tests
  - apps/api/src/index.ts or the scheduled handler file (only to wire the job into the existing */5 cron)
  - docs/qa/TWL-4/**
frames: []
model: opus
size: M
---
## Outcome
The first Home after a break no longer takes ~5.5 s: the attention read returns the current exception rows straight away, and evaluation of stale relationships happens in the cron (or `waitUntil`), not on the request path.

## Context
- Audit gap 9 (impact M), `AUDIT.md` §3: 9 single-request bursts at ~5.5 s, route p99 5.4 s.
- Decision **D-TWLAT-3** (cron pre-evaluation first, `waitUntil` as fallback). The `*/5` cron already exists (`wrangler.toml` `crons = ["*/5 * * * *"]`) and `jobs/exception-evaluation.ts` exists; check what it already covers before adding anything.
- **Opus, because:** this moves when exceptions are evaluated. Missed and overdue states must stay derived from persisted expectations and observations, nothing may auto-resolve, and evaluation must stay idempotent under cron and request overlap. A subtle mistake here silently hides or duplicates exceptions.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `domain/exceptions.ts:841+` re-evaluates relationships whose last evaluation is over 15 min old inside the attention read.

## Acceptance criteria
- [ ] `GET /exceptions/attention` performs no exception evaluation writes on the request path (assert no evaluation call in the handler test).
- [ ] Active trainers' relationships are pre-evaluated by the */5 cron so no relationship's evaluation is more than ~5–10 min old; if the cron can't cover a relationship, the read schedules evaluation with `ctx.waitUntil` and returns the current rows.
- [ ] Evaluation stays idempotent: a cron run and a `waitUntil` run overlapping create no duplicate exceptions (test).
- [ ] No change to which exceptions exist, their severity, or resolution rules (existing exception tests stay green unchanged).
- [ ] Cron work stays within the Worker's CPU budget for the staging seed (bounded batch per run; record the batch size).
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Handler test: stale relationship → response immediate, no evaluation inline, `waitUntil` scheduled (or cron covers it).
- Job test: cron evaluates stale relationships for active trainers in batches; overlap test for duplicates. Mutation-check: fails if inline evaluation returns.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-4/README.md`.

## Deploy
- Staging API deploy (no migration). Mobile benefits (same endpoint) with no new build.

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
