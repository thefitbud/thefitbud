---
id: TWL-16
title: "Route-level code splitting; lazy qrcode and legal text"
batch: TW-LAT
audit_gaps: "15"
depends_on: []
lane: web
wave: 4
files_owned:
  - apps/trainer-web/src/App.tsx
  - apps/trainer-web/vite.config.ts (manualChunks only, if needed)
  - the legal and invite components that import `qrcode` or `docs/legal/published` (import sites only)
  - docs/qa/TWL-16/**
frames: []
model: sonnet
size: S
---
## Outcome
A cold load from India downloads and parses a ~110–140 KB (br) entry chunk instead of one 412 KB chunk.

## Context
- Audit gap 15 (impact M cold, L repeat; assets are `immutable`). **D-TWLAT-10** (route groups).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `App.tsx:1-56` imports every page eagerly; one JS file of 1,451 KB raw / 412 KB br, incl. 83 KB of legal markdown and qrcode.

## Acceptance criteria
- [ ] `React.lazy` per route group: templates/builder, client-settings, progress, log-entry, legal, settings, specimens/design-system; Home, Clients and the client workspace stay in the entry.
- [ ] Entry chunk ≤ 450 KB raw (record the before/after table in the PR).
- [ ] A Suspense fallback using the existing loading component; a failed chunk load shows the existing error state with Try again (stale deploy case), never a blank page.
- [ ] e2e suite green.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Build-size check in the PR; a test that a lazy route renders after load; chunk-load-failure fallback test.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-16/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging trainer-web deploy.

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
