---
id: AI-MCP-10
title: "Follow-up: OAuth 2.1 + PKCE so hosted MCP connectors can sign the trainer in"
batch: AI-MCP
depends_on: [AI-MCP-4, AI-MCP-9]
lane: api + web
files_owned:
  - apps/api/src/mcp/oauth/** (new)
  - apps/api/src/mcp/** (accept OAuth access token or PAT)
  - apps/api/wrangler.toml (KV binding `OAUTH_KV` placeholders only; Firoz fills ids)
  - apps/api/package.json (`@cloudflare/workers-oauth-provider` if used)
  - apps/trainer-web OAuth consent route (new page, trainer session required)
  - docs/tasks/manual-steps.md (KV create + secret names for Firoz)
frames: []
model: sonnet
size: L
---
## Status
**Follow-up. Do not start until PAT v1 (AI-MCP-1 through AI-MCP-9) is on staging and Firoz asks for hosted-connector login.** ChatGPT and some Claude.ai remote MCP flows expect OAuth 2.1. PAT remains for clients that send a Bearer header.

## Outcome
A trainer can connect a hosted MCP client through OAuth 2.1 authorization code + PKCE, see a FitBud consent screen, and approve read or read-write. `/mcp` accepts the OAuth access token. PAT still works. Ownership, rate limit, audit, flag and PII rules stay as in v1.

## Context
- Decision **D-AIMCP-2**. Cloudflare authorization guide: [MCP Authorization](https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/). `workers-oauth-provider` stores grants in KV binding `OAUTH_KV`. That KV namespace is a new Cloudflare resource; Firoz creates it. KV on Workers Paid is not Workers AI; still document it so billing stays intentional.
- Trainer sign-in for the consent page reuses the existing `fitbud_session` cookie. The OAuth access token is what `/mcp` sees, not the cookie.
- Do not use Durable Objects for MCP sessions.

## Gap list
Re-check after PAT v1. Do not start from this file alone if v1 auth changed.

## Acceptance criteria
- [ ] Unauthenticated `/mcp` returns 401 with resource metadata pointing at the FitBud authorization server, as MCP clients expect.
- [ ] PKCE required. Consent screen names the client and the scopes. Deny returns the client to its redirect with an error.
- [ ] Access token maps to the same trainer actor as a PAT. Trainee session cannot complete consent.
- [ ] PAT path from AI-MCP-4 still works.
- [ ] Wrangler lists `OAUTH_KV` with placeholder ids. Task PR documents `npx wrangler kv namespace create OAUTH_KV` and any cookie secret name for Firoz. Agents do not create the namespace or put secrets.
- [ ] Still no Workers AI, no MCP Durable Object.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Secrets and manual steps (Firoz)
- Create KV `OAUTH_KV` for staging and production; put the ids in Wrangler (or gitignored env config, matching how other Cloudflare ids are handled).
- If the OAuth library needs a cookie signing secret: `wrangler secret put <NAME> --env staging` and production. Agents never run this.

## Out of scope
Dropping PAT. Workout/diet generation. Mobile.

## Deploy
Staging API + trainer-web after Firoz creates KV. Production only after PAT v1 and legal copy are already live.
