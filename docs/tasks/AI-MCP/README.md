# AI-MCP · Trainer Remote MCP server on Cloudflare Workers

**Status:** AI-MCP-1 to AI-MCP-9 built 26 Dec 2026, flag off. AI-MCP-10 not started. Read [REPORT.md](REPORT.md) for what was built, the cost decisions and what Firoz does next. The text below is the original plan, written 24 Dec 2026 (IST) against `main` at `0ddb7a9e`; where it differs, [DECISIONS.md](DECISIONS.md) wins (D-AIMCP-13 onwards).
**Not in** [PRIORITY.md](../PRIORITY.md). The January 2027 MVP queue is unchanged (D-AIMCP-9).
**Decisions:** [DECISIONS.md](DECISIONS.md) (`D-AIMCP-n`).

A trainer connects **their own** AI client (Claude, ChatGPT, Cursor, MCP Inspector) to FitBud over Remote MCP. The model runs on the trainer's AI account. FitBud exposes read tools for Needs You, client activity and coaching context, plus a few bounded writes. FitBud does not run an LLM.

Workout Plan and Diet Plan **generation** are struck off (D-AIMCP-5). The 30 Nov 2026 trainer-AI scoping note (Workers AI drafts, `ai_generations`, plan builder) is background only; re-check every path on the latest `main` before building.

## Outcome

A trainer who opts in can mint a FitBud MCP token, paste the `/mcp` URL into their AI client, and ask about Needs You, a client's week, check-ins, plans and onboarding. The AI can record a private note, a coach intervention note, or mark an exception reviewed. It cannot publish a plan, message a client, or see another trainer's data.

## $0 extra Cloudflare billing

FitBud is already on **Cloudflare Workers Paid** ($5/mo) for Durable Objects (`RELATIONSHIP_REALTIME` in `apps/api/wrangler.toml`) and Queues (`REMINDER_QUEUE`).

This design adds:

- Streamable HTTP on the existing Worker (`createMcpHandler` from `agents/mcp/server`). Cloudflare documents this handler as **stateless**: no Durable Object and no MCP session.
- D1 reads and writes on the existing `DB` binding.
- Worker requests on the existing Paid plan.

This design does **not** add:

- Workers AI, AI Gateway, or `[ai]` bindings. There is no AI code on `main` today (`apps/api/package.json` has no AI SDK; `wrangler.toml` has no `[ai]`).
- A new Durable Object class or WebSocket for MCP.
- KV for v1 (OAuth upgrade would add `OAUTH_KV`; that is AI-MCP-10).

LLM inference is paid by the trainer's Claude / ChatGPT / other AI account. FitBud's Cloudflare bill stays the current Workers Paid plan plus ordinary request and D1 usage.

Do not add `McpAgent` / `agents/mcp` Durable Object serving. That path needs a DO class and is the opposite of the $0-extra constraint.

## Architecture

```
Trainer AI client  --HTTPS Streamable HTTP-->  fitbud-api Worker  /mcp
                                                    |
                                                    +--> PAT auth (D1 trainer_mcp_tokens)
                                                    +--> trainer_mcp flag
                                                    +--> rate limit + audit row
                                                    +--> domain reads / bounded writes
                                                    +--> D1 (existing)
```

- Same Worker as REST: `apps/api/src/index.ts` (`app.route(...)` list). Mount `/mcp` beside those routes.
- Wrangler: `apps/api/wrangler.toml`. Staging host `api-staging.thefitbud.com`, production `api.thefitbud.com`. Local API is `pnpm api` on 8787, so the local MCP URL is `http://localhost:8787/mcp`.
- Packages today: `apps/api`, `apps/trainer-web`, `apps/mobile`, `packages/contracts`, `packages/core`, `packages/api-client`. MCP server code lives under `apps/api/src/mcp/`. Shared request/response shapes that trainer-web also needs go in `packages/contracts`.
- Tools reuse REST domain logic. They do not open a second HTTP client to `localhost`.

Verified REST sources the tools wrap (re-check on latest `main`):

| Need | Route | File |
|---|---|---|
| Needs You feed | `GET /exceptions/attention` (`groupBy=relationship` → `attentionGroupsResponseSchema`) | `apps/api/src/routes/exceptions.ts` |
| Client exceptions | `GET /exceptions/relationships/:relationshipId` | same |
| Interventions | `GET`/`POST /exceptions/relationships/:relationshipId/interventions` | same |
| Mark reviewed | `POST /exceptions/:exceptionId/acknowledge` | same |
| Client directory | `GET /clients` | `apps/api/src/routes/clients.ts` |
| Workspace | `GET /workspaces/relationships/:relationshipId` | `apps/api/src/routes/workspaces.ts` |
| Week | `GET /workspaces/relationships/:relationshipId/week` | same |
| Client activity | `GET /workspaces/relationships/:relationshipId/activity` | same |
| Trainer activity feed | `GET /activity/feed` | `apps/api/src/routes/activity-feed.ts` |
| History | `GET /history/relationships/:relationshipId` | `apps/api/src/routes/history.ts` |
| Check-in inbox | `GET /checkins/inbox` | `apps/api/src/routes/checkins.ts` |
| Check-ins | `GET /checkins/relationships/:relationshipId`, `GET /checkins/:checkinId`, `GET /checkins/:checkinId/review-context` | same |
| Notes | `GET`/`POST /checkins/relationships/:relationshipId/notes` | same |
| Plans (read) | `GET /plans/relationships/:relationshipId`, `GET /plans/relationships/:relationshipId/effective` | `apps/api/src/routes/plans.ts` |
| Onboarding | `GET /onboarding/relationships/:relationshipId` | `apps/api/src/routes/onboarding.ts` |
| Progress | `GET /progress/relationships/:relationshipId`, `GET /progress/relationships/:relationshipId/metrics` | `apps/api/src/routes/progress.ts` |
| Responsiveness | `GET /notifications/relationships/:relationshipId/responsiveness` | `apps/api/src/routes/notifications.ts` |
| Coach asks (read) | `GET /coach-asks` | `apps/api/src/routes/coach-asks.ts` |

D1 tables the tools read (schema in `apps/api/src/db/schema.ts`): `users`, `coaching_relationships`, `exceptions`, `interventions`, `trainer_notes`, `onboarding_form_responses`, `coach_asks`, `feature_flags`, `auth_rate_limits` (pattern only; MCP gets its own rate-limit table). Latest migration on this `main`: `0045_relationship_pause_reason`. The implementing PR takes the **next free number** from `apps/api/drizzle/meta/_journal.json` at open time.

## Auth

Current auth on `main` (no OAuth 2.1, no PAT):

- Trainer web: `POST /auth/session` (`apps/api/src/routes/auth.ts`) sets cookie `fitbud_session` (`SESSION_COOKIE_NAME` in `wrangler.toml`). Middleware loads `web_sessions` by token hash (`apps/api/src/middleware/auth.ts`, table `web_sessions` in `schema.ts`).
- Mobile: `Authorization: Bearer` Firebase ID token (`AUTH_MODE=firebase` on staging/production) or test token locally.
- Actor: `ActorContext` in `apps/api/src/types.ts` (`surface`: `trainer_web` \| `mobile`; `authMethod`: `bearer` \| `session`).

MCP clients are not the trainer-web origin and must not reuse the session cookie.

| | PAT (v1, chosen) | OAuth 2.1 + PKCE (`workers-oauth-provider`) |
|---|---|---|
| What exists today | Hash-at-rest tokens (`web_sessions.token_hash`, `sha256Hex`) | Nothing |
| Trainer UX | Settings: opt in, mint, copy once, revoke | Browser consent, redirect, refresh |
| Client support | Claude Code, Cursor, MCP Inspector, any client that can send `Authorization: Bearer` | Required for many hosted connectors (ChatGPT / Claude.ai remote MCP) |
| Moving parts | One D1 table, Settings page, `/mcp` bearer check | Authorization server, consent page, `OAUTH_KV`, resource-server wrap, PKCE, dynamic client registration |
| Extra Cloudflare products | None | KV namespace `OAUTH_KV` (Firoz creates it) |
| Time to a safe closed beta | Smallest | Larger; do after PAT works |

**v1 pick: PAT** (D-AIMCP-2). Fastest safe path: hashed, scoped, revocable, trainer-only, shown once, rate-limited. Cookie and Firebase bearer are rejected on `/mcp`.

**Upgrade path:** AI-MCP-10 adds OAuth 2.1 so hosted connectors can sign the trainer in. PATs remain for clients that only support a header. Token validation then accepts either a PAT or an OAuth access token; ownership checks stay the same.

PAT is not a Firebase token and not a session cookie. A leaked PAT is revoked in Settings; it cannot call REST routes that expect a cookie or Firebase ID token.

## Product scope

**In**

- Read: Needs You, relationship exceptions, client list, activity feed, week, history, check-ins and review context, progress, active workout and diet **plans (read)**, onboarding summary, responsiveness, open coach asks.
- Write (bounded): private trainer note; intervention kind `note`; acknowledge exception.
- Trainer-web: opt-in, token mint / list / revoke.
- Consent wording, PII minimisation, audit, rate limit, flag default off.

**Out**

- Workout or diet plan generation, draft-from-AI, publish, delete.
- In-app "Summarise" buttons that call Workers AI (the 30 Nov scoping F1/F3). The trainer's AI summarises MCP tool results (D-AIMCP-12).
- Mobile UI. No EAS build.
- Auto-resolve, auto-send WhatsApp, nudges, sharing a note, answering a coach ask.
- Trainee MCP access.
- Changing `PRIORITY.md`.

## DPDP / privacy / safety

Onboarding answers (`onboarding_form_responses.answers_json`) and logs include health data: injuries, medications, conditions, weight. Privacy notice: `docs/legal/published/privacy.md` (FitBud is Data Fiduciary under the DPDP Act, 2023; SPDI Rules 2011 until 13 May 2027). Health disclaimer: `docs/legal/published/health.md`. Trainer terms: `docs/legal/published/trainer-terms.md`.

Rules for every task:

- Explicit trainer opt-in before the first PAT. Store time and consent-text version.
- Connecting an AI client means coaching data, including health data, is sent to **the trainer's chosen AI provider**, which FitBud does not operate. Say that in the opt-in and in the privacy notice (AI-MCP-9).
- PII minimisation (D-AIMCP-7). Sentry already drops health keys (`apps/api/src/lib/sentry.ts`) and logs already drop `token` / `answers` / `notes` (`apps/api/src/lib/log.ts`). MCP audit rows store tool name, trainer id, relationship id, outcome; never tool arguments that contain note bodies or health answers.
- Account purge (`apps/api/src/jobs/account-purge.ts`) must delete the trainer's MCP tokens, consent row and audit rows.
- Every tool re-checks trainer ownership. A relationship id from the model is untrusted input.
- Rate limit per token and per trainer. Kill switch: `trainer_mcp` flag.
- No raw error text in tool results. Map failures to short static sentences. Log via `writeStructuredLog` / Sentry, scrubbed.
- Dates in tool text use the same civil style as the product ("Wed 21 Oct") when a date is shown to the model as prose. ISO timestamps may stay in structured JSON fields the REST contracts already use.
- Product rules in `AGENTS.md` still hold: no auto-resolve, no auto-send, no percentages or streaks, no invented insights.

## Security

- `/mcp` requires `Authorization: Bearer fb_mcp_…`. Missing, revoked, expired, or wrong-hash → 401. Trainee-owned tokens cannot exist.
- Constant-time compare of hashes.
- CORS: MCP is not a browser cookie API. Do not reflect arbitrary origins with credentials. Inspector on localhost is a documented local exception in AI-MCP-4.
- Idempotency on write tools: reuse the REST `Idempotency-Key` behaviour (write tools pass a key derived from token id + tool + arguments hash, or require the client to send one). Duplicate delivery must not double-write.
- Ended clients: reads allowed where REST allows; writes refused with the same `RELATIONSHIP_ENDED` rule (`apps/api/src/lib/relationship-write-guard.ts`).

## Tasks and order

One task, one PR, off the latest `main`. Sonnet unless the row says otherwise. Re-check the gap list on latest `main` before building.

| Task | Title | Lane | Size | Depends on |
|---|---|---|---|---|
| [AI-MCP-1](AI-MCP-1.md) | D1 tables for PAT, consent, audit, rate limit; flag key `trainer_mcp` | api | S | — |
| [AI-MCP-2](AI-MCP-2.md) | PAT mint / list / revoke API; trainer opt-in | api | M | AI-MCP-1 |
| [AI-MCP-3](AI-MCP-3.md) | Trainer-web Settings: opt-in, tokens, connect instructions | web | M | AI-MCP-2 |
| [AI-MCP-4](AI-MCP-4.md) | Stateless `/mcp` handler, PAT auth, `whoami`, rate limit, audit | api | M | AI-MCP-2 |
| [AI-MCP-5](AI-MCP-5.md) | Read tools: Needs You, exceptions, interventions, coach asks | api | M | AI-MCP-4 |
| [AI-MCP-6](AI-MCP-6.md) | Read tools: clients, activity, week, history, responsiveness | api | M | AI-MCP-4 |
| [AI-MCP-7](AI-MCP-7.md) | Read tools: check-ins, progress, active plans, onboarding summary | api | M | AI-MCP-4 |
| [AI-MCP-8](AI-MCP-8.md) | Bounded write tools: private note, intervention note, acknowledge | api | M | AI-MCP-5, AI-MCP-7 |
| [AI-MCP-9](AI-MCP-9.md) | Privacy notice, trainer terms, health disclaimer, opt-in copy | docs + web | S | AI-MCP-3 |
| [AI-MCP-10](AI-MCP-10.md) | Follow-up: OAuth 2.1 + PKCE for hosted MCP connectors | api + web | L | AI-MCP-4, AI-MCP-9 |

AI-MCP-5, AI-MCP-6 and AI-MCP-7 touch different tool modules and may run in parallel **after** AI-MCP-4, if a coordinator is allowed a parallel pair. On Claude Pro, still one implementer at a time unless PRIORITY later marks a `∥` pair. This folder is not on PRIORITY.

## Secrets and manual steps (Firoz)

v1 needs **no new Worker secret** (D-AIMCP-11). Firoz still:

1. Applies the D1 migration on staging, then production, when the API tasks have merged.
2. Turns `trainer_mcp` on in `feature_flags` only after AI-MCP-9 legal copy is published.
3. Staging then production API deploy (and trainer-web deploy for AI-MCP-3 / AI-MCP-9).
4. For AI-MCP-10 only: create KV `OAUTH_KV`, bind it, and set any OAuth cookie secret with `wrangler secret put`. Agents never run those commands.

## How an agent picks up a task

1. Read `AGENTS.md`, this README, [DECISIONS.md](DECISIONS.md), and the one task file.
2. Re-check the task's gap list on latest `main`. Drop anything already done.
3. Stay inside `files_owned`. One branch, one PR. No remote or deploy commands. No secrets in the repo.
4. Run `pnpm build:packages`, then `pnpm lint && pnpm typecheck && pnpm test`.

## Out of scope for the whole folder

- Application work on the January MVP queue.
- Workers AI summaries or plan drafts.
- Production deploys, EAS builds, `device.yml`.
- Trainee-facing AI.
