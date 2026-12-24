---
id: AI-SUM-5
title: "Budget guard, D1 cache, and mocked Workers AI runner"
batch: AI-SUM
depends_on: ["AI-SUM-1", "AI-SUM-2"]
lane: api
files_owned:
  - apps/api/src/ai/budget.ts and budget.test.ts (new)
  - apps/api/src/ai/cache.ts and cache.test.ts (new)
  - apps/api/src/ai/run-summary.ts and run-summary.test.ts (new)
  - apps/api/src/ai/neurons.ts (token→Neuron conversion for glm-4.7-flash)
frames: []
model: sonnet
size: M
---
## Outcome
A single server helper can return a cached summary or call Workers AI, while enforcing the 9,000 Neuron UTC-day cap, the per-trainer daily cap, and the kill switch. Tests use a fake `env.AI` and never spend Neurons.

## Context
- Decisions **D-AISUM-4** through **D-AISUM-7**, **D-AISUM-10**, **D-AISUM-12**.
- Cap math: [README.md](README.md) "$0 extra billing". Model `@cf/zai-org/glm-4.7-flash`: 5,500 Neurons/M input, 36,400 Neurons/M output (Cloudflare pricing, checked 24 Dec 2026).
- Binding and flag: AI-SUM-1. Tables: AI-SUM-2.
- `getFlags` in `apps/api/src/config/flags.ts`.
- Workers AI `env.AI.run(model, input, { gateway: { id, cacheTtl, cacheKey, collectLog: false } })`.

## Gap list
Written against `main` at `0ddb7a9e`; re-check after AI-SUM-1 and AI-SUM-2 merge.
- No budget, cache or runner module.

## Behaviour
1. If `ai_trainer_summaries` is false → `{ status: "disabled" }`.
2. If `env.AI` is missing → `{ status: "unavailable" }` (local/tests without a mock).
3. Compute `input_hash` from the compact digest JSON.
4. Cache hit (same key, `expires_at` > now) → return cached summary, Neurons 0.
5. If account `neurons + 25 > 9000` or trainer `uncached_calls >= 20` → `{ status: "capped" }`.
6. Reserve 25 Neurons (increment counters), call the model, settle counters to actual Neurons from usage tokens (ceil). If the model omits usage, keep the 25 reservation.
7. Validate the model JSON (AI-SUM-6/7 own the public schema; this helper accepts a `parse` function). Invalid output → `{ status: "invalid" }`, do not cache.
8. Store cache row, TTL 2 hours.
9. Gateway: pass `AI_GATEWAY_ID` when set; `collectLog: false`; `cacheKey` = input hash; `cacheTtl` = 7200.

Neuron conversion:
`neurons = ceil(tokens_in / 1e6 * 5500 + tokens_out / 1e6 * 36400)`.

UTC date for counters: `now.toISOString().slice(0, 10)`.

## Acceptance criteria
- [ ] Cache hit does not call `AI.run` and does not increment usage.
- [ ] The 9,001st reserved Neuron is refused; counters never exceed 9,000 after a successful settle that would have crossed the cap (reservation prevents the call).
- [ ] Trainer 21st uncached call in the same UTC day is refused even if the account still has budget.
- [ ] Flag off and missing `AI` never call the model.
- [ ] Failed/invalid model output does not write a cache row. Reservation is kept (those Neurons were spent or reserved).
- [ ] Tests inject a fake `AI.run`. No network.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Cache hit / miss / expiry.
- Account cap and trainer cap, including UTC date rollover.
- Settle: 1,500 in + 250 out → 18 Neurons (`ceil(8.25+9.1)=18`).
- Mutation-check: fails if a cache hit still increments `uncached_calls`.

## Deploy
- Staging API deploy after merge. Flag stays off.

## Out of scope
- Public routes and UI (AI-SUM-6+).
- Digest builders (AI-SUM-3/4).

## Stop conditions
- AI-SUM-1 or AI-SUM-2 is not on `main`.
- Live Workers AI would be required to finish the task (it is not: mock it).
- Everything else: decide and record.

## Merge
- Standard API checks and review.
