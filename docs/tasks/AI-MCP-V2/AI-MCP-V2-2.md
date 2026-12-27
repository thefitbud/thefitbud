---
id: AI-MCP-V2-2
title: "Token mint, list and patch with capability grants"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-1]
lane: api
files_owned:
  - apps/api/src/routes/mcp-tokens.ts and mcp-tokens.test.ts
  - apps/api/src/domain/mcp-tokens.ts
  - packages/contracts/src/mcp.ts (request/response only)
  - packages/api-client/src/mcp-augment.ts and tests
  - apps/api/src/openapi/document.ts (MCP token operations only)
frames: []
model: sonnet
size: M
---
## Goal
A trainer can mint a connection with a capability map, list that map, and change a live connection's grants without rotating the secret. Old clients that still send `scopes` keep working.

## Verified live-main context / gaps
- Routes: `GET/POST /mcp-tokens`, `DELETE /mcp-tokens/:tokenId`, consent routes (`apps/api/src/routes/mcp-tokens.ts`).
- Mint body today: `{ name, scopes }` (`createMcpTokenRequestSchema`). No PATCH.
- Mint takes no Idempotency-Key (D-AIMCP-26). Max 5 live tokens. Flag `trainer_mcp` hides the routes.
- Gap: cannot store or edit per-area grants.

## Implementation spec
Decisions **D-AIMCPV2-2**, **D-AIMCPV2-3**, **D-AIMCPV2-5**, **D-AIMCPV2-8**, **D-AIMCPV2-22**.

- `POST /mcp-tokens` accepts `{ name, capabilities }` **or** legacy `{ name, scopes }`. If both are sent, `capabilities` wins. New default when neither is sent: Look only (`client_messaging: off`).
- Persist `capabilities_json` and derived `scopes`.
- `GET /mcp-tokens` returns `capabilities` on every item.
- `PATCH /mcp-tokens/:tokenId` updates `name` and/or `capabilities` for the owning trainer. Another trainer's id → same 404 as revoke. Revoked or expired → 409 with static text. Does not return the secret.
- Raising `plans` to `write`, `onboarding` to `write`, or `client_messaging` to `write` is allowed at the API; Settings will confirm. The API stores what the trainer sent after schema validation.
- `client_messaging` omitted on create → `off`.
- OpenAPI updated. Static error messages only (D-W3-12).

## Acceptance criteria
- [ ] Mint with a Custom map stores that map and lists it.
- [ ] Mint with legacy `scopes: "read_write"` stores the Look-and-notes map.
- [ ] PATCH changes grants; the same PAT still authenticates `/mcp` (auth can still read `scopes`; V2-4 uses the map).
- [ ] PATCH of another trainer's token → 404. PATCH of a revoked token fails closed.
- [ ] Five-token cap and consent rules unchanged.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Mint capabilities. Legacy scopes. PATCH own / other / revoked. Default Look only with messaging off.

## Out of scope
Settings UI (V2-3). MCP tool filtering (V2-4).
