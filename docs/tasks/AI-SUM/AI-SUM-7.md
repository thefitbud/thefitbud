---
id: AI-SUM-7
title: "POST /ai/relationships/:id/activity-summary"
batch: AI-SUM
depends_on: ["AI-SUM-4", "AI-SUM-6"]
lane: api + contracts
files_owned:
  - packages/contracts/src/ai.ts (activity request/response only)
  - apps/api/src/routes/ai.ts (activity route only) and ai.activity.test.ts
  - packages/api-client (method `summariseClientActivity`)
  - apps/api/src/ai/activity-prompt.ts (new)
frames: []
model: sonnet
size: S
---
## Outcome
A trainer can `POST /ai/relationships/:relationshipId/activity-summary` for one owned client and get a short activity summary, a cache hit, or the same fallback statuses as the Needs attention summary.

## Context
- Depends on AI-SUM-6 for `/ai` mount, contracts file, and fallback status convention.
- Digest: AI-SUM-4. Runner: AI-SUM-5.
- Ownership: same 404 as other trainer relationship reads (`RELATIONSHIP_NOT_FOUND`, `Coaching relationship not found.`).
- Ended relationships: allowed (read).

## Gap list
Re-check after AI-SUM-6 merges.
- `/ai` has attention summary only.

## Contract
`POST /ai/relationships/:relationshipId/activity-summary`

Success `200`: `{ status: "ok" | "cached", summary, generatedAt, expiresAt }` with `summary` ≤ 600 characters.

Fallback: same as AI-SUM-6 (flag off → 403 `FEATURE_DISABLED`; cap / missing AI / invalid → 200 with `summary: null`).

Cache key includes `relationshipId` and the activity digest hash.

## Acceptance criteria
- [ ] Owning trainer gets `ok` / `cached` with the mock model.
- [ ] Other trainer or unknown id → 404, no model call.
- [ ] Ended owned relationship → 200 summary (read).
- [ ] Prompt contains no display name, phone, meal note, or check-in free text from the fixture.
- [ ] Cap / disabled / unavailable match AI-SUM-6.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Ownership 404, ended read, cache hit, PII assertion on mock prompt.

## Deploy
- Staging API deploy. Flag stays off.

## Out of scope
- UI card (AI-SUM-9), Needs attention route changes, mobile.

## Stop conditions
- AI-SUM-6 not on `main`.
- Everything else: decide and record.

## Merge
- API/contracts PR, no UI.
