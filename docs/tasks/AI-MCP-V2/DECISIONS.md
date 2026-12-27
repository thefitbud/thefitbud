# AI-MCP-V2 decisions

Recorded by the planning agent on 27 Dec 2026 against `main` at `ec1dec11`. Specs cite the ID; they do not copy the text. Where a task file and this file disagree, this file wins. v1 decisions in [AI-MCP/DECISIONS.md](../AI-MCP/DECISIONS.md) stay in force unless a row below names the change.

- **D-AIMCPV2-1** (planning agent, 27 Dec 2026): V2 keeps the v1 host and auth. Stateless `/mcp` on the existing `fitbud-api` Worker, PAT bearer, no Durable Object, no KV, no Workers AI, no new secret (D-AIMCP-1, D-AIMCP-2, D-AIMCP-13). OAuth stays AI-MCP-10.

- **D-AIMCPV2-2** (planning agent, 27 Dec 2026; replaces the two-value scope in D-AIMCP-6 for new tokens): each token stores a capability map. Areas: `clients_activity`, `exceptions_reviews`, `libraries`, `templates`, `plans`, `onboarding`, `client_messaging`. Levels: `off` \| `read` \| `draft` \| `write`. Areas that have no draft or write use the nearest lower level. There is no single all-or-nothing control. Settings offers presets **and** per-area controls.

- **D-AIMCPV2-3** (planning agent, 27 Dec 2026): persist the map in `trainer_mcp_tokens.capabilities_json` (TEXT JSON). Keep `scopes` as a derived v1 value: `read_write` when any area is `draft` or `write`, else `read`. Existing rows with a null map are interpreted by the v1 mapping in the README. The CHECK on `scopes` stays until a later cleanup. Migration takes the next free number from `_journal.json` (planning-time next: `0048`). Never edit `0046` or `0047`.

- **D-AIMCPV2-4** (planning agent, 27 Dec 2026; replaces the list-all-writes part of D-AIMCP-30): `tools/list` returns only tools the token's grants allow, plus `whoami`. A write tool the token cannot use is omitted. Calling a hidden or under-granted tool by name still refuses with a static sentence and audit `denied`. This is the token-cost control: unused schemas never reach the trainer's model.

- **D-AIMCPV2-5** (planning agent, 27 Dec 2026): trainers may change a live connection's name and capability map without minting a new token (`PATCH /mcp-tokens/:tokenId`). The secret is not rotated. Raising a grant that can reach a client (`plans` write, `onboarding` write, `client_messaging` write) requires the same confirm copy as mint. Max 5 live tokens stays.

- **D-AIMCPV2-6** (planning agent, 27 Dec 2026): add flag `trainer_mcp_writes`, default **off**. `trainer_mcp` remains the master switch. When writes are off, write-tier tools are omitted from `tools/list` and refused if called. Read tools keep working. Firoz turns writes on only after AI-MCP-V2-12 legal copy is published.

- **D-AIMCPV2-7** (planning agent, 27 Dec 2026): tools stay intent-level. Do not add one MCP tool per REST route. Composite tools may dispatch several allow-listed REST calls inside one MCP call. Bounded batches: library upsert ≤ 10, acknowledge/resolve ≤ 20, plan or template edit ops ≤ 20. Request body stays 64 KB. Plan and template edits send ops; the server loads current content and PUTs with `expectedRecordVersion`.

- **D-AIMCPV2-8** (planning agent, 27 Dec 2026): `client_messaging` defaults to `off` on every new token, including Full coaching. Read of coach asks is a separate `read` grant. Send (`answer_coach_ask`, `send_client_nudge`) needs `write`, `confirm: true`, and a Settings warning that client text can try to steer the model (D-AIMCP-18). WhatsApp stays out. FitBud still never auto-sends.

- **D-AIMCPV2-9** (planning agent, 27 Dec 2026; supersedes D-AIMCP-5 for tokens granted `plans` write): published plan versions stay immutable. Editing a live plan creates a new draft (`POST /plans/:planId/versions`), then `edit_plan_draft`, then `publish_client_plan`. Publish and assign need `plans` `write` and `confirm: true`. `plans` `draft` cannot publish. Workout and diet **generation by FitBud** stays out; the trainer's model may propose ops the trainer confirms.

- **D-AIMCPV2-10** (planning agent, 27 Dec 2026; supersedes the resolve ban in D-AIMCP-6 for tokens granted `exceptions_reviews` write): only the trainer resolves. MCP may resolve when the trainer asked and `confirm: true`. Single-item REST resolve still requires `acknowledged` (`canResolveException`); the tool may acknowledge then resolve in the same call when the trainer asked to resolve. Compatible missed-workout / missed-meal / missed-log ids may use `POST /exceptions/bulk/resolve`. MCP does not expose undo. No auto-resolve.

- **D-AIMCPV2-11** (planning agent, 27 Dec 2026): out of MCP for every grant: library/template/plan/note deletes and archives, invitation revoke, relationship end/pause/resume/reactivate, account purge, payments, subscriptions, trainee onboarding submit, sharing a note with `visibility: client` except through `answer_coach_ask` when `visibleToClient` is true and messaging write is granted.

- **D-AIMCPV2-12** (planning agent, 27 Dec 2026): `exceptions_reviews` write includes `review_checkin` (`POST /checkins/:checkinId/review`). `onboarding` write includes `review_onboarding` (`POST /onboarding/relationships/:id/review`, outcome `coaching_ready` only). Both need `confirm: true`.

- **D-AIMCPV2-13** (planning agent, 27 Dec 2026): coaching configuration draft/activate (`/configurations/relationships/:id…`) and subscription setup stay **out** of this folder. After onboarding review the trainer finishes setup in FitBud. Revisit only if Firoz asks.

- **D-AIMCPV2-14** (planning agent, 27 Dec 2026): `invite_client` calls `POST /invitations`. Default `sendEmail` is false. The result returns `invitationId`, display name, expiry and `inviteUrl`. It never returns `recipientEmail`, WhatsApp, or the raw invitation `token`. Reissue is allowed. Revoke is not. The trainer-typed email may appear in the tool **arguments**; audit must not store it.

- **D-AIMCPV2-15** (planning agent, 27 Dec 2026): dispatch (`apps/api/src/mcp/dispatch.ts`) gains PUT for allow-listed draft edits. PATCH and DELETE stay closed. Each new REST path is added to the allow-list in the task that first needs it. Tools still do not HTTP-loop (D-AIMCP-14).

- **D-AIMCPV2-16** (planning agent, 27 Dec 2026): REST routes with no Idempotency-Key (`POST/PUT` library exercises and foods, `POST /coach-asks/:id/answer`) still get MCP retry safety: derive a key as in D-AIMCP-19, and before insert look up a trainer-owned row that already matches the same content. A repeat returns the existing id and says nothing new was added.

- **D-AIMCPV2-17** (planning agent, 27 Dec 2026): default page sizes drop where v1 used 20–30: activity 15, feeds and history 20, library search 15, templates 15, invitations 15. `detail` defaults to `summary`. `fields` may trim a payload further. Dates stay civil ("Wed 21 Oct") in prose fields.

- **D-AIMCPV2-18** (planning agent, 27 Dec 2026): keep v1 tool names that AI apps may already call. Add aliases `acknowledge_exception` → one-id `acknowledge_exceptions` and `get_active_plans` → `get_client_plan`. New connections still see the aliases when the matching grant is on, so old prompts keep working.

- **D-AIMCPV2-19** (planning agent, 27 Dec 2026): high-impact tools require `confirm: true`: `publish_client_plan`, `invite_client`, `review_onboarding`, `resolve_exceptions`, `review_checkin`, `answer_coach_ask`, `send_client_nudge`. Missing confirm returns a static sentence and writes nothing. Server instructions tell the model to show the trainer the exact action first.

- **D-AIMCPV2-20** (planning agent, 27 Dec 2026): consent text version must change when V2 write copy lands (D-AIMCP-24). Privacy §5 / §7.3, trainer terms §4.11, trainee terms §4.3 and the health disclaimer must describe the new actions before `trainer_mcp_writes` is turned on. Lawyer review before production writes. This is not legal advice.

- **D-AIMCPV2-21** (planning agent, 27 Dec 2026): this folder is Post-MVP. Do not add rows to `docs/tasks/PRIORITY.md`.

- **D-AIMCPV2-22** (planning agent, 27 Dec 2026): new connection default preset is **Look only**. `whoami` returns the capability map in product words, not raw enum dumps as the only text.

- **D-AIMCPV2-23** (planning agent, 27 Dec 2026): `get_onboarding_summary` is listed when `clients_activity` or `onboarding` is at least `read`. `list_coach_asks` is listed only when `client_messaging` is at least `read`. A v1 `read` token still sees `list_coach_asks` through the v1 mapping.
