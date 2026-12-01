---
id: TWL-9b
title: "Templates hub: rows from the list summary; clients load only when \"Use template\" opens"
batch: TW-LAT
audit_gaps: "5 (web part)"
depends_on: [TWL-9a]
lane: web
wave: 3
files_owned:
  - apps/trainer-web/src/pages/TemplatesHub.tsx and TemplatesHub.test.tsx
  - docs/qa/TWL-9b/**
frames: []
model: sonnet
size: S
---
## Outcome
Opening Templates makes about 5–6 requests instead of 72–105.

## Context
- Audit gap 5. Uses TWL-9a's `structureSummary`. Lazy client loading also removes one of gap 13's full directory scans.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `TemplatesHub.tsx:369-395` fetches full template content per row, 24 at a time, re-running as each of 3 lists arrives (`:166-192`); `:218-230` pages the whole client directory on mount.

## Acceptance criteria
- [ ] No `GET /templates/:id` on hub load; row summaries come from the list (fallback text if a summary is missing, never a per-row fetch).
- [ ] The client directory loads only when the Use template flow opens, once per open.
- [ ] Same rows and copy on the seed.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Hub test: zero detail fetches on load; directory fetched only after Use template. Mutation-check.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-9b/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging trainer-web deploy (after TWL-9a's API deploy).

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
