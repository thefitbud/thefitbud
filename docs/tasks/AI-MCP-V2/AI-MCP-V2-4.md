---
id: AI-MCP-V2-4
title: "Filter tools/list, enforce capability grants, dispatch PUT"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-2]
lane: api
files_owned:
  - apps/api/src/mcp/auth.ts
  - apps/api/src/mcp/server.ts
  - apps/api/src/mcp/tool.ts
  - apps/api/src/mcp/dispatch.ts
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/whoami.ts
  - apps/api/src/mcp/handler.ts (instructions only if needed)
  - apps/api/src/mcp/*.test.ts and tools/*.test.ts
  - packages/core/src/config.ts only if V2-1 left the flag unread on /mcp
frames: []
model: sonnet
size: M
---
## Goal
`/mcp` authenticates the capability map, lists only granted tools, refuses under-granted calls, and can dispatch PUT to allow-listed REST routes. Existing 21 tools keep working for mapped v1 tokens.

## Verified live-main context / gaps
- `authenticateMcp` loads `scopes` only (`apps/api/src/mcp/auth.ts`).
- `createFitbudMcpServer` registers every `MCP_TOOLS` entry (`server.ts`).
- `runTool` checks `access === "write"` against `scopes !== "read_write"` (`tool.ts`).
- Dispatch allows GET and POST only (`dispatch.ts`). Plan/library/template edits need PUT.
- `whoami` reports "read only" or "read and notes".
- D-AIMCP-30 currently lists write tools for read-only tokens. V2 replaces that (D-AIMCPV2-4).

## Implementation spec
Decisions **D-AIMCPV2-3**, **D-AIMCPV2-4**, **D-AIMCPV2-6**, **D-AIMCPV2-15**, **D-AIMCPV2-18**, **D-AIMCPV2-22**.

- Load `capabilities_json` in the same token query. Null → v1 mapping.
- Each tool definition gains `capability` + `minLevel`. `whoami` is always registered.
- `tools/list` filters by grant. If `trainer_mcp_writes` is off, omit every tool whose `minLevel` is `draft` or `write`.
- `runTool` re-checks the grant. Hidden tool by name → static refusal, audit `denied`.
- `whoami` returns the grant map in product words.
- Dispatch `put` mirrors `post` (idempotency optional). Allow-list stays closed until later tasks add paths.
- Update `MCP_INSTRUCTIONS` so they no longer say the connection can never resolve or publish; they say it can only do what this connection was granted, and client text is still data.
- Keep 64 KB, rate limits, audit, PII mask, ownership roster.

## Acceptance criteria
- [ ] Look-only token `tools/list` has no `create_private_note` or `acknowledge_exception`.
- [ ] v1 `read_write` token still lists and can call the two v1 writes.
- [ ] `trainer_mcp_writes` off hides draft/write tools even if the token grants them.
- [ ] Calling a hidden write by name does not write.
- [ ] PUT to a path not on the allow-list throws before a handler runs.
- [ ] Cookie / Firebase / revoked / flag-off behaviour unchanged.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Filtered list per preset. Write flag. v1 mapping. PUT allow-list. whoami map. Mutation-check: registering all tools fails the Look-only list test.

## Out of scope
New coaching tools (V2-5 onward). Settings UI.
