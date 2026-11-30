---
id: TWL-M1
title: "Mobile trainer app: one realtime socket instead of one per client (follow-up; needs a new EAS build)"
batch: TW-LAT
audit_gaps: "4 (mobile side)"
depends_on: [TWL-13a]
lane: mobile
wave: follow-up
files_owned:
  - apps/mobile/src/trainer/AttentionTab.tsx (realtime wiring only) and its tests
  - apps/mobile/src/realtime/useRealtimeHints.ts and its tests (only if the trainer socket goes through the shared hook)
  - docs/qa/TWL-M1/**
frames: []
model: sonnet
size: S
---
## Outcome
The trainer app opens one realtime socket for all clients instead of one per client, using TWL-13a's trainer endpoint.

## Context
- Not in the TW-LAT start-now prompt. Start only when Firoz schedules the next mobile build: every mobile change needs a new EAS build pair (no over-the-air updates).
- Audit gap 4: mobile `apps/mobile/src/trainer/AttentionTab.tsx:338` opens a socket per relationship, the same pattern as web. **D-TWLAT-9**.
- Gaps 1, 8 and 9 also help mobile, but entirely server-side (TWL-2, TWL-3, TWL-4, TWL-6): those reach the current mobile build with a staging API deploy, no new build. Gap 10 also affects mobile; see `OPEN-QUESTIONS.md`.

## Acceptance criteria
- [ ] One trainer socket per app session; per-relationship fallback only if the trainer endpoint is unavailable.
- [ ] Hints coalesced ~1 s and mapped to the existing trainer cache invalidations (`apps/mobile/src/trainer/cache.ts`).
- [ ] Offline / socket down: REST and sync stay correct.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Stop conditions and merge
As in the other TW-LAT specs. Needs a staging EAS build pair after merge (Firoz).
