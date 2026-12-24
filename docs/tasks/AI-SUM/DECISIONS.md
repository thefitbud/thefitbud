# AI-SUM decisions

Recommended defaults written with the task plan on 24 Dec 2026. An implementer who must choose records a proposed `D-AISUM-n` in the PR; the coordinator copies accepted ones here. Never wait for a human except where a task file says Stop.

- **D-AISUM-1** Trainer web and API only. No mobile screens, no EAS build.
- **D-AISUM-2** Workout-plan drafts, diet-plan drafts, chatbot, MCP, and weekly digests stay struck off.
- **D-AISUM-3** Generation is on-demand from a trainer button. No cron, no background fan-out across clients, no auto-fetch on Home paint.
- **D-AISUM-4** Model is `@cf/zai-org/glm-4.7-flash` through the Workers AI binding. No external provider in this folder.
- **D-AISUM-5** Account-wide hard cap **9,000 Neurons per UTC day**, stored in D1. Per-trainer cap **20 uncached generations per UTC day**. Reserve 25 Neurons before each uncached call.
- **D-AISUM-6** D1 cache TTL **2 hours**, keyed by input hash of the compact digest (includes latest source timestamps). Cache hits spend 0 Neurons.
- **D-AISUM-7** Feature flag `ai_trainer_summaries`, default **off**. Env override `FLAG_AI_TRAINER_SUMMARIES`. Disabled routes return `FEATURE_DISABLED`.
- **D-AISUM-8** Strip names, emails and phones before the model. UI may show first names after the API maps opaque labels back. Prompts and completions are never logged.
- **D-AISUM-9** The summary restates digest facts only. No recommendations, scores, diagnoses, or auto-actions.
- **D-AISUM-10** Tests mock `env.AI`. CI never calls live Workers AI.
- **D-AISUM-11** Production flag stays off until the published privacy notice names Workers AI processing and Firoz accepts AI-SUM-10.
- **D-AISUM-12** AI Gateway id is the wrangler var `AI_GATEWAY_ID` (default `fitbud`). If the var is empty, call the binding without a gateway rather than failing closed in local tests. Staging/production deploys set the var after Firoz creates the gateway.
- **D-AISUM-13** Next D1 migration number is taken from `apps/api/drizzle/meta/_journal.json` when the migration PR opens. Planning-time next number is `0046`. Never edit `0045` or earlier.
