---
id: TWL-14
title: "Client directory: goal facets in `/clients`; pickers load the directory lazily"
batch: TW-LAT
audit_gaps: "13"
depends_on: [TWL-9b, TWL-11, TWF2-4]
lane: web+api
wave: 5
files_owned:
  - apps/api/src/routes/clients.ts (facets on the list response only) and tests
  - packages/contracts/src/directory.ts (optional facets field only)
  - apps/trainer-web/src/lib/clients.ts (`pageClientDirectory` callers) and tests
  - apps/trainer-web/src/pages/ClientsPage.tsx (goal options only)
  - apps/trainer-web/src/pages/templates/PlanTemplateEditorPage.tsx (client picker loading only)
  - apps/trainer-web/src/pages/home-views/RenewalsViewPage.tsx (directory loading only)
  - docs/qa/TWL-14/**
frames: []
model: sonnet
size: M
---
## Outcome
No screen pages through the whole client directory (up to 40 serial pages of 50) just to fill a goal filter or a picker.

## Context
- Audit gap 13 (impact M). **D-TWLAT-7** (additive optional contract fields). Waits for TWL-9b (Templates hub), TWL-11 (cache, also edits `ClientsPage.tsx`) and TWF2-4 (Clients page buttons).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `lib/clients.ts:308-329` `pageClientDirectory` runs up to 40 serial pages; used by goal options (`ClientsPage.tsx:137-150`), Templates hub (handled by TWL-9b), Template editor (`PlanTemplateEditorPage.tsx:154`), Renewals (`RenewalsViewPage.tsx:164`) and Ended clients.

## Acceptance criteria
- [ ] `/clients` returns optional goal facets (distinct goals with counts) computed in one query; the Clients goal filter uses them.
- [ ] Template editor and Renewals load clients only when their picker or view needs them, with search-as-you-type paging instead of a full scan where the UI allows.
- [ ] No behaviour change for trainers with < 50 clients.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- API facets test; page tests: no full scan on mount. Mutation-check.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-14/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging API + trainer-web deploys (no migration). No mobile build.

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
