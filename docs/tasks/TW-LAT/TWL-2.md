---
id: TWL-2
title: "API: re-engagement candidates in 1–2 D1 trips instead of 2 per active client"
batch: TW-LAT
audit_gaps: "1 (API part)"
depends_on: []
lane: api
wave: 1
files_owned:
  - apps/api/src/domain/responsiveness.ts (the re-engagement candidate query only) and its tests
  - apps/api/src/routes/notifications.ts (the reengagement-candidates handler only, if the call shape changes) and its tests
  - docs/qa/TWL-2/**
frames: []
model: sonnet
size: M
---
## Outcome
`GET /notifications/reengagement-candidates` answers in a bounded number of D1 queries regardless of client count, taking it from a 6.1–6.7 s p50 to well under 1 s for Firoz's account (assuming gap 10 is unchanged).

## Context
- Audit gap 1 (impact H), `AUDIT.md` §3 and §6 (route table: p50 617 ms over 7 days, 6,262 ms in recent Indian sessions).
- Pattern: Z14-1 / Z14-28 batched the other trainer reads with `inArray` + window / `GROUP BY` or `db.batch`. **D-TWLAT-2** (query budget).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `domain/responsiveness.ts:490-513` runs 2 sequential queries per active client.

## Acceptance criteria
- [ ] The endpoint runs at most 3 D1 statements for any number of active relationships (asserted by a query-count test, like `jobs/reminders.query-budget.test.ts`).
- [ ] Response body is byte-for-byte the same as before for the demo seed and for edge cases (no clients, ended clients, client with no activity).
- [ ] Ownership unchanged: only the caller's relationships.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Query-budget test with 1, 10 and 40 relationships: statement count constant. Mutation-check: fails if the per-client loop returns.
- Snapshot/equality test of the response against the old implementation on the seed.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-2/README.md`.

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
