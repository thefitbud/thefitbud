---
id: AI-SUM-2
title: "D1 tables for daily Neuron usage and summary cache"
batch: AI-SUM
depends_on: []
lane: api
files_owned:
  - apps/api/drizzle/<next>_ai_summaries.sql (new; take the next free number from apps/api/drizzle/meta/_journal.json)
  - apps/api/drizzle/meta/_journal.json
  - apps/api/src/db/schema.ts (the two new tables only)
  - apps/api/src/db/migration-chain.test.ts (append the new tag; do not rewrite older assertions)
  - apps/api/src/jobs/account-purge.ts and its test (delete the new rows for the purged user)
  - a focused migration/schema test if the chain test is not enough
frames: []
model: sonnet
size: S
---
## Outcome
D1 can store (1) account-wide and per-trainer Neuron usage for the current UTC day and (2) cached summary text keyed by input hash. Purging an account removes that trainer's AI rows. No model is called.

## Context
- Decisions **D-AISUM-5**, **D-AISUM-6**, **D-AISUM-13**.
- Latest migration on `main` at `0ddb7a9e`: `0045_relationship_pause_reason`. `migration-chain.test.ts` asserts `tags.at(-1)` and `files.at(-1)` are that tag. Planning-time next number: **0046**. Re-check `_journal.json` when the PR opens; if 0046 landed, use 0047.
- Never edit an applied migration.
- Rate-limit table pattern: `auth_rate_limits` (`schema.ts`).
- Account purge: `apps/api/src/jobs/account-purge.ts`. Coaching rows that other parties need are anonymised; AI cache/usage rows for the purged trainer can be deleted.

## Gap list
Written against `main` at `0ddb7a9e`; re-check.
- No `ai_*` tables in `schema.ts` or `drizzle/`.
- Purge does not mention AI tables (they do not exist yet).

## Schema (implement as written unless a D1 limit forces a recorded change)

`ai_usage_daily`
- `utc_date` text not null (`YYYY-MM-DD` UTC)
- `trainer_user_id` text not null (`*` for the account-wide row)
- `neurons` integer not null default 0
- `uncached_calls` integer not null default 0
- `updated_at` text not null
- primary key (`utc_date`, `trainer_user_id`)

`ai_summary_cache`
- `id` text primary key (uuid)
- `trainer_user_id` text not null
- `feature` text not null (`attention` | `activity`)
- `relationship_id` text not null default `''` (empty for the Needs attention page)
- `input_hash` text not null
- `summary_json` text not null (validated response body, no prompt)
- `model` text not null
- `neurons` integer not null
- `created_at` text not null
- `expires_at` text not null
- unique (`trainer_user_id`, `feature`, `relationship_id`, `input_hash`)
- index on `expires_at` for later cleanup (cleanup job itself is out of scope)

No prompt text, no completion besides the validated summary JSON, no client names.

## Acceptance criteria
- [ ] New migration + journal entry + Drizzle tables match the schema above.
- [ ] `migration-chain.test.ts` expects the new tag as the latest; older tags unchanged.
- [ ] Account purge deletes `ai_summary_cache` and `ai_usage_daily` rows whose `trainer_user_id` is the purged user. The account-wide `*` usage row is left (it is not personal data).
- [ ] No API route, no UI, no Wrangler change.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Migration applies on the empty chain and on top of 0045 (or whatever the previous latest is).
- Unique cache key rejects a duplicate insert.
- Purge removes the trainer's cache and usage rows (extend the existing purge test).

## Deploy
- Staging D1 migration (Firoz). No behaviour change until later tasks.

## Out of scope
- Budget enforcement logic (AI-SUM-5), digest builders, routes, UI.
- A cron that deletes expired cache rows (follow-up if the table grows).

## Stop conditions
- Another migration landed and the number must change: renumber this unmerged file, do not edit the landed one.
- A destructive change to existing tables.
- Everything else: decide and record.

## Merge
- Migration PR stays separate from UI. Standard checks and review.
