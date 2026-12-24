---
id: AI-MCP-4
title: "Stateless /mcp Streamable HTTP handler with PAT auth, whoami, rate limit and audit"
batch: AI-MCP
depends_on: [AI-MCP-2]
lane: api
files_owned:
  - apps/api/package.json (add `agents` and `@modelcontextprotocol/server` only; pin versions that work on the repo's Wrangler)
  - apps/api/src/mcp/** (new)
  - apps/api/src/index.ts (route `/mcp` to the handler; keep Hono for REST)
  - apps/api/src/types.ts (`ActorContext.surface` / `authMethod` add MCP values if tools need them)
  - apps/api/src/middleware/auth.ts (do not accept PATs on REST; MCP auth stays in `src/mcp/`)
  - apps/api/wrangler.toml (comment only unless a compatibility flag is required; no new DO, no `[ai]`, no KV)
  - apps/api MCP tests
frames: []
model: sonnet
size: M
---
## Outcome
`POST`/`GET /mcp` speaks Streamable HTTP. A valid trainer PAT lists tools and can call `whoami`. Cookie, Firebase bearer, missing token, revoked token, trainee, and flag-off all fail closed. Each call writes an audit row and counts against the rate limit.

## Context
- Decisions **D-AIMCP-1**, **D-AIMCP-2**, **D-AIMCP-3**, **D-AIMCP-4**, **D-AIMCP-10**.
- Cloudflare: `createMcpHandler` from `agents/mcp/server` is stateless Streamable HTTP. Do **not** use `McpAgent` or a Durable Object ([Remote MCP guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/)).
- REST auth must stay unchanged: `fitbud_session` and Firebase ID tokens (`apps/api/src/middleware/auth.ts`). A PAT must not authenticate `GET /me` or any existing REST route.
- Existing Worker: `apps/api/wrangler.toml`, `main = "src/index.ts"`. Durable Object today is only `RELATIONSHIP_REALTIME`.
- Actor today has `surface: "trainer_web" | "mobile"`. MCP calls need a distinct surface so audit and logs can tell them apart.

## Gap list
Written against `main` at `0ddb7a9e`; re-check after AI-MCP-2.
- No `/mcp`. No `agents` dependency.

## Behaviour
- Flag off → 404.
- `Authorization: Bearer fb_mcp_…` → hash lookup, not revoked, not expired, trainer account `active`, consent still live, token scope recorded on the actor.
- Update `last_used_at` at most once a minute per token (avoid a D1 write on every ping).
- Rate limit: 60 requests per token per minute and 300 per trainer per minute. Over limit → 429, audit `rate_limited`.
- `whoami` returns trainer first name (from `trainer_profiles.display_name`), token name, scopes. No email, no phone, no user id in the text content; structured JSON may include the trainer user id.
- CORS: no `Access-Control-Allow-Credentials`. Local MCP Inspector may be allowed as a documented localhost exception. Production allows no browser origin with cookies.
- The Worker `fetch` sends `/mcp` to `createMcpHandler` and every other path to the existing Hono `app`. Cron, queue and Durable Object exports stay as they are.

## Acceptance criteria
- [ ] MCP Inspector (or a Streamable HTTP test client) can initialize, list tools, and call `whoami` with a minted PAT against local `pnpm api`.
- [ ] Session cookie alone on `/mcp` → 401. Firebase/test bearer alone → 401. PAT on `GET /me` → 401.
- [ ] Revoked, expired, consent-revoked, archived trainer, flag off: fail closed.
- [ ] Audit row per tool call: trainer, token id, tool name, outcome. No PAT plaintext, no health payload.
- [ ] No new Durable Object migration tag. No `[ai]` binding. No KV.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- PAT accepted on `/mcp` only. REST unchanged.
- Rate limit. Audit written. `whoami` PII shape.
- Mutation-check: accepting a cookie on `/mcp` fails the test.

## Out of scope
Coaching read/write tools (AI-MCP-5 to AI-MCP-8). OAuth (AI-MCP-10).

## Deploy
Staging API deploy. Firoz smoke: mint token on staging web (if AI-MCP-3 is up), call `whoami`. Flag stays off until he turns it on.

## Secrets
None. Do not add a Worker secret in this task.
