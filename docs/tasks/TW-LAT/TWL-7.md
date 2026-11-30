---
id: TWL-7
title: "Shell badges from one shared store, not refetched on every route change; no duplicate inbox / attention / clients calls"
batch: TW-LAT
audit_gaps: "3"
depends_on: [TWL-1, "#640"]
lane: web
wave: 2
files_owned:
  - new apps/trainer-web/src/lib/badges.ts(x) and its tests
  - apps/trainer-web/src/layout/AppShell.tsx (the badge loading and bell data only)
  - apps/trainer-web/src/pages/home/useHomeSections.ts (read attention / inbox counts from the store instead of separate fetches, only where they duplicate)
  - apps/trainer-web/src/pages/HomePage.tsx (the second clients fetch at :787-790 only)
  - apps/trainer-web/src/pages/CheckinReviewPage.tsx (the inbox fetch at :229 only)
  - docs/qa/TWL-7/**
frames: []
model: sonnet
size: M
---
## Outcome
Moving between pages no longer fires `/exceptions/attention` (~0.9 s) and `/checkins/inbox` (~0.6 s) every time; one shared store keeps the counts fresh, and the check-in review page stops loading the inbox up to 5 times.

## Context
- Audit gap 3 (impact H). `/checkins/inbox` is the #3 web route (424 calls in 7 days), `/exceptions/attention` #4 (344).
- Decisions **D-TWLAT-4** (badge store: TTL 30 s, refresh on interval / realtime hint / after a mutation; in-flight dedupe). This is a narrow store just for the shell; the general cache is TWL-11 and may absorb it later.
- Waits for #640 (TWF-1 edits `AppShell.tsx`) and TWL-1 (edits `useHomeSections.ts`). The client workspace layout's own inbox call is removed in TWL-8, not here.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `AppShell.tsx:256-280` `loadBadges` depends on `location.pathname`.
- Home fetches attention (`useHomeSections.ts:184`), inbox (`:295`) and clients (`:346`), and `HomePage.tsx:787-790` fetches clients again; `CheckinReviewPage.tsx:229` fetches the whole inbox again. The bell (`AppShell.tsx:415-476`) refetches 4 lists on every open.

## Acceptance criteria
- [ ] Route changes cause 0 badge requests while the store is fresh (< 30 s); counts refresh on a 60 s interval, on a realtime hint, and after a resolve/review mutation.
- [ ] Home and the check-in review page read attention / inbox from the store instead of their own duplicate calls; Home fetches clients once.
- [ ] The bell opens from store data (0–1 requests), refreshing only the notifications list.
- [ ] Two components asking at once trigger one request (dedupe test).
- [ ] Counts stay correct after resolving an item and after reviewing a check-in (store invalidated).
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Store tests: TTL, dedupe, invalidate. Shell test: navigating 3 routes → no extra badge calls. Mutation-check: fails if `location.pathname` drives a reload again.
- Check-in review page test: one inbox read at most.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-7/README.md`; capture any screen whose loading state changed at 1440×900.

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
