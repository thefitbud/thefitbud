---
id: TWL-6
title: "API: check-in review-context in a few batched trips, evaluation off the read path"
batch: TW-LAT
audit_gaps: "8"
depends_on: [TWL-4]
lane: api
wave: 2
files_owned:
  - apps/api/src/routes/checkins.ts (the `GET /checkins/:id/review-context` and `POST /checkins/:id/review` handlers only) and their tests
  - docs/qa/TWL-6/**
frames: []
model: sonnet
size: M
---
## Outcome
Opening a check-in to review takes a few hundred ms instead of 2.8–3.2 s, and saving a review is faster than today's 1.8 s, on web and mobile.

## Context
- Audit gap 8 (impact M/H). **D-TWLAT-2** (query budget) and **D-TWLAT-3** (evaluation off the read path; reuse TWL-4's helper, which is why this waits for TWL-4).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `routes/checkins.ts:1826+`: about 12 sequential D1 reads, plus an inline `evaluateDueExceptions` when the last evaluation is over 15 min old.

## Acceptance criteria
- [ ] Independent reads run in one `db.batch` (or as few round trips as the data dependencies allow; record the count, target ≤ 3 round trips).
- [ ] No inline exception evaluation in review-context; it uses TWL-4's off-path helper.
- [ ] Same response for the seed's check-ins (equality test); ownership and 404s unchanged.
- [ ] `POST /checkins/:id/review`: independent reads batched the same way; behaviour unchanged.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Round-trip/query-count test for review-context. Mutation-check.
- Equality test against the old response; authorization tests unchanged and green.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-6/README.md`.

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
