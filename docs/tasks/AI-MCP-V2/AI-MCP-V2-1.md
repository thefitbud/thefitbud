---
id: AI-MCP-V2-1
title: "D1 capabilities column, MCP contracts, v1 mapping, write-tier flag"
batch: AI-MCP-V2
depends_on: []
lane: api
files_owned:
  - apps/api/drizzle/ (one new migration; next free number from apps/api/drizzle/meta/_journal.json)
  - apps/api/src/db/schema.ts (trainer_mcp_tokens only)
  - packages/contracts/src/mcp.ts and contract tests
  - packages/core/src/config.ts and config tests if present (FEATURE_FLAG_KEYS)
  - apps/api/src/config/flags.ts (only if the new key needs a type touch)
  - apps/api/src/domain/mcp-tokens.ts (read mapping helper only; mint/list response shape)
  - apps/api/src/db migration validation tests
  - apps/api/src/seed/qa/ownership.ts only if the new column needs a note
frames: []
model: sonnet
size: S
---
## Goal
Each MCP token can store a per-capability grant map. Existing `read` / `read_write` tokens keep working through a documented mapping. Flag `trainer_mcp_writes` exists and defaults off. This flag is part of the same AI-MCP-V2 sequence as the legal copy in V2-12 (D-AIMCPV2-27). No Settings UI and no new MCP tools in this task.

## Verified live-main context / gaps
Written against `main` at `ec1dec11`. Re-check on latest `main`.
- Latest migration: `0047_legal_agreements`. Take the next free journal number when the PR opens. Never edit `0046_trainer_mcp` or `0047`.
- `trainer_mcp_tokens.scopes` is `read` \| `read_write` with CHECK `trainer_mcp_tokens_scopes_chk` (`apps/api/src/db/schema.ts`).
- Contracts: `packages/contracts/src/mcp.ts` (`mcpTokenScopesSchema`).
- Flags: `packages/core/src/config.ts` already has `trainer_mcp: false`.
- Domain mint/list: `apps/api/src/domain/mcp-tokens.ts`.
- Gap: no `capabilities_json`. No `trainer_mcp_writes`.

## Implementation spec
Decisions **D-AIMCPV2-2**, **D-AIMCPV2-3**, **D-AIMCPV2-6**, **D-AIMCPV2-21**.

1. Migration adds nullable `capabilities_json TEXT` on `trainer_mcp_tokens`. Do not rewrite existing rows. Application code treats null as the v1 mapping in the README.
2. Contracts export:
   - `mcpCapabilityIdSchema` and `mcpCapabilityLevelSchema`
   - `mcpCapabilitiesSchema` (strict object, every area present)
   - helpers `mcpCapabilitiesFromV1Scopes(scopes)` and `mcpScopesFromCapabilities(map)`
   - extend `mcpTokenSchema` with `capabilities`
   - keep `scopes` on the token for one release
3. `trainer_mcp_writes` in `FEATURE_FLAG_KEYS`, default false. `GET /config` includes it. Env override `FLAG_TRAINER_MCP_WRITES`. Do not turn it on. V2-12 is the legal readiness task; Firoz turns the flag on only after that lands.
4. List/mint responses include `capabilities` derived from the column or the v1 mapping. Mint request may stay `{ name, scopes }` until AI-MCP-V2-2.

Normalize illegal maps on read: unknown keys dropped; `draft` on a read-only area becomes `read`; `write` on `templates` becomes `draft`; missing area becomes `off` for new maps and the v1 mapping for legacy rows.

## Acceptance criteria
- [ ] New migration applies on a fresh local DB and on a DB that already has `0046`/`0047`.
- [ ] Existing tokens with `scopes=read` list as Look-only capabilities (v1 mapping, including `client_messaging: read`).
- [ ] Existing tokens with `scopes=read_write` list as Look and notes.
- [ ] `trainer_mcp_writes` defaults false and appears on `GET /config`.
- [ ] No `/mcp` behaviour change. No Settings change.
- [ ] `pnpm build:packages`, `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Migration validation. Mapping unit tests for both v1 scopes. Flag default. Token list includes `capabilities`.

## Out of scope
Mint body with capabilities (V2-2). Settings UI (V2-3). `tools/list` filtering (V2-4). Legal copy (V2-12).
