# AI-SUM · on-demand cached Needs You and client activity summaries

**Status:** Post-MVP. Ready for pickup after the January 2027 MVP launch. **Do not add these rows to [PRIORITY.md](../PRIORITY.md)** while that file is the MVP queue.
**Written:** 24 Dec 2026 against `main` at `0ddb7a9e`.
**Surface:** trainer web + API only. No mobile build.
**Struck off for now:** workout-plan drafts, diet-plan drafts, in-app chatbot, weekly cron digests, background generation for every client. Trainer MCP lives in [AI-MCP/](../AI-MCP/README.md), not here.

A trainer can press **Summarise** on Needs attention (`/home/attention`) or on a client's Activity page and get a short restatement of what FitBud already shows. The model never sees names, phones or emails. Repeat presses reuse a D1 cache. When the daily Neuron cap is hit, or the kill switch is off, the existing non-AI UI stays as it is.

Read this README, [DECISIONS.md](DECISIONS.md) and **one** task file. Re-check that task's gap list on the latest `main` before building.

## Why this exists

FitBud already lists open exceptions and recent client activity. A trainer with several clients still has to read every row. A compact, on-demand summary can save that reading without changing coaching state, sending WhatsApp, or drafting plans.

PRIOR scoping (`trainer-ai-scoping`, 30 Nov 2026) proposed a larger AI MVP that included plan drafts. Those drafts stay struck off. This folder covers only:

1. AI foundation and **$0 extra Cloudflare billing** guardrails.
2. Needs attention page summary.
3. Client activity summary.

## Verified on `main` at `0ddb7a9e` (24 Dec 2026)

There is **no AI in the codebase today**: no `[ai]` binding in `apps/api/wrangler.toml`, no `env.AI`, no `@cf/` model calls.

| What | Where |
|---|---|
| Needs attention page | `apps/trainer-web/src/pages/home-views/AttentionViewPage.tsx`, route `/home/attention` (`App.tsx`). Home tile label is **Needs attention** (`HomePage.tsx`). Empty copy: "No one needs you right now". |
| Attention API | `GET /exceptions/attention` (`apps/api/src/routes/exceptions.ts`). Trainer web calls `getAttentionGroups()` → `/exceptions/attention?groupBy=relationship&limit=50` (`packages/api-client/src/stage1-augment.ts`). Response `attentionGroupsResponseSchema` (`packages/contracts/src/read-models.ts`): `groups`, `needsYou`, `reviewed`. Each group has `traineeDisplayName` and `clientWhatsappE164`. |
| Client Activity page | `apps/trainer-web/src/pages/ClientActivityPage.tsx`, route `/clients/:relationshipId/activity`. Default view is **Changes** (`ClientActivityChanges.tsx`). |
| Activity sources | `GET /workspaces/relationships/:id/activity` (`workspaces.ts`); `GET /activity/feed?rid=&changes=1` (`activity-feed.ts`); `GET /exceptions/relationships/:id`; `GET /checkins/relationships/:id`; `GET /history/relationships/:id`. |
| Feature flags | Table `feature_flags` (`schema.ts`, `0022_auth_config.sql`). Keys today: `wa_otp`, `wa_automation`, `steps_enabled` (`packages/core/src/config.ts`, `packages/contracts/src/config.ts`). Resolver `getFlags` (`apps/api/src/config/flags.ts`). Public `GET /config`. Disabled routes return `FEATURE_DISABLED` (see `me-steps.ts`). |
| Sentry denylist | `HEALTH_KEYS` and `isSensitiveSentryKey` in `apps/api/src/lib/sentry.ts`. |
| Wrangler | `apps/api/wrangler.toml`. Env blocks **do not inherit** bindings. Latest D1 migration: **`0045_relationship_pause_reason`**. Next free number at planning time: **0046** (re-check `_journal.json` when the migration PR opens). |
| Account purge | `apps/api/src/jobs/account-purge.ts`. New AI tables must be deleted there. |
| Privacy notice | `docs/legal/published/privacy.md` §4.4 already says nothing is used to train models. §7.2 lists Cloudflare as infrastructure, not as Workers AI. |

### Payload sizes (local demo seed, Rahul, 24 Dec 2026)

The "112 KB raw JSON" figure from earlier notes is **not** what `main` returns today. Measured:

| Call | Bytes |
|---|---|
| `GET /exceptions/attention?groupBy=relationship&limit=50` | **16,207** (~4.0k tokens if sent raw) |
| Same, ungrouped `limit=50` | 19,394 |
| `GET /activity/feed?rid=<one client>&changes=1&limit=50` | **21,829** |
| `GET /workspaces/relationships/:id` | 35,838 |
| Hand-compacted Needs You digest (no names/phones, truncated summaries) | **2,054** (~514 tokens) |

Every attention group in that seed carried a display name and a WhatsApp number. Compaction is still required: raw attention JSON is already ~4k tokens, and the Changes feed for one client is larger. Target prompt after compaction: **~1–2k tokens**.

## $0 extra billing (hard constraint)

FitBud is already on **Cloudflare Workers Paid**. Workers AI includes **10,000 free Neurons per day**, resetting at **00:00 UTC (05:30 IST)**. Usage above that bills at **$0.011 / 1,000 Neurons**. Staying at **$0 extra** means never crossing 10,000 Neurons/day.

Verified 24 Dec 2026 on Cloudflare's public pages:

- Pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Model: https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/

| Item | Value |
|---|---|
| Model | `@cf/zai-org/glm-4.7-flash` (Workers AI binding, no API key) |
| Token price | $0.0605 / M input, $0.40 / M output (model page). Pricing table lists $0.060 / M input. |
| Neuron price | **5,500 Neurons / M input**, **36,400 Neurons / M output** |
| FitBud hard cap | **9,000 Neurons / UTC day**, account-wide, stored in D1 |
| Safety margin | 1,000 Neurons below the 10,000 free allocation |
| Per-trainer cap | **20 uncached generations / UTC day** (both features combined) |
| Per-call reservation | **25 Neurons** reserved before the model call, settled to actual usage after |

Worked example for one compact summary (~1,500 input + 250 output tokens):

- Input: `1500 / 1e6 * 5500 = 8.25` Neurons
- Output: `250 / 1e6 * 36400 = 9.10` Neurons
- Total: **~17–19 Neurons**
- At 19 Neurons: `9000 / 19 ≈ 470` uncached summaries/day
- At the 25-Neuron reservation: `9000 / 25 = 360` uncached summaries/day

Cache hits cost **0 Neurons**. Caps apply only to uncached model calls.

If the account cap, the trainer cap, the flag, or a missing `AI` binding would be exceeded, the API returns a curated fallback and trainer web keeps the existing list. No retry loop.

Workers AI has **no local simulation**. `wrangler dev` inference runs remotely and spends Neurons. CI and unit tests **must mock** `env.AI`. Do not call the live model from tests.

## Architecture

```
Trainer presses Summarise
        │
        ▼
POST /ai/attention-summary
  or POST /ai/relationships/:id/activity-summary
        │
        ├─ flag ai_trainer_summaries off? → FEATURE_DISABLED, UI unchanged
        ├─ trainer does not own the relationship? → 404
        ├─ build compact digest (no names, phones, emails)
        ├─ D1 cache hit (same input hash, TTL 2 h)? → return cached text, 0 Neurons
        ├─ reserve Neurons; over cap? → 200 status "capped", UI unchanged
        ├─ env.AI.run("@cf/zai-org/glm-4.7-flash") via AI Gateway
        ├─ validate: restates digest facts only; cited ids exist
        └─ store cache + settle Neuron counters
```

On-demand only. No cron, no queue consumer, no Home-page auto-fetch.

### Caching

- **Source of truth:** D1 table `ai_summary_cache` (AI-SUM-2).
- **Key:** trainer user id + feature (`attention` \| `activity`) + relationship id (empty for the Needs attention page) + `input_hash`.
- **`input_hash`:** SHA-256 of the compact digest JSON, which includes the latest exception / activity / check-in timestamps. When those change, the hash changes and the old row is ignored.
- **TTL:** 2 hours (within the 1–4 hour band). Expired rows are misses.
- **AI Gateway cache:** optional extra (`cacheTtl`, `cacheKey` = `input_hash`). D1 remains authoritative because Gateway cache is identical-request only and is not ownership-aware.

### PII / DPDP

Before any Workers AI call, strip:

- display names, first names, emails, phone / WhatsApp numbers
- free-text notes, check-in answers, meal notes, photos

Send opaque labels (`C1`, `C2`, …) plus exception type, severity, age, civil date, and the already-derived summary line with names removed. After the model returns, the API maps labels back to first names for the trainer UI only.

Do not log prompts or completions. Extend the Sentry denylist with `prompt`, `completion`, `messages`, `answers`. Structured logs carry feature, model, latency, tokens, Neurons, cache hit/miss, and static error codes.

Privacy notice and consent wording must be updated **before** the production flag is turned on (AI-SUM-10). Not legal advice; Firoz reviews the draft.

### Product rules (unchanged)

- The summary restates what FitBud already derived. No risk scores, percentages, streaks, diagnoses, or coaching recommendations.
- No auto-resolve. No auto-send. WhatsApp stays a trainer-pressed `wa.me` link.
- Dates like `Wed 21 Oct`. First names only in the trainer UI, never in the model prompt.
- Ended clients stay readable; generating a summary is a read, not a write of coaching state.
- Errors go through `userFacingMessage`. Never render `err.message` or a raw code.

## Execution order

One task, one branch, one PR, off the latest `main`. Backend/migration PRs stay separate from UI PRs. Two tasks never own the same file at the same time.

| Task | Title | Lane | Size | Model | Depends on |
|---|---|---|---|---|---|
| [AI-SUM-1](AI-SUM-1.md) | Kill switch `ai_trainer_summaries` and Workers AI binding | config + contracts | S | sonnet | — |
| [AI-SUM-2](AI-SUM-2.md) | D1 tables for daily Neuron usage and summary cache | api migration | S | sonnet | — |
| [AI-SUM-3](AI-SUM-3.md) | Compact Needs attention digest, PII stripped | api | M | sonnet | — |
| [AI-SUM-4](AI-SUM-4.md) | Compact client activity digest, PII stripped | api | M | sonnet | AI-SUM-3 (shared scrub helper) |
| [AI-SUM-5](AI-SUM-5.md) | Budget guard, D1 cache, mocked Workers AI runner | api | M | sonnet | AI-SUM-1, AI-SUM-2 |
| [AI-SUM-6](AI-SUM-6.md) | `POST /ai/attention-summary` | api + contracts + api-client | M | sonnet | AI-SUM-3, AI-SUM-5 |
| [AI-SUM-7](AI-SUM-7.md) | `POST /ai/relationships/:id/activity-summary` | api + contracts + api-client | S | sonnet | AI-SUM-4, AI-SUM-6 |
| [AI-SUM-8](AI-SUM-8.md) | Needs attention Summarise card | web | S | sonnet | AI-SUM-1, AI-SUM-6 |
| [AI-SUM-9](AI-SUM-9.md) | Client Activity Summarise card | web | S | sonnet | AI-SUM-1, AI-SUM-7 |
| [AI-SUM-10](AI-SUM-10.md) | Privacy / consent wording draft (do not publish) | docs | S | sonnet | — |

AI-SUM-1 and AI-SUM-2 own disjoint files and may run as a parallel pair. AI-SUM-3 can start with them. Everything else is sequential as the Depends column says.

The flag stays **off** in every environment until Firoz turns it on. Staging may be enabled after AI-SUM-8 and AI-SUM-9, plus [MANUAL-STEPS.md](MANUAL-STEPS.md). Production stays off until AI-SUM-10 is accepted and the published privacy notice is updated.

## Manual steps (Firoz only)

Agents never run remote Wrangler, never create dashboard resources, and never set secrets. See [MANUAL-STEPS.md](MANUAL-STEPS.md):

- Create AI Gateway `fitbud` (or confirm `default`)
- Turn Gateway prompt logging down / off
- Confirm Workers AI is available on the Paid plan
- After deploys: apply the D1 migration, then flip `ai_trainer_summaries` on staging
- Production flag stays off until privacy wording is published

Workers AI uses the binding. There is **no model API key** to store.

## Out of scope (whole folder)

- Workout-plan drafts, diet-plan drafts, check-in reply drafts, chatbot, MCP server
- Mobile UI or EAS builds
- Cron, Queues, or Durable Object generation
- External model providers (Anthropic, OpenAI, Gemini)
- Changing `GET /exceptions/attention` response shape
- PRIORITY.md / MVP waves
- Publishing legal documents (AI-SUM-10 drafts only)

## Checks every code task runs

`pnpm build:packages`, then the touched package's lint / typecheck / tests, then root `pnpm lint && pnpm typecheck && pnpm test`. Local e2e only when the task adds or changes an e2e spec. Never call live Workers AI in CI.
