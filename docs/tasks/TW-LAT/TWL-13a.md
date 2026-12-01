---
id: TWL-13a
title: "API: one trainer-scoped realtime socket fanning out all of the trainer's relationship hints"
batch: TW-LAT
audit_gaps: "4 (API part)"
depends_on: []
lane: api
wave: 4
files_owned:
  - apps/api/src/routes/realtime.ts and its tests (new `GET /realtime/trainer/ws`)
  - apps/api/src/realtime/** (a trainer room or fan-out from relationship-room.ts / emit.ts) and tests
  - packages/contracts/src/realtime.ts (only if a trainer-socket hello / subscription message is needed; events stay the same compact hints)
  - apps/api/wrangler.toml (only a new Durable Object binding + migration tag if a new class is needed; no placement or D1 changes)
  - docs/qa/TWL-13a/**
frames: []
model: opus
size: M
---
## Outcome
A trainer client opens one WebSocket and receives hints for all their relationships, instead of one socket per client (21–34 serial handshakes on Home today).

## Context
- Audit gap 4 (impact H on Home). Realtime events stay hints (ids, type, server version); REST stays authoritative (AGENTS.md).
- Decision **D-TWLAT-9** (trainer room; the per-relationship endpoint stays for the trainee app and for old trainer builds).
- **Opus, because:** Durable Object fan-out, socket authentication and ownership checks (a trainer must only receive their own relationships' hints, including after a relationship ends or a new one starts) are easy to get subtly wrong.
- A new Durable Object class needs a wrangler migration tag: that is config in the repo, not a remote command; the deploy itself is Firoz's / FitBud Tech's.
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- Only `/realtime/relationships/:id/ws` exists; each costs 300–850 ms server time (auth + D1).

## Acceptance criteria
- [ ] `GET /realtime/trainer/ws` authenticates the trainer session once and delivers every hint for relationships the trainer owns; none for others (authorization test).
- [ ] New and ended relationships are picked up without reconnecting (or the socket tells the client to resubscribe; record which).
- [ ] Existing per-relationship sockets keep working unchanged.
- [ ] Event shape unchanged.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Ownership tests (own / other trainer / ended); fan-out test with several relationships; per-relationship endpoint regression test.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-13a/README.md`.

## Deploy
- Staging API deploy (Durable Object migration tag if a class is added; no D1 migration). No mobile build for this task; the mobile switch is follow-up TWL-M1.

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
