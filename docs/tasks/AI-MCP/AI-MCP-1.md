---
id: AI-MCP-1
title: "D1 tables for MCP tokens, consent, audit and rate limit; flag trainer_mcp"
batch: AI-MCP
depends_on: []
lane: api
files_owned:
  - apps/api/drizzle/ (one new migration; next free number from apps/api/drizzle/meta/_journal.json)
  - apps/api/src/db/schema.ts (new tables only)
  - packages/core/src/config.ts and packages/core/src/config tests if present (FEATURE_FLAG_KEYS)
  - apps/api/src/config/flags.ts (only if the new key needs a type touch)
  - apps/api/src/seed/qa/ownership.ts
  - apps/api/src/seed/demo/build.ts (DELETE FROM new tables on demo reset, same pattern as web_sessions)
  - apps/api/src/jobs/cleanup.ts and cleanup.test.ts (expired tokens / old rate-limit rows)
  - apps/api/src/jobs/account-purge.ts and account-purge.test.ts (delete the trainer's MCP rows)
  - apps/api/src/db migration validation tests already in the API package
frames: []
model: sonnet
size: S
---
## Outcome
The database can store hashed trainer MCP tokens, the trainer's MCP opt-in, an audit trail of MCP tool calls, and MCP rate-limit counters. The `trainer_mcp` flag exists and defaults off. No HTTP route and no MCP handler yet.

## Context
- Decisions **D-AIMCP-1**, **D-AIMCP-3**, **D-AIMCP-4**, **D-AIMCP-8**, **D-AIMCP-11**. Folder README: [README.md](README.md).
- Flag list today: `packages/core/src/config.ts` (`wa_otp`, `wa_automation`, `steps_enabled`). Resolver: `apps/api/src/config/flags.ts`, table `feature_flags` (`apps/api/src/db/schema.ts`).
- Hash helper already used for sessions: `sha256Hex` in `apps/api/src/lib/crypto.ts`. Session table pattern: `web_sessions` (`schema.ts`).
- Latest migration on planning `main`: `0045_relationship_pause_reason`. Take the next free journal number when the PR opens. Never edit an applied migration.
- Rate-limit table pattern: `auth_rate_limits` (`bucket_key`, `window_start`, `count`).
- QA ownership map: `apps/api/src/seed/qa/ownership.ts`. Demo reset deletes `web_sessions` in `apps/api/src/seed/demo/build.ts`. Purge deletes `web_sessions` in `apps/api/src/jobs/account-purge.ts`. Cleanup expires sessions in `apps/api/src/jobs/cleanup.ts`.

## Gap list
Written against `main` at `0ddb7a9e`; re-check on the latest `main`.
- No `trainer_mcp_*` tables. No `trainer_mcp` flag.
- `/mcp` does not exist.

## Tables (new migration)
`trainer_mcp_tokens`: `id` UUID PK, `trainer_user_id` FK `users.id`, `token_hash` unique, `token_prefix` (display), `name` (trainer label, max 64), `scopes` text (v1: `read` or `read_write`), `expires_at`, `revoked_at` nullable, `last_used_at` nullable, `created_at`. Index `(trainer_user_id)`.

`trainer_mcp_consents`: `trainer_user_id` PK FK `users.id`, `consented_at`, `consent_text_version`, `revoked_at` nullable.

`trainer_mcp_audit`: `id` UUID PK, `trainer_user_id`, `token_id` nullable FK, `tool_name`, `relationship_id` nullable, `outcome` (`ok` / `denied` / `error` / `rate_limited`), `created_at`. No argument JSON, no note body, no health fields. Index `(trainer_user_id, created_at)`.

`trainer_mcp_rate_limits`: same shape as `auth_rate_limits` (`bucket_key` PK, `window_start`, `count`).

## Acceptance criteria
- [ ] One new migration creates the four tables with the columns above. Journal and Drizzle schema match.
- [ ] `FEATURE_FLAG_KEYS` includes `trainer_mcp`. `DEFAULT_FEATURE_FLAGS.trainer_mcp` is `false`. `FLAG_TRAINER_MCP` override still works through `envFlagOverride`.
- [ ] Demo reset and QA ownership know the new tables. Account purge deletes the archived trainer's tokens, consent, audit and rate-limit rows keyed by that user. Cleanup removes expired or revoked tokens older than the existing session cleanup window, and stale rate-limit rows.
- [ ] No route, no trainer-web change, no Wrangler secret, no new Durable Object.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Migration applies on the local test DB.
- Flag default is off; env override on/off.
- Purge removes MCP rows for the archived trainer and leaves another trainer's rows.

## Out of scope
PAT HTTP API (AI-MCP-2), `/mcp` (AI-MCP-4), Settings UI (AI-MCP-3), legal copy (AI-MCP-9).

## Deploy
Staging then production D1 migration, run by Firoz after merge. No API behaviour change until later tasks. Flag stays off.
