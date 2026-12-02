---
id: TWL-5
title: "Check-ins › Reviewed tab: one inbox call with `segment=reviewed` instead of one call per client"
batch: TW-LAT
audit_gaps: "12"
depends_on: []
lane: web
wave: 1
files_owned:
  - apps/trainer-web/src/pages/CheckinsPage.tsx and CheckinsPage.test.tsx
  - docs/qa/TWL-5/**
frames: []
model: sonnet
size: S
---
## Outcome
Opening the Reviewed tab makes 1 request instead of up to 20.

## Context
- Audit gap 12 (impact M). The segment already exists (`packages/contracts/src/checkin.ts:474-477`) and mobile `CheckinsTab.tsx:104` uses it.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `CheckinsPage.tsx:122-143` calls `listCheckins` for each of up to 20 clients.

## Acceptance criteria
- [ ] The Reviewed tab calls `listTrainerCheckinInbox({ segment: "reviewed" })` once (plus pagination if the list has more).
- [ ] Same rows, order and copy as before on the seed.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Page test: one inbox call with `segment: "reviewed"`, no `listCheckins` calls. Mutation-check.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-5/README.md`; capture any screen whose loading state changed at 1440×900.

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
