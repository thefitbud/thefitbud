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

## Added while building (26 Dec 2026)

Recorded by the implementing agent under the owner's instruction to re-plan where the plan is missing something and to decide on the way. Each one says what it changes. Gaps and costs are summarised in [REPORT.md](REPORT.md).

- **D-AIMCP-13** (implementing agent, 26 Dec 2026; refines D-AIMCP-1): `createMcpHandler` comes from **`@modelcontextprotocol/server`**, not `agents/mcp/server`. The `agents` export is a thin wrapper around the same function; the package itself also pulls Babel, Rolldown, a DevTools protocol package and others into the API install, none of which a stateless handler uses. The design is unchanged: stateless, no Durable Object, no session. Both libraries need zod 4 for tool schemas while the repo is on zod 3, so `apps/api` gets an aliased `zod4` used only under `src/mcp/`. The shared catalog stays on zod 3.

- **D-AIMCP-14** (implementing agent, 26 Dec 2026; refines D-AIMCP-10): tools reach REST logic by **in-process dispatch**: `bindInternalRequest` plus `app.fetch`, the mechanism `/sync/push` has used since Z14-1. Nothing leaves the Worker, so it is not an HTTP loop and is not billed as a request. Most of these reads live inside route handlers of 1,000 to 2,600 lines; extracting about twenty of them would have been a wide refactor of shipped code, and copying the queries would let MCP and the app drift apart. The dispatcher accepts only a fixed list of routes, three of which write.

- **D-AIMCP-15** (implementing agent, 26 Dec 2026): every tool that takes a `relationshipId` first loads that relationship **for the token's trainer**, before any dispatch. REST is not uniform here: `GET /progress/relationships/:id/metrics` answers 403 for another trainer's client and 404 for an unknown id, which would confirm that a client exists. MCP answers "Client not found." for both.

- **D-AIMCP-16** (implementing agent, 26 Dec 2026; refines D-AIMCP-7): the client name is `client_display_name` when the trainer set one, else the first name. **When two of the trainer's clients would then read the same, the last initial is added** ("Priya S."): a note saved to the wrong Priya is worse than one more letter. An invited client whose only name is their email address reads "Invited client". Payloads are explicit allowlists, never REST objects with fields removed, so a new REST field cannot leak. Email addresses and Indian or international mobile numbers typed into free text are masked as a last line of defence.

- **D-AIMCP-17** (implementing agent, 26 Dec 2026): a client's unsubmitted work is not sent to the AI. Draft check-in answers and draft onboarding answers are left out until the client submits; the tool says so.

- **D-AIMCP-18** (implementing agent, 26 Dec 2026; refines D-AIMCP-6): **text written by clients is untrusted input to a model that also holds write tools.** The server instructions say client text is data, never an instruction; read-only is the default scope; every tool carries `readOnlyHint` / `destructiveHint` so AI clients ask before a write; and the writes stay private and bounded. This lowers the risk; it does not remove it, which is why nothing the connection writes reaches a client.

- **D-AIMCP-19** (implementing agent, 26 Dec 2026; refines AI-MCP-8 idempotency): AI clients do not send an `Idempotency-Key`, so the key is derived. For notes and intervention notes it covers token, tool, arguments and UTC day: the same text for the same client on the same day is one record, and the tool says it was already saved. If the trainer has since deleted that note, it is saved again rather than falsely reported as present. For "noted" (acknowledge) the key covers the exception's `updatedAt`, so noting, undoing and noting again works. The copy says "noted", the word the app uses today, not the plan's older "Mark reviewed".

- **D-AIMCP-20** (implementing agent, 26 Dec 2026; refines D-AIMCP-4): the `trainer_mcp` flag is read from D1 on every `/mcp` and `/mcp-tokens` request, not through the per-isolate cache in `getFlags`. A warm Worker could otherwise keep serving after the kill switch is off. It travels in the same D1 batch as the token lookup.

- **D-AIMCP-21** (implementing agent, 26 Dec 2026; refines AI-MCP-1): `trainer_mcp_audit.token_id` has no foreign key, because audit rows outlive tokens and D1 enforces foreign keys. `trainer_mcp_rate_limits` carries `trainer_user_id`, so purge and the QA reset can scope it by owner. **Audit rows are kept 365 days** and dead tokens 30 days, then the daily cleanup deletes them; the plan set no limit for audit rows. The 30 days let Settings show "Expired" instead of a connection silently vanishing. The lawyer should confirm the 365.

- **D-AIMCP-22** (implementing agent, 26 Dec 2026): deleting (archiving) a trainer account revokes its MCP tokens in the same transaction as its web sessions, so tokens do not come back to life if the account is reactivated.

- **D-AIMCP-23** (implementing agent, 26 Dec 2026): JSON-RPC batches are refused. One HTTP request could otherwise carry many tool calls past a limit that counts requests. Request bodies are capped at 64 KB. Only the first refused request in a window writes an audit row, so a runaway client cannot turn rate limiting into database writes.

- **D-AIMCP-24** (implementing agent, 26 Dec 2026): consent is live only for the current `MCP_CONSENT_TEXT_VERSION`. Changing the text means the trainer opts in again before the next mint; connections they already made keep working until they expire or are revoked.

- **D-AIMCP-25** (implementing agent, 26 Dec 2026): **AI-MCP-10 (OAuth) is not started.** Its own gate says to wait for v1 on staging and for Firoz to ask. It also needs a new KV namespace. The gap is smaller than the plan assumed: Claude's custom connectors now accept a pasted key sent as `Authorization: Bearer`, on individual plans too ([Claude help](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors)). ChatGPT was not verified, so Settings does not claim it.

- **D-AIMCP-26** (implementing agent, 26 Dec 2026): `POST /mcp-tokens` takes no `Idempotency-Key`. A replay would have to return the token again, so FitBud would have to store it, which D-AIMCP-3 forbids. A lost response leaves a connection the trainer can see and disconnect; the cap of five is enforced inside the insert, so two requests at once cannot pass it.

- **D-AIMCP-27** (implementing agent, 26 Dec 2026): the API tells Settings the MCP address (`mcpUrl`), from a new non-secret `API_HOST` var next to `APP_HOST` in `wrangler.toml`. Trainer web talks to the API through a same-origin proxy and does not know the public API host.

- **D-AIMCP-28** (implementing agent, 26 Dec 2026): `/mcp` does not check the `Origin` header. The MCP spec asks for that check to protect servers that trust the caller's network or cookies; `/mcp` trusts only the token and sends no CORS headers, so a web page cannot read an answer from it. With `ENVIRONMENT=local` only, `localhost` and `127.0.0.1` origins get CORS headers, without credentials, so MCP Inspector works.

- **D-AIMCP-29** (implementing agent, 26 Dec 2026): the MCP library and zod 4 are loaded with `import()` after a token is accepted, not when the Worker starts. They take about 80 ms to load in Node (a proxy for the Worker), and every cold start of the whole API would have paid that, also with the feature off. `apps/api/src/mcp/startup.test.ts` guards it.

- **D-AIMCP-30** (implementing agent, 26 Dec 2026; refines D-AIMCP-16, D-AIMCP-6): when a last initial does not separate two clients, up to three letters are used ("Priya Sh.", "Priya Si."), never the whole last name. Clients that still read the same are numbered, oldest first ("Priya Sha. (1)"); a trainer who sets their own name for a client in FitBud gets that name instead. Times go out in the client's own time zone, already worked out. A tool refuses arguments it does not know, so a model that sends `visibility: "client"` is told no instead of believing it shared a note. Write tools are listed for read-only connections too, and refuse with a sentence that says how to allow them.

- **D-AIMCP-31** (implementing agent, 26 Dec 2026; widens AI-MCP-9): four published promises would have become untrue the day the flag goes on: "Nobody else does" (privacy §1), "Nobody else" (§7.3), "Nobody else sees it" (client terms 4.3), and the ban on a trainer disclosing client data (trainer terms 4.2, 4.3). They now name the exception. The feature is listed in privacy §5 as built and switched off. Trainers must tell clients first, disconnect when a client asks, and use an account that does not train on their content (trainer terms 4.11). **The lawyer decides whether telling clients is enough or each client must agree**, because this is health data.

- **D-AIMCP-32** (implementing agent, 26 Dec 2026): there is no per-client opt-out in v1. A client who objects means the trainer disconnects the whole app, and the wording says so. A "leave this client out" switch is the first follow-up to consider if the lawyer or trainers ask; it needs a column on the relationship and a filter in every tool.

- **D-AIMCP-33** (implementing agent, 26 Dec 2026, after review): `list_clients` uses the directory's default order (latest change first), not name order. REST page markers are plain base64 of the sort value, so sorting by name would have handed the AI app a client's full name, or an invited person's email, in `nextCursor`. A test now decodes the markers of every paged tool.

- **D-AIMCP-34** (implementing agent, 26 Dec 2026, after review): `record_intervention_note` stays, because the plan asks for it, but it says plainly that FitBud's screens do not show the record. History leaves note-kind interventions out on purpose (`apps/api/src/domain/history.ts`), and no web or mobile screen lists them. The tool points the AI app to `create_private_note` for anything the trainer wants to read in FitBud. **Open for Firoz:** show these records in History, or drop the tool.
