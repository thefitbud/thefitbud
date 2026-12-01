---
id: TWL-11
title: "Trainer web cache: stale-while-revalidate store with in-flight dedupe and a session snapshot"
batch: TW-LAT
audit_gaps: "2"
depends_on: [TWL-7, TWL-8]
lane: web
wave: 4
files_owned:
  - new apps/trainer-web/src/lib/cache/** and tests
  - apps/trainer-web/src/pages/home/useHomeSections.ts (read through the cache)
  - apps/trainer-web/src/pages/ClientWorkspaceLayout.tsx (header from `client-meta:{rid}` cache)
  - apps/trainer-web/src/pages/ClientsPage.tsx (first page from cache only)
  - apps/trainer-web/src/lib/badges.ts(x) (only to sit on the new cache, if simpler)
  - apps/trainer-web/src/auth/AuthProvider.tsx and RequireAuth.tsx (paint the shell from a cached `/me`, boot row of the audit table)
  - docs/qa/TWL-11/**
frames: []
model: sonnet
size: M
---
## Outcome
Coming back to Home, a client, or the Clients list shows the last data instantly and refreshes underneath, instead of a full skeleton every time; a reload paints the shell from a cached session instead of "Loading session…".

## Context
- Audit gap 2 (impact H) and the Boot row of §2; the web has none of mobile Z14-3's client fixes. Pattern: mobile `apps/mobile/src/trainer/cache.ts`, including the `trainer:client-meta:{rid}` header cache.
- Decision **D-TWLAT-8** (own small store, no new dependency; owner-scoped keys; ~30 s staleness; sessionStorage snapshot cleared on sign-out and on user switch).
- Security: snapshots are scoped to the signed-in trainer id and cleared on sign-out; nothing goes to localStorage.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- No query library or cache module; `apiClient` caches only `/config` (`packages/api-client/src/index.ts:370`). `ClientWorkspaceLayout.tsx:160-163` shows "Loading client workspace…" on every client switch; Home shows a full skeleton on every return; `RequireAuth.tsx:12-18` blocks on `/me`.

## Acceptance criteria
- [ ] A cache with get / subscribe / revalidate / invalidate, keyed by trainer id + resource, TTL ~30 s, in-flight dedupe, sessionStorage snapshot.
- [ ] Home, client header and Clients first page render from cache on return and revalidate in the background; mutations invalidate the affected keys.
- [ ] Shell paints from a cached `/me` while `/me` revalidates; a 401 on revalidation signs out as today.
- [ ] Sign-out and switching user clear every snapshot (test).
- [ ] No stale data after a resolve / review / plan publish on the same screen (invalidation tests).
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Cache unit tests (TTL, dedupe, invalidate, snapshot scope, sign-out clear). Mutation-check: fails if snapshots survive sign-out.
- Page tests: return to Home renders cached sections with no skeleton.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-11/README.md`; capture any screen whose loading state changed at 1440×900.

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
