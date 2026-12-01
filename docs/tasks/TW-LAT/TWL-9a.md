---
id: TWL-9a
title: "API: template list items carry a structure summary"
batch: TW-LAT
audit_gaps: "5 (API part)"
depends_on: []
lane: api
wave: 2
files_owned:
  - apps/api/src/routes/templates.ts (list handler only) and its tests
  - packages/contracts/src/template.ts (`planTemplateListItemSchema` only: one optional field)
  - docs/qa/TWL-9a/**
frames: []
model: sonnet
size: S
---
## Outcome
`GET /templates` returns, per item, the counts the Templates hub shows in its one-line summary, so the web never needs the full template to draw a row.

## Context
- Audit gap 5 (impact H; `GET /templates/:id` is the #1 web route, 706 calls in 7 days). **D-TWLAT-7** (summary shape; additive optional field, so old mobile builds keep working).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- The list returns no summary; `TemplatesHub.tsx:369-395` fetches each template in full to build one.

## Acceptance criteria
- [ ] Each list item has optional `structureSummary` with the numbers today's row text uses (e.g. days, sessions/meals, exercises) computed in the same list query or one extra batched query (no per-item query).
- [ ] Field is optional and additive; existing consumers and contract tests pass unchanged.
- [ ] Ownership unchanged.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Contract test; route test that summary numbers match a full template's derived counts on the seed; query-count test.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-9a/README.md`.

## Deploy
- Staging API deploy (no migration). No mobile build (additive optional field; mobile does not need to read it).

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
