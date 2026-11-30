---
id: TWL-17
title: "API: exercise drawings skip the D1 lookup and are edge-cached"
batch: TW-LAT
audit_gaps: "16"
depends_on: []
lane: api
wave: 4
files_owned:
  - apps/api/src/routes/library-media.ts and its tests
  - the URL-signing helper used by Z14-48 (only to include the storage key or a hash in the signed URL)
  - docs/qa/TWL-17/**
frames: []
model: sonnet
size: S
---
## Outcome
Each exercise drawing costs one R2 read from cache instead of ~600 ms of D1 + R2 per image.

## Context
- Audit gap 16 (impact L/M). Uses the existing `MEDIA_SIGNING_SECRET`; no secret changes. Drawings are CC BY-SA (credit display unchanged).
- **D-TWLAT-11** (the signature authorises the object; R2 keys are never authorization on their own, so the key travels only inside a signed, expiring URL).
- Full audit: [AUDIT.md](AUDIT.md) (FitBud Tech, read-only, 29 Nov 2026, `main` at `2268c774`). Decisions: [DECISIONS.md](DECISIONS.md).

## Gap list
Written against the audit at `2268c774` (`main` is now `8eb7de22`); re-check each item on the latest `main` before building, drop what is done and say so in the PR.
- `library-media.ts:100-121`: D1 lookup by id, then R2 get, per image; `private, max-age=86400, immutable`, so no edge cache.

## Acceptance criteria
- [ ] A valid signed URL serves the image without a D1 read; an invalid or expired signature is 401 as today (tests).
- [ ] Responses are cached in the Workers cache keyed by the signed URL; cache hit skips R2.
- [ ] Old signed URLs (id-only) keep working until they expire.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.

## Tests to add
- Signature tests (valid / tampered / expired / old format); cache-hit test.

## Visual check
- n/a (API). Put before/after query counts and timings from local runs in `docs/qa/TWL-17/README.md`.

## Deploy
- Staging API deploy. Re-run the drawings smoke check from the W14 pre-deploy checklist.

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
