---
id: AI-SUM-6
title: "POST /ai/attention-summary on-demand Needs attention summary"
batch: AI-SUM
depends_on: ["AI-SUM-3", "AI-SUM-5"]
lane: api + contracts
files_owned:
  - packages/contracts/src/ai.ts (new) and packages/contracts/src/index.ts (exports)
  - apps/api/src/routes/ai.ts (new) and ai.attention.test.ts
  - apps/api/src/index.ts (`app.route("/ai", aiRoutes)` only)
  - packages/api-client/src/index.ts or stage1-augment.ts (one method `summariseAttention`)
  - packages/api-client tests for that method
  - apps/api/src/ai/attention-prompt.ts (new; prompt text only)
frames: []
model: sonnet
size: M
---
## Outcome
A signed-in trainer can `POST /ai/attention-summary` and receive a short Needs attention summary, a cache hit, or a curated fallback. The existing `GET /exceptions/attention` response is unchanged.

## Context
- Decisions **D-AISUM-3**, **D-AISUM-8**, **D-AISUM-9**.
- Route mount pattern: `apps/api/src/index.ts` (`app.route("/exceptions", exceptionRoutes)`).
- Auth: trainer role, same middleware as `exceptions.ts`.
- Envelope: `ok` / `fail` in `apps/api/src/lib/envelope.ts`. Error messages are static text (D-W3-12).
- Digest: AI-SUM-3. Runner: AI-SUM-5.

## Gap list
Written against `main` at `0ddb7a9e`; re-check after dependencies merge.
- No `/ai` routes. No AI contracts.

## Contract
`POST /ai/attention-summary` (no body, or `{}`). Auth required, trainer only.

Success `200`:
```
{
  status: "ok" | "cached",
  summary: string,          // ≤ 600 characters, trainer-facing, first names allowed after rehydrate
  generatedAt: iso,
  expiresAt: iso,
  clients: [{ relationshipId, firstName, line }]  // optional per-client lines, ≤ 8
}
```
Fallback (UI keeps the list):
- Flag off → `403 FEATURE_DISABLED`, message `Summaries are not enabled.` (same pattern as steps).
- Cap / missing AI / invalid model output → `200` `{ status: "capped" | "unavailable" | "invalid", summary: null }`.
- Trainee caller → 403. Unauthenticated → 401.

Prompt rules:
- System: restate only the digest; no advice; no scores; British/Indian date style not required in the model text if the UI already shows dates.
- User: compact digest JSON from AI-SUM-3.
- `max_completion_tokens` 300.
- Require JSON `{ summary, clients?: [{ label, line, exceptionIds }] }`. Drop any `exceptionId` that is not in the digest. Map `label` → first name for the response.

## Acceptance criteria
- [ ] Trainer POST returns `ok` or `cached` with a non-empty `summary` when the mock model returns valid JSON.
- [ ] Second POST with the same digest is `cached` and does not call the mock again.
- [ ] Flag off → 403 `FEATURE_DISABLED`. Cap / missing AI / invalid output → 200 fallback status, never a 500.
- [ ] Response and digest path contain no WhatsApp numbers.
- [ ] `GET /exceptions/attention` snapshots unchanged.
- [ ] api-client method parses the new schema.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Happy path, cache hit, capped, disabled, trainee forbidden.
- Unknown exception id from the model is dropped.
- Mutation-check: fails if the handler sends `traineeDisplayName` into the prompt (assert on the mock's received messages).

## Deploy
- Staging API deploy. Flag stays off until Firoz enables it.

## Out of scope
- Activity summary route (AI-SUM-7), trainer-web card (AI-SUM-8), mobile.

## Stop conditions
- Dependencies not on `main`.
- Changing attention GET shape looks necessary (it is not: build the digest server-side).
- Everything else: decide and record.

## Merge
- API/contracts PR, no UI.
