# AI-MCP decisions

Recorded by the planning agent on 24 Dec 2026 against `main` at `0ddb7a9e`. Specs cite the ID; they do not copy the text. Where a task file and this file disagree, this file wins.

- **D-AIMCP-1** (planning agent, 24 Dec 2026): host the Trainer Remote MCP server on the **existing** API Worker (`apps/api`, `fitbud-api`), Streamable HTTP at `/mcp`, using `createMcpHandler` from `agents/mcp/server`. Stateless: no new Durable Object, no WebSocket, no `McpAgent`. Tools call the same domain helpers and D1 reads the REST routes already use. A second Worker would duplicate D1 bindings, auth and ownership checks for no product gain.

- **D-AIMCP-2** (planning agent, 24 Dec 2026): **v1 auth is scoped, revocable trainer Personal Access Tokens (PATs)**, hashed at rest in D1. OAuth 2.1 + PKCE via `@cloudflare/workers-oauth-provider` is the upgrade (AI-MCP-10), not v1. Comparison is in [README.md](README.md) § Auth. Cookie `fitbud_session` and Firebase ID tokens never authenticate `/mcp`.

- **D-AIMCP-3** (planning agent, 24 Dec 2026): PAT format `fb_mcp_` plus 32 random bytes, URL-safe. Store only `sha256Hex` of the full token (`apps/api/src/lib/crypto.ts`). Show the plaintext once at mint. Prefix stored for display (`fb_mcp_` + first 8 chars of the random part). Default expiry 90 days; trainer may revoke sooner. Max 5 live tokens per trainer.

- **D-AIMCP-4** (planning agent, 24 Dec 2026): feature flag `trainer_mcp`, default **off**. Add it to `FEATURE_FLAG_KEYS` in `packages/core/src/config.ts`. Env override `FLAG_TRAINER_MCP` follows `envFlagOverride`. When off, `/mcp` answers 404 and PAT mint is refused. Staging stays off until Firoz turns the flag on after legal copy is in.

- **D-AIMCP-5** (owner request, 24 Dec 2026): **Workout Plan and Diet Plan generation are out of scope.** MCP may **read** the active workout and diet plan. It must not create, edit, publish or delete plan versions. `POST /plans/:planId/versions/:versionId/publish` (`apps/api/src/routes/plans.ts`) stays a trainer-web / mobile action only.

- **D-AIMCP-6** (planning agent, 24 Dec 2026): v1 write tools are bounded: create a **private** trainer note; record an intervention of kind `note`; acknowledge an exception ("Mark reviewed"). Out of v1 writes: resolve, undo, share a note with the client, answer a coach ask, send a nudge or WhatsApp, publish or delete a plan, delete a note, end or pause a relationship, change payments.

- **D-AIMCP-7** (planning agent, 24 Dec 2026): PII minimisation on every MCP tool result. First name or `client_display_name` only. Never return email, mobile, WhatsApp E.164, date of birth, photos, signed media URLs, or raw onboarding `answers_json` keys that are contact fields. Age as a band when age is needed. Health answers (injuries, medications, conditions, weight) only on the onboarding-summary and check-in tools, and only for a relationship the token's trainer owns.

- **D-AIMCP-8** (planning agent, 24 Dec 2026): minting a PAT requires an explicit trainer opt-in stored with timestamp and consent-text version. Privacy notice, trainer terms and health disclaimer must describe that connecting an AI client sends coaching data (including health data) to the trainer's chosen AI provider. Lawyer review before production enable. This is not legal advice.

- **D-AIMCP-9** (planning agent, 24 Dec 2026): this folder is **Post-MVP / Ready for pickup**. Do not add rows to `docs/tasks/PRIORITY.md`. The January 2027 MVP queue stays untouched. Workout-plan AI drafting from the 30 Nov 2026 scoping note stays parked.

- **D-AIMCP-10** (planning agent, 24 Dec 2026): MCP tools never HTTP-loop back into the same Worker. They call domain functions and Drizzle reads. Ownership is `coaching_relationships.trainer_user_id === actor.userId` (same rule as `canAccessRelationship` in `apps/api/src/routes/relationships.ts`). Ended relationships are read-only (`requireWritableRelationship` / `assertRelationshipWritable`). Paused clients (`paused_at` set, status still `active`) stay readable; writes follow the same REST rules as trainer web.

- **D-AIMCP-11** (planning agent, 24 Dec 2026): no new Worker secret is required for PAT v1. Hashing uses Web Crypto `sha256Hex`. If a later task adds a pepper or OAuth cookie secret, Firoz sets it with `wrangler secret put`; agents never set secrets. Document the name in the task file and in `docs/tasks/manual-steps.md` only when that task lands.

- **D-AIMCP-12** (planning agent, 24 Dec 2026): Needs You and client-activity **summaries** in this batch are **tool payloads the trainer's own AI summarises**. FitBud does not call Workers AI, AI Gateway, or any LLM. That is how Needs You and client activity reach an AI without Workout/Diet generation and without extra Cloudflare AI billing.
