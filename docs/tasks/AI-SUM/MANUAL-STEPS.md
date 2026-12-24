# AI-SUM manual steps (Firoz)

Agents do not run these. No secret values belong in the repo, a PR, or chat.

Workers AI is a binding. There is **no model API key**.

## Before the first staging deploy that includes AI-SUM-1

1. Confirm the Cloudflare account is on **Workers Paid** (already required for Durable Objects and Queues).
2. Dashboard → **AI** → **Workers AI**: confirm the account can run `@cf/zai-org/glm-4.7-flash`.
3. Dashboard → **AI** → **AI Gateway** → create a gateway named **`fitbud`** (must match `AI_GATEWAY_ID` in `apps/api/wrangler.toml` after AI-SUM-1). If you prefer the account default gateway, say so and the var can be `default`.
4. On that gateway: set **logging** so prompts and completions are not stored (metadata only, or logs off). Cache on the gateway is optional; FitBud's D1 cache is the source of truth.
5. Optional backstop: a gateway rate limit well above FitBud's 9,000 Neuron D1 cap is unnecessary; a modest request-per-minute limit is enough to stop a runaway client.

## After AI-SUM-2 merges

6. Staging D1 migration (`0046` or whatever number landed). Agents never run `wrangler d1 … --remote`.
7. Repeat for production only when you are ready to deploy the API there. Leave the flag off.

## After AI-SUM-8 and AI-SUM-9 are on staging

8. Staging trainer-web deploy, then staging API deploy (binding + migration must already be live).
9. Turn the flag on **staging only**:

```sql
UPDATE feature_flags
SET enabled = 1, updated_at = datetime('now'), updated_by = 'firoz'
WHERE key = 'ai_trainer_summaries';
```

10. Sign in as the demo trainer, open `/home/attention`, press Summarise, confirm a short summary or the unchanged list. Repeat on one client's Activity page. Press again within 2 hours and confirm the second call is a cache hit (Workers AI dashboard Neurons should not jump).

## Production

11. Do **not** enable `ai_trainer_summaries` in production until AI-SUM-10 is accepted and `docs/legal/published/privacy.md` (and trainee consent copy if required) names this processing.
12. Watch the Workers AI dashboard for one UTC day. FitBud's D1 cap must trip before 10,000 Neurons.

## Kill switch

```sql
UPDATE feature_flags
SET enabled = 0, updated_at = datetime('now'), updated_by = 'firoz'
WHERE key = 'ai_trainer_summaries';
```

`GET /config` is cached by clients for up to one hour (`packages/api-client` `getConfig`). After flipping the flag, wait for that cache or hard-refresh. The API itself reads D1 on each AI request (`getFlags` is per-isolate; a new isolate sees the row). If a Worker isolate still has the old value, a staging redeploy clears it.
