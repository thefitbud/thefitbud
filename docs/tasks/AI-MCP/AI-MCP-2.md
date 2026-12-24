---
id: AI-MCP-2
title: "Trainer MCP PAT mint, list and revoke API, with stored opt-in"
batch: AI-MCP
depends_on: [AI-MCP-1]
lane: api
files_owned:
  - packages/contracts/src/mcp.ts (new) and packages/contracts/src/index.ts (exports only)
  - packages/api-client (typed methods for the new routes only)
  - apps/api/src/routes/mcp-tokens.ts (new) and mcp-tokens.test.ts
  - apps/api/src/index.ts (`app.route` mount only)
  - apps/api/src/domain/mcp-tokens.ts (new, hash / mint / revoke helpers)
  - apps/api/src/lib/log.ts (treat `fb_mcp_` as a sensitive substring if not already covered)
frames: []
model: sonnet
size: M
---
## Outcome
A signed-in trainer can opt in, mint a FitBud MCP token (plaintext returned once), list tokens without the secret, and revoke a token. A trainee cannot. With `trainer_mcp` off, mint is refused.

## Context
- Decisions **D-AIMCP-2**, **D-AIMCP-3**, **D-AIMCP-4**, **D-AIMCP-8**. Depends on AI-MCP-1 tables.
- Trainer web auth today is the `fitbud_session` cookie (`apps/api/src/middleware/auth.ts`). These routes use the existing `optionalAuthMiddleware` + `requireAuthMiddleware` + `requireRole("trainer")`. They are REST, not `/mcp`.
- Hash with `sha256Hex` (`apps/api/src/lib/crypto.ts`). Never store or log the plaintext. Never put the token in an error message (D-W3-12: static API error text).
- Cookie session routes live under `/auth` (`apps/api/src/routes/auth.ts`). Mount the new router at `/mcp-tokens` so it cannot be confused with `/mcp`.

## Gap list
Written against `main` at `0ddb7a9e`; re-check after AI-MCP-1 lands.
- No PAT routes. Trainers cannot create a credential an MCP client can send.

## API
All trainer-only, cookie or existing bearer (same as other trainer REST). Flag off → 404 with static message.

- `GET /mcp-tokens/consent` → `{ consented: boolean, consentedAt, consentTextVersion }`
- `POST /mcp-tokens/consent` body `{ consentTextVersion: string }` records opt-in. Idempotent if the same version is already stored.
- `DELETE /mcp-tokens/consent` revokes consent **and** all live tokens.
- `GET /mcp-tokens` → `{ items: [{ id, name, prefix, scopes, expiresAt, lastUsedAt, createdAt, revokedAt }] }`
- `POST /mcp-tokens` body `{ name, scopes: "read" | "read_write" }` → `{ token, item }` once. Requires live consent. Max 5 live tokens (D-AIMCP-3). Default expiry 90 days.
- `DELETE /mcp-tokens/:id` sets `revoked_at`. Another trainer's id → 404, not 403 (do not confirm existence).

Error messages are static. Rate-limit mint with `trainer_mcp_rate_limits` (for example 10 mints per trainer per hour).

## Acceptance criteria
- [ ] Contracts and api-client cover the routes. Responses never include `token_hash`.
- [ ] Mint without consent → 409 static message. Flag off → 404. Trainee → 403. Sixth live token → 409.
- [ ] List never returns the secret. Revoke makes the hash fail a later lookup helper (unit-test the helper; `/mcp` itself is AI-MCP-4).
- [ ] Consent revoke revokes every live token for that trainer.
- [ ] Logs and Sentry never contain the plaintext token. Tests assert the mint response is the only place it appears.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Authz: trainer A cannot list or revoke trainer B's token.
- Mint stores only the hash; lookup by hash succeeds until revoke or expiry.
- Flag off and missing consent.

## Out of scope
Trainer-web UI (AI-MCP-3), `/mcp` handler (AI-MCP-4), OAuth (AI-MCP-10).

## Deploy
Staging API deploy after merge. Flag stays off until Firoz enables it.
