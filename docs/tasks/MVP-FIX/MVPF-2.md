---
id: MVPF-2
title: "Signed file and drawing URLs compare signatures in constant time"
batch: MVP-FIX
depends_on: []
lane: api
files_owned:
  - apps/api/src/lib/files.ts (`verifyFileAccessToken` only, plus a small constant-time compare helper in the same file)
  - a unit test beside it (new `apps/api/src/lib/files.test.ts`, or the existing test that covers `verifyFileAccessToken`)
frames: []
model: sonnet
size: S
---
## Outcome
Signed `exp` + `sig` URLs for media uploads (`/files/:id/content`) and exercise drawings (`/library/exercise-media/:id`) are verified with a constant-time comparison, so the signature can't be guessed byte by byte from response timing.

## Context
- W14 follow-up (`docs/specs/batches/W14.md`, Build-6 Follow-ups): "Signatures compared with `===` in `routes/library-media.ts` and `routes/files.ts`; use a constant-time compare." Both routes call `verifyFileAccessToken`.

## Gap list (main at `35e9974a`)
- `apps/api/src/lib/files.ts:40`: `return expected === input.token;`

## Acceptance criteria
- [ ] `verifyFileAccessToken` compares `expected` and `input.token` in constant time (equal length check first, then XOR over all bytes of `TextEncoder` output; Workers have no `crypto.timingSafeEqual` guarantee, so a local helper is fine).
- [ ] Behaviour is unchanged: valid → true, expired → false, wrong or different-length token → false.
- [ ] The two routes are not edited (they already call this function).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm --filter @fitbud/api test` pass.

## Tests to add
- Valid token true; one changed character false; shorter and longer tokens false; expired false.

## Out of scope / stop
- No change to the signing scheme, URL format, expiry or contracts. No secrets in tests beyond a literal test secret. Stop and report if a route file must change.
- Needs a staging API deploy afterwards (FitBud Tech). No device run.
