# AI-MCP-V2 · Granular MCP permissions and full coaching actions

**Status:** Post-MVP. Ready for pickup. Firoz confirmed the five product decisions on 27 Dec 2026 (D-AIMCPV2-24 to D-AIMCPV2-28). **Do not add these rows to [PRIORITY.md](../PRIORITY.md).**
**Written:** 27 Dec 2026 against `main` at `ec1dec11`. Activation and invite routes re-checked on `main` at `d9210825`.
**Depends on:** [AI-MCP](../AI-MCP/README.md) AI-MCP-1 to AI-MCP-9, already on `main` with `trainer_mcp` off. OAuth (AI-MCP-10) is still not started and is not required here.
**Decisions:** [DECISIONS.md](DECISIONS.md) (`D-AIMCPV2-n`). v1 decisions `D-AIMCP-15` to `D-AIMCP-36` stay in force unless a V2 decision names the change.
**Surface:** API + trainer web. The phone screen came later as F-MFX1-9 (D-MFX1-33).

A trainer who already connects their own AI app can now choose **which coaching areas** that connection may use, and **how far** each area goes. The AI sees only the tools those grants allow. Common trainer jobs finish in one to three tool calls. FitBud still runs no model.

Read this README, [DECISIONS.md](DECISIONS.md) and **one** task file. Re-check that task's gap list on the latest `main` before building.

## Outcome

In Settings → AI connections the trainer names a connection, picks a preset or sets each area, and copies a token once. The AI app's `tools/list` returns only the tools that token may call. A Look-only connection still cannot change anything. A connection granted plan drafts can add a library exercise, update a template, assign a draft to a client and tweak Tuesday in three calls. Publishing a plan, inviting a client, or sending a client-facing message needs the matching grant, an explicit confirm, and (for writes) the `trainer_mcp_writes` flag.

## $0 extra Cloudflare billing

Same constraint as v1. Stay on the existing `fitbud-api` Worker and existing D1.

This design adds:

- Streamable HTTP on the existing `/mcp` handler (`@modelcontextprotocol/server`, D-AIMCP-13).
- D1 reads and writes on the existing `DB` binding, including one extra JSON column on `trainer_mcp_tokens`.
- Worker requests on the existing Paid plan.

This design does **not** add:

- Workers AI, AI Gateway, `[ai]`, KV, a Durable Object, a second Worker, or a new secret.
- OAuth (`OAUTH_KV` stays AI-MCP-10).

LLM tokens are paid by the trainer's Claude / ChatGPT / other AI account. Dynamic `tools/list` filtering is how FitBud keeps that bill down: a connection that cannot publish never pays to send the publish schema on every turn.

Do not add `McpAgent` / Durable Object serving.

## Architecture

```
Trainer AI client  --HTTPS Streamable HTTP-->  fitbud-api Worker  /mcp
                                                    |
                                                    +--> PAT auth (D1 trainer_mcp_tokens + capabilities_json)
                                                    +--> trainer_mcp flag (and trainer_mcp_writes for write-tier tools)
                                                    +--> tools/list filtered to granted capabilities
                                                    +--> rate limit + audit row
                                                    +--> in-process REST dispatch (D-AIMCP-14), now including PUT
                                                    +--> D1 (existing)
```

- Same Worker: `apps/api/src/index.ts` already mounts `/mcp-tokens` and `/mcp`.
- MCP code stays under `apps/api/src/mcp/`. Shared Settings shapes go in `packages/contracts/src/mcp.ts`.
- Tools keep calling REST through `createMcpRest` (`apps/api/src/mcp/dispatch.ts`). They do not open a second HTTP client.

## Verified on `main` at `ec1dec11` (27 Dec 2026)

Latest D1 migration: **`0047_legal_agreements`**. Next free number at planning time: **0048**. The implementing PR takes the next free number from `apps/api/drizzle/meta/_journal.json` at open time. Never edit `0046_trainer_mcp` or `0047_legal_agreements`.

### MCP server (v1, built)

| What | Where | Live behaviour |
|---|---|---|
| PAT auth | `apps/api/src/mcp/auth.ts` | Bearer `fb_mcp_…` only. Cookie and Firebase rejected. Flag `trainer_mcp` read uncached on every call (D-AIMCP-20). Token carries `scopes`: `read` or `read_write`. |
| Handler | `apps/api/src/mcp/handler.ts` | Stateless POST. 64 KB body cap. JSON-RPC batches refused (D-AIMCP-23). Rate limit 60/token/min and 300/trainer/min. |
| Server | `apps/api/src/mcp/server.ts` | Registers **every** tool in `MCP_TOOLS` on every request. Instructions still say nothing reaches a client and only the trainer resolves. |
| Tool runner | `apps/api/src/mcp/tool.ts` | Write tools listed for read-only tokens and refuse with a sentence (D-AIMCP-30). Ownership via roster. PII mask. One audit row. |
| Dispatch | `apps/api/src/mcp/dispatch.ts` | In-process `app.fetch`. Allow-list is GET + POST only. **No PUT.** Writes today: `POST /checkins/relationships/:id/notes`, `POST /exceptions/:id/acknowledge`. |
| Tools | `apps/api/src/mcp/tools/index.ts` | **21 tools:** `whoami` + 18 reads + `create_private_note` + `acknowledge_exception`. |
| Tokens API | `apps/api/src/routes/mcp-tokens.ts`, `apps/api/src/domain/mcp-tokens.ts` | Consent, mint, list, revoke. Mint body is `{ name, scopes }`. No PATCH. Max 5 live tokens, 90-day expiry. |
| Contracts | `packages/contracts/src/mcp.ts` | `mcpTokenScopesSchema = z.enum(["read", "read_write"])`. |
| Schema | `apps/api/src/db/schema.ts` `trainerMcpTokens` | `scopes` CHECK `IN ('read', 'read_write')`. No capabilities column. |
| Settings UI | `apps/trainer-web/src/pages/settings/McpSettingsPage.tsx` | Two radios: **Read** and **Read and notes**. One choice for every situation. |
| Flags | `packages/core/src/config.ts` | `trainer_mcp` default false. No write-tier flag. |
| Consent copy | `packages/core/src/mcp-consent.ts` | Version `2026-12-26`. Says the app cannot publish plans, message clients or send WhatsApp. |
| Legal | `docs/legal/published/privacy.md` §7.3, `trainer-terms.md` §4.11, `trainee-terms.md` §4.3, `health.md` | Still describe v1: read, private notes, mark noted. Privacy §7.3: "It cannot change your plan, send you a message or close anything". |
| Purge / cleanup | `apps/api/src/jobs/account-purge.ts`, `cleanup.ts` | Tokens, consent, audit, rate limits already deleted. Audit kept 365 days. |

### REST the new tools must wrap (re-check on latest `main`)

Do not invent paths. Dispatch allow-list entries must match these exactly.

**Exceptions and reviews** (`apps/api/src/routes/exceptions.ts`, `exceptions-bulk.ts`, `checkins.ts`)

| Method | Path | Notes |
|---|---|---|
| GET | `/exceptions/attention` | Already an MCP read. `groupBy=relationship`. |
| GET | `/exceptions/:exceptionId` | Already used by `acknowledge_exception`. |
| GET | `/exceptions/relationships/:relationshipId` | Already an MCP read. |
| GET | `/exceptions/relationships/:relationshipId/interventions` | Already an MCP read. |
| POST | `/exceptions/:exceptionId/acknowledge` | Already an MCP write. Idempotency-Key required. |
| POST | `/exceptions/:exceptionId/resolve` | Idempotency-Key required. Body `resolveExceptionRequestSchema`. `canResolveException` is true only for status `acknowledged`. Ended → `RELATIONSHIP_ENDED`. |
| POST | `/exceptions/:exceptionId/undo` | **Out of MCP.** |
| POST | `/exceptions/bulk/resolve` | One client, 1–50 ids, types missed-workout / missed-meal / missed-log only (`isBulkResolvableExceptionType`). Idempotency-Key required. 5 s undo exists on REST; **MCP does not expose undo**. |
| POST | `/exceptions/bulk/undo` | **Out of MCP.** |
| GET | `/checkins/inbox`, `/checkins/relationships/:id`, `/checkins/:id`, `/checkins/:id/review-context` | Already MCP reads. |
| POST | `/checkins/:checkinId/review` | Idempotency-Key required. Body `recordCheckinReviewRequestSchema`: `outcome` `acknowledged` \| `needs_follow_up` \| `adjust_coaching`, optional `notes`. |
| POST | `/checkins/relationships/:id/notes` | Already an MCP write. MCP still forces `visibility: "private"`. |
| PATCH / DELETE | `/checkins/relationships/:id/notes/:noteId` | **Out of MCP** (share / delete). |

**Libraries** (`apps/api/src/routes/libraries.ts`)

| Method | Path | Notes |
|---|---|---|
| GET | `/libraries/exercises`, `/libraries/exercises/:itemId`, `/libraries/exercises/:itemId/alternatives` | Trainer reads global + own. List default 50. |
| POST | `/libraries/exercises` | Creates trainer-owned exercise. **No Idempotency-Key** on this route. |
| PUT | `/libraries/exercises/:itemId` | Trainer-owned only. Global rows immutable. **No Idempotency-Key.** |
| DELETE | `/libraries/exercises/:itemId` | Archive. **Out of MCP.** |
| GET | `/libraries/foods`, `/libraries/foods/:itemId`, `/libraries/foods/custom-logged` | |
| POST | `/libraries/foods` | Trainer-owned food, at least one serving. **No Idempotency-Key.** |
| PUT | `/libraries/foods/:itemId` | Trainer-owned only. **No Idempotency-Key.** |
| DELETE | `/libraries/foods/:itemId` | Archive. **Out of MCP.** |

**Templates** (`apps/api/src/routes/templates.ts`)

| Method | Path | Notes |
|---|---|---|
| GET | `/templates`, `/templates/:templateId` | List default 20. |
| POST | `/templates` | Idempotency-Key required. |
| POST | `/templates/from-plan-version` | Idempotency-Key required. |
| POST | `/templates/:templateId/fork` | Copy a global template into a trainer-owned one. |
| PUT | `/templates/:templateId` | `expectedRecordVersion` optimistic concurrency. Global templates → `GLOBAL_TEMPLATE_IMMUTABLE`. |
| DELETE | `/templates/:templateId` | **Out of MCP.** |

**Plans** (`apps/api/src/routes/plans.ts`)

| Method | Path | Notes |
|---|---|---|
| GET | `/plans/relationships/:relationshipId`, `.../effective` | Already MCP reads. List includes drafts. |
| POST | `/plans/relationships/:relationshipId` | Create draft. Idempotency-Key required. |
| POST | `/plans/relationships/:relationshipId/from-template` | Copy template JSON into a draft. Idempotency-Key required. Body `applyPlanTemplateRequestSchema`. |
| GET | `/plans/:planId`, `/plans/:planId/versions/:versionId`, `.../diff`, `.../consistency` | |
| PUT | `/plans/:planId/versions/:versionId` | Draft only (`canEditPlanVersion`). `expectedRecordVersion`. Conflict → `PLAN_VERSION_CONFLICT`. Published / effective / scheduled / superseded → `PLAN_VERSION_IMMUTABLE`. |
| POST | `/plans/:planId/versions` | New draft from a version. Idempotency-Key required. `asAdjustment` optional. |
| POST | `/plans/:planId/versions/:versionId/preview` | Validates content. |
| POST | `/plans/:planId/versions/:versionId/publish` | Idempotency-Key required. Body `publishPlanRequestSchema`: `expectedRecordVersion`, `mode` `immediate` \| `scheduled`, optional `effectiveFrom`, optional `dietScope`. |
| POST | `/plans/:planId/versions/:versionId/assign` | Publishes when needed and generates assignments. Treat as publish-tier. |
| POST | `/plans/:planId/versions/:versionId/consistency-acknowledgement` | Needed when publish/preview reports a consistency issue. |
| DELETE | `/plans/:planId/versions/:versionId` | **Out of MCP.** |

**Clients and onboarding** (`clients.ts`, `invitations.ts`, `onboarding.ts`, `configurations.ts`, `relationships.ts`)

| Method | Path | Notes |
|---|---|---|
| GET | `/clients` | Already an MCP read. |
| POST | `/invitations` | Idempotency-Key required. Body needs `recipientEmail`. Optional WhatsApp, display name, `sendEmail`, `expiresInDays`, `onboardingFormTemplateId`. Trainer web sends `sendEmail: true` (`AddClientForm.tsx`). If `sendEmail` is true, REST calls `sendSystemEmail` with template `invite`; a delivery failure still returns the invitation. Response includes `token` and `inviteUrl` once. Pending same email → `INVITE_PENDING`. Archived recipient → `RECIPIENT_UNAVAILABLE`. Ended prior client → `CLIENT_ENDED`. **No invite-specific REST rate limit** on this route. |
| GET | `/invitations`, `/invitations/:invitationId` | List returns `recipientEmail` and WhatsApp. MCP must strip those. |
| POST | `/invitations/:invitationId/reissue` | Revokes the prior invite and returns a new token and URL. REST does not send email on reissue. No Idempotency-Key. |
| POST | `/invitations/:invitationId/revoke` | **Out of MCP** (destructive). |
| GET | `/onboarding/relationships/:id`, `/onboarding/forms/current` | Already MCP reads. Unsubmitted answers stay hidden (D-AIMCP-17). |
| PUT | `/onboarding/relationships/:id/draft` | Trainee path. **Out of MCP.** |
| POST | `/onboarding/relationships/:id/submit` | Trainee only. **Out of MCP.** |
| POST | `/onboarding/relationships/:id/review` | Trainer. Idempotency-Key required. Outcome is only `coaching_ready`. |
| GET | `/configurations/relationships/:relationshipId` | Current configuration or null. Trainer or trainee. |
| PUT | `/configurations/relationships/:relationshipId/draft` | Trainer. Body `saveConfigurationDraftRequestSchema` (`expectedVersion`, optional goal and sections). Requires `coaching_ready` or `active` (`canEditCoachingConfiguration`) else `RELATIONSHIP_NOT_READY`. Active row cannot be overwritten (`CONFIGURATION_NOT_EDITABLE`). Version mismatch → `CONFIGURATION_VERSION_CONFLICT`. Ended → `RELATIONSHIP_ENDED`. |
| POST | `/configurations/relationships/:relationshipId/activate` | Trainer. Idempotency-Key required. Body `{ expectedVersion }`. Same ownership / writable / coaching-ready guards. Needs a saved draft (`CONFIGURATION_NOT_FOUND` if missing). Only `draft` can activate. Incomplete sections → `CONFIGURATION_INCOMPLETE` with `missingSections` goal, expectations, checkins, tracking. First activation starts the schedule today. |
| POST | `/configurations/relationships/:relationshipId/versions`, `.../copy`, `DELETE .../draft`, deprecated `POST .../configure` | **Out of MCP.** Later configuration revisions stay in FitBud for this folder. |
| POST | `/relationships/:id/end`, `/pause`, `/resume`, `/reactivate…` | **Out of MCP.** |

**Coach asks and client-facing messages** (`coach-asks.ts`, `notifications.ts`)

| Method | Path | Notes |
|---|---|---|
| GET | `/coach-asks` | Already an MCP read. |
| POST | `/coach-asks/:id/answer` | Body `answerCoachAskRequestSchema`: optional `note`, `visibleToClient` default false. Answering notifies the client (`coach_answered`). **No Idempotency-Key** on this route. Other trainer → 403 (MCP must still hide existence, D-AIMCP-15). |
| POST | `/coach-asks/:id/notes` | Trainer note on the ask, does not answer. |
| POST | `/notifications/relationships/:relationshipId/nudges` | Client-facing reminder. Body `nudgeActivityRequestSchema`. 2 per client civil day. No links in body. Ended → `RELATIONSHIP_ENDED`. |
| POST | `/coach-asks/` | Trainee creates an ask. **Out of MCP.** |

### Gaps against the V2 outcome

- Tokens store a single `read` / `read_write` switch. Settings has two radios.
- `tools/list` always returns all 21 tools, including writes a read token cannot use.
- Dispatch cannot PUT, so plan drafts, library edits and template edits cannot reuse REST.
- No MCP tools for libraries, templates, plan writes, invites, configuration activate, resolve, check-in review, coach-ask answers or nudges.
- `whoami` reports only "read only" or "read and notes".
- Consent and published legal text still promise v1 limits.
- Library and food writes, and coach-ask answer, have no REST idempotency. MCP must still be retry-safe (D-AIMCP-19 pattern, plus a content lookup).

## Capability permission matrix

Seven areas. Each area has its own access. There is no single all-or-nothing button.

| Capability id | Settings label | `off` | `read` | `draft` | `write` |
|---|---|---|---|---|---|
| `clients_activity` | Clients and activity | hidden | list, week, activity, history, check-in lists, progress, onboarding answers | — (same as read) | — (same as read) |
| `exceptions_reviews` | Exceptions and reviews | hidden | Needs You, exceptions, interventions, check-in inbox and review context, notes | private notes + acknowledge (batch) | resolve exceptions + record a check-in review |
| `libraries` | Exercises and libraries | hidden | search / get exercises and foods | — | add and edit trainer-owned exercises and foods |
| `templates` | Templates | hidden | list / get templates | create and edit trainer-owned workout and diet templates | — (same as draft) |
| `plans` | Client plans | hidden | current plan, drafts, versions | create and edit drafts from templates and libraries | publish, schedule, or assign a live plan |
| `onboarding` | Client onboarding | hidden | onboarding answers, pending invites (no email), configuration status | — | native invite email, reissue link, review to coaching-ready, save and activate coaching configuration |
| `client_messaging` | Client messages | **default** | list coach asks | — | answer a coach ask, send a nudge |

`draft` on a read-only area is stored as `read`. `write` on `templates` is stored as `draft`. The UI does not offer levels an area does not use.

### Presets (shortcuts, not the only control)

| Preset | Grants |
|---|---|
| Look only | every area `read`, `client_messaging` `read` |
| Look and notes | Look only, plus `exceptions_reviews` `draft` (v1 `read_write`) |
| Coaching drafts | Look and notes, plus `libraries` `write`, `templates` `draft`, `plans` `draft`, `onboarding` `read` |
| Full coaching | Coaching drafts, plus `exceptions_reviews` `write`, `plans` `write`, `onboarding` `write` (invite email + activate coaching). **`client_messaging` stays `off`.** |
| Custom | trainer sets each area |

Default for a new connection: **Look only**. Messaging stays off until the trainer turns it on and reads the prompt-injection warning.

### v1 mapping

| Stored today | V2 capabilities |
|---|---|
| `scopes = read` | every area `read`, `client_messaging` `read` (v1 already listed `list_coach_asks`) |
| `scopes = read_write` | Look and notes: `exceptions_reviews` `draft`, every other area `read` including `client_messaging` `read` |

Existing tokens keep working. New mints write `capabilities_json` and a derived `scopes` value so old list UI and CHECK constraints can be migrated in AI-MCP-V2-1.

## Tool catalog and token / call efficiency budget

### Catalog (38 registered names: 36 unique actions + 2 v1 aliases)

Always listed (1): `whoami` — now returns the granted capability map, not a two-value scope.

**Clients and activity** (`clients_activity` ≥ read) — 8 tools

| Tool | Calls REST | Default page |
|---|---|---|
| `list_clients` | `GET /clients` | 20 |
| `get_client_workspace` | `GET /workspaces/relationships/:id` | — |
| `get_client_week` | `GET /workspaces/relationships/:id/week` | — |
| `list_client_activity` | `GET /workspaces/relationships/:id/activity` | 15 |
| `list_activity_feed` | `GET /activity/feed` | 20 |
| `list_client_history` | `GET /history/relationships/:id` | 20 |
| `get_client_progress` | `GET /progress/relationships/:id` (+ metrics) | — |
| `get_client_responsiveness` | `GET /notifications/relationships/:id/responsiveness` | — |

Check-in lists used while reviewing sit with exceptions. `list_client_checkins` stays available under `clients_activity` read so a Look-only connection can still see check-in status.

**Exceptions and reviews** — 7 read + 4 write

| Tool | Level | REST |
|---|---|---|
| `list_needs_you` | read | `GET /exceptions/attention` |
| `list_client_exceptions` | read | `GET /exceptions/relationships/:id` |
| `list_client_interventions` | read | `GET .../interventions` |
| `list_checkin_inbox` | read | `GET /checkins/inbox` |
| `list_client_checkins` | read | `GET /checkins/relationships/:id` |
| `get_checkin_review_context` | read | `GET /checkins/:id/review-context` |
| `list_client_notes` | read | `GET .../notes` |
| `create_private_note` | draft | `POST .../notes` |
| `acknowledge_exceptions` | draft | `POST /exceptions/:id/acknowledge` (1–20 ids, one call) |
| `resolve_exceptions` | write | acknowledge-if-needed then `POST .../resolve`, or `POST /exceptions/bulk/resolve` for compatible types |
| `review_checkin` | write | `POST /checkins/:id/review` |

`acknowledge_exception` (singular, v1) remains as an alias of a one-id `acknowledge_exceptions` so existing AI apps do not break.

**Libraries** — 2

| Tool | Level | REST |
|---|---|---|
| `search_library` | read | `GET /libraries/exercises` and/or `GET /libraries/foods` in one tool (`kind`) |
| `upsert_library_items` | write | POST or PUT exercises/foods, 1–10 items |

**Templates** — 2

| Tool | Level | REST |
|---|---|---|
| `get_templates` | read | `GET /templates` or `GET /templates/:id` when `templateId` is set. `detail=summary` default. |
| `save_template` | draft | create / fork / from-plan-version / PUT with edit ops. One tool. |

**Client plans** — 4

| Tool | Level | REST |
|---|---|---|
| `get_client_plan` | read | list + effective + optional draft/version. Replaces a chatty get-plan / get-version pair. `get_active_plans` remains as an alias. |
| `draft_client_plan` | draft | from-template or blank create, optional edit ops in the same call |
| `edit_plan_draft` | draft | load draft, apply ≤20 ops, PUT with `expectedRecordVersion` |
| `publish_client_plan` | write | preview, then publish or assign. Requires `confirm: true`. |

**Onboarding** — 5

| Tool | Level | REST |
|---|---|---|
| `get_onboarding_summary` | read | already exists; may add compact configuration status from `GET /configurations/relationships/:id` |
| `list_invitations` | read | `GET /invitations`, emails and phones stripped |
| `invite_client` | write | `POST /invitations` with native `sendEmail: true`, or reissue. Returns `inviteUrl`. |
| `review_onboarding` | write | `POST /onboarding/relationships/:id/review` |
| `activate_client_coaching` | write | optional `PUT .../configurations/.../draft`, then `POST .../activate` |

`get_onboarding_summary` is also a clients_activity read. List it once, grant it when **either** `clients_activity` or `onboarding` is at least `read`.

**Client messaging** — 3

| Tool | Level | REST |
|---|---|---|
| `list_coach_asks` | read | already exists |
| `answer_coach_ask` | write | `POST /coach-asks/:id/answer` |
| `send_client_nudge` | write | `POST /notifications/relationships/:id/nudges` |

**Count by capability (tools that appear when that area is granted):**

| Capability | Tools listed at max grant |
|---|---|
| always | 1 (`whoami`) |
| `clients_activity` | 8 + `get_onboarding_summary` |
| `exceptions_reviews` | 11 (7 read + 4 write) |
| `libraries` | 2 |
| `templates` | 2 |
| `plans` | 4 |
| `onboarding` | 5 |
| `client_messaging` | 3 |
| **Catalog total** | **36** unique actions, plus aliases `acknowledge_exception` and `get_active_plans` (38 registered names) |

A Look-only token lists about 22 tools (v1 reads + library/template/plan/invite reads). A Full-coaching token without messaging lists about 33. A v1-style unfiltered 38-name list is what we refuse to send.

### Common workflows (target calls)

| Trainer prompt | Target | Tools |
|---|---|---|
| Who needs me this morning? | 1 | `list_needs_you` |
| How did Priya's week go? | 2 | `list_clients` (search) → `get_client_week` |
| Add exercise X, update template Y, assign as draft to Z and tweak Tuesday | **3** | `upsert_library_items` → `save_template` → `draft_client_plan` (from template + Tuesday ops) |
| Same job with chatty REST-shaped tools | 8–12 | search, create, get template, put template, list clients, from-template, get draft, put draft, … |
| Resolve Monday's missed meals for one client | 1–2 | `list_client_exceptions` → `resolve_exceptions` |
| Invite a new client (native email, same as the app) | 1 | `invite_client` with `confirm: true` |
| After they submit, mark coaching-ready and activate setup | 2 | `review_onboarding` → `activate_client_coaching` |
| Publish the draft I just edited | 1 | `publish_client_plan` with `confirm: true` |

`list_clients` can be skipped when the trainer already named a `relationshipId` from an earlier turn.

### Schema-token savings from dynamic filtering

`tools/list` is sent on every new AI session and often cached per turn by the client. Each extra tool is name + description + JSON schema.

Planning estimate (order of magnitude, not a measured capture):

| Catalog sent | Tools | Est. schema tokens |
|---|---|---|
| v1 today, unfiltered | 21 | ~6,000–8,000 |
| V2 if unfiltered | 38 | ~12,000–16,000 |
| Look only, filtered | ~22 | ~6,000–8,000 |
| Notes only, filtered | ~24 | ~7,000–9,000 |
| Plans draft, no messaging | ~28 | ~9,000–11,000 |

A trainer who only wants morning Needs You never pays for publish, invite or nudge schemas. Implementers must add a test that a Look-only token's `tools/list` omits every write tool, and a messaging-off token omits `answer_coach_ask` and `send_client_nudge`.

Compact responses: return ids, status, and a short diff/summary. Do not echo full plan JSON unless `detail=full`. Default `detail=summary`. Keep v1 PII allowlists.

### D1 and request cost (still $0 extra)

v1 REPORT: a tool call writes 5–6 D1 rows counting indexes; 20 trainers × 100 calls/day ≈ 60,000 calls and 0.33 million rows/month, under 1% of the 50 million included D1 rows.

V2 writes add domain rows (library item, plan version, invitation). A composite write still writes **one** audit row. Bound batches so one call stays inside ordinary D1 limits:

- library upsert ≤ 10 items
- acknowledge / resolve ≤ 20 ids (REST bulk allows 50; MCP stays lower)
- plan/template edit ops ≤ 20
- request body stays **64 KB** (D-AIMCP-23). Edit ops, not full plan JSON, are how a Tuesday tweak fits.

Even if write calls double row cost, 20 trainers × 100 calls/day stays far below paid D1 overage. No new Cloudflare product.

## Security, DPDP, prompt injection

Keep every v1 safeguard: ownership re-check (D-AIMCP-15), PII allowlists and masking (D-AIMCP-7, 16), hide unsubmitted answers (D-AIMCP-17), client text is data (D-AIMCP-18), derived idempotency (D-AIMCP-19), uncached flag (D-AIMCP-20), 365-day scrubbed audit (D-AIMCP-21), 64 KB and no JSON-RPC batches (D-AIMCP-23), `RELATIONSHIP_ENDED`, `trainer_mcp` kill switch.

V2 additions:

- Capability check **before** the tool runs. A hidden tool called by name still returns a static refusal and audit `denied`.
- Write-tier tools (`plans` write, `onboarding` write, `client_messaging` write, `exceptions_reviews` write, library writes, template drafts, plan drafts) also require `trainer_mcp_writes`. Default **off**.
- High-impact tools require `confirm: true` after the model has shown the trainer the exact action: `publish_client_plan`, `invite_client`, `activate_client_coaching`, `answer_coach_ask`, `send_client_nudge`, `resolve_exceptions`, `review_onboarding`.
- MCP invite creates and reissues are capped at **10 per trainer per hour**, tighter than REST (which has no invite-specific limit) and far tighter than the general MCP 300/trainer/minute. Idempotency is per normalized email + UTC day so a retry never double-sends the invite email.
- Draft-first for plans: `plans` `draft` cannot publish. Live plans stay immutable; editing live means a new draft version (`POST /plans/:planId/versions`).
- `client_messaging` defaults **off**. Settings shows a prompt-injection callout: client questions and meal names can try to steer the model; a send grant lets a steered model reach the client.
- Invite results never include email, WhatsApp, or the raw invitation `token`. The trainer already typed the email. Native send uses the same REST email path as the app. `inviteUrl` may still be returned so the trainer can share it if mail fails.
- Audit still stores tool name, trainer, relationship, outcome. Never invite emails, note bodies, plan JSON, or nudge text.
- Published privacy §7.3 and trainer terms §4.11 must be updated **before** `trainer_mcp_writes` is turned on (AI-MCP-V2-12). Lawyer review before production writes.

## Product scope

**In**

- Per-capability grants and presets in Settings, including edit of a live connection's grants.
- Dynamic `tools/list`.
- Composite tools listed above.
- Coaching-configuration draft save and activation after onboarding review.
- Native invite email, matching the trainer-web Add client form.
- Legal and consent copy for the new actions, in the same task sequence as `trainer_mcp_writes` (V2-1 adds the flag off; V2-12 updates published docs).

**Out**

- Destructive deletes and archives (library, template, plan version, notes).
- Ending, pausing, or reactivating a client.
- Account purge, billing, payments, subscriptions.
- WhatsApp send, auto-send, auto-resolve.
- Trainee MCP. OAuth (AI-MCP-10). (Mobile UI: built later, D-MFX1-33.)
- Subscription setup. Later configuration revisions (`POST .../versions`, copy, discard draft).
- Changing `PRIORITY.md`.
- Workers AI.

## Tasks and order

One task, one PR, off the latest `main`. Sonnet. Re-check the gap list on latest `main` before building.

| Task | Title | Lane | Size | Depends on |
|---|---|---|---|---|
| [AI-MCP-V2-1](AI-MCP-V2-1.md) | D1 capabilities column, contracts, v1 mapping, write-tier flag | api | S | — |
| [AI-MCP-V2-2](AI-MCP-V2-2.md) | Token mint / list / patch with capability grants | api | M | V2-1 |
| [AI-MCP-V2-3](AI-MCP-V2-3.md) | Settings: presets and per-area access | web | M | V2-2 |
| [AI-MCP-V2-4](AI-MCP-V2-4.md) | Filter `tools/list`, enforce grants, dispatch PUT | api | M | V2-2 |
| [AI-MCP-V2-5](AI-MCP-V2-5.md) | Compact reads: libraries, templates, plan drafts, invitations | api | M | V2-4 |
| [AI-MCP-V2-6](AI-MCP-V2-6.md) | Write tools: library upsert and template save | api | M | V2-5 |
| [AI-MCP-V2-7](AI-MCP-V2-7.md) | Write tools: draft and edit client plans | api | M | V2-6 |
| [AI-MCP-V2-8](AI-MCP-V2-8.md) | Write tools: publish / assign a plan | api | M | V2-7 |
| [AI-MCP-V2-9](AI-MCP-V2-9.md) | Write tools: resolve exceptions and review check-ins | api | M | V2-4 |
| [AI-MCP-V2-10](AI-MCP-V2-10.md) | Write tools: native invite, reissue, review, activate coaching | api | M | V2-5 |
| [AI-MCP-V2-11](AI-MCP-V2-11.md) | Write tools: answer coach asks and send nudges | api | M | V2-4 |
| [AI-MCP-V2-12](AI-MCP-V2-12.md) | Consent, published legal docs, and `trainer_mcp_writes` readiness | docs + web | S | V2-3, V2-8, V2-10, V2-11 |

On Claude Pro, one implementer at a time. V2-9, V2-10 and V2-11 touch different tool modules and may run as a `∥` pair only if PRIORITY later allows it. This folder is not on PRIORITY.

V2-1 adds `trainer_mcp_writes` default off. V2-5 to V2-11 must not turn it on. V2-12 lands the published legal and consent copy in this same folder. Firoz turns flags on only after V2-12 and lawyer review (D-AIMCPV2-27).

## Secrets and manual steps (Firoz)

No new Worker secret.

1. Apply the V2-1 migration on staging, then production, after that PR merges.
2. Rollout order: merge **V2-12** (published legal + consent) → lawyer review → turn `trainer_mcp_writes` on in staging, then production. Leave the flag off until then. Agents never turn it on.
3. Staging then production deploys for API and trainer web.
4. Do not turn writes on in production from an agent session.

## How an agent picks up a task

1. Read `AGENTS.md`, this README, [DECISIONS.md](DECISIONS.md), and the one task file.
2. Re-check the task's gap list on latest `main`. Drop anything already done.
3. Stay inside `files_owned`. One branch, one PR. No remote or deploy commands. No secrets in the repo.
4. Run `pnpm build:packages`, then `pnpm lint && pnpm typecheck && pnpm test`.

## Out of scope for the whole folder

- Application work on the January MVP queue.
- Workers AI summaries or plan generation. The trainer's model drafts; FitBud stores what the trainer confirms.
- Production deploys, EAS builds, `device.yml`.
- Trainee-facing AI.
- AI-MCP-10 OAuth.
