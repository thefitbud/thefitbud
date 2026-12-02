---
id: TWL-1
title: "Home paints each section as it lands; polling backs off when realtime is connected"
batch: TW-LAT
audit_gaps: "1 (web part), 17"
depends_on: []
lane: web
wave: 1
files_owned:
  - apps/trainer-web/src/pages/home/useHomeSections.ts and its tests (loading state and polling only)
  - apps/trainer-web/src/pages/HomePage.tsx (the loading / skeleton gates only) and HomePage.refresh.test.tsx
  - docs/qa/TWL-1/**
frames: []
model: sonnet
size: M
---
## Outcome
Home shows each section (attention, check-ins, asks, renewals, re-engagement, activity …) as soon as its own request returns, so the slow re-engagement and subscriptions calls no longer hold the whole page on a skeleton for 3–7 s; and Home stops re-running all 8 loaders every 45 s while realtime is connected.

## Context
- Audit gap 1 (impact H) and gap 17 (L/M), `AUDIT.md` §3. In Firoz's 29 Nov sessions Home paint was gated by `GET /notifications/reengagement-candidates` at 6.3–6.7 s.
- Decisions **D-TWLAT-1** (per-section loading), **D-TWLAT-6** (poll cadence).
- The API side of gap 1 is TWL-2 and TWL-3; this task needs no API change.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `useHomeSections.ts:436-447` awaits `Promise.all` of 8 loaders before clearing `loading`; `HomePage.tsx:997` shows the skeleton while loading and `:1079` gates the content.
- `useHomeSections.ts:24, 463-528`: all 8 sections polled every 45 s plus on focus and visibility; each poll costs ~6.5 s of server time today.

## Acceptance criteria
- [ ] Each section has its own loading / loaded / error state; the page shell and every finished section render while slower ones still load (per-section skeleton from the existing components). One failed section shows its own inline error with Try again, never a page error.
- [ ] Re-engagement and activity are not part of any page-level gate. The first meaningful paint no longer depends on the slowest loader (test with a mocked 6 s re-engagement: attention renders immediately).
- [ ] Polling: while the realtime connection is open, only attention polls, every 2 min; all sections refresh on focus at most once per 30 s; with realtime down, today's 45 s full poll stays.
- [ ] No duplicate in-flight request for the same section (a focus refresh while one is running is dropped).
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- `useHomeSections` test: a slow section does not block others (fake timers); a failing section does not set a page error. Mutation-check: fails if `Promise.all` gating returns.
- Polling test: realtime connected → only attention polls at 2 min; disconnected → 45 s full poll.

## Visual check
- No layout change intended. Put before/after request counts per screen (from the browser network log on the demo seed) in `docs/qa/TWL-1/README.md`; capture any screen whose loading state changed at 1440×900.

## Deploy
- Staging trainer-web deploy. No API change. Mobile not affected.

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
