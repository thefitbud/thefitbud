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

- **D-AIMCPV2-12** (planning agent, 27 Dec 2026; widened by D-AIMCPV2-24): `exceptions_reviews` write includes `review_checkin` (`POST /checkins/:checkinId/review`). `onboarding` write includes `review_onboarding` (`POST /onboarding/relationships/:id/review`, outcome `coaching_ready` only). Both need `confirm: true`.

- **D-AIMCPV2-13** (planning agent, 27 Dec 2026; **superseded by D-AIMCPV2-24**): originally left coaching-configuration activate out. Subscription setup stays out.

- **D-AIMCPV2-14** (planning agent, 27 Dec 2026; **superseded by D-AIMCPV2-26**): originally defaulted `sendEmail` to false.

- **D-AIMCPV2-15** (planning agent, 27 Dec 2026): dispatch (`apps/api/src/mcp/dispatch.ts`) gains PUT for allow-listed draft edits. PATCH and DELETE stay closed. Each new REST path is added to the allow-list in the task that first needs it. Tools still do not HTTP-loop (D-AIMCP-14).

- **D-AIMCPV2-16** (planning agent, 27 Dec 2026): REST routes with no Idempotency-Key (`POST/PUT` library exercises and foods, `POST /coach-asks/:id/answer`) still get MCP retry safety: derive a key as in D-AIMCP-19, and before insert look up a trainer-owned row that already matches the same content. A repeat returns the existing id and says nothing new was added.

- **D-AIMCPV2-17** (planning agent, 27 Dec 2026): default page sizes drop where v1 used 20–30: activity 15, feeds and history 20, library search 15, templates 15, invitations 15. `detail` defaults to `summary`. `fields` may trim a payload further. Dates stay civil ("Wed 21 Oct") in prose fields.

- **D-AIMCPV2-18** (planning agent, 27 Dec 2026): keep v1 tool names that AI apps may already call. Add aliases `acknowledge_exception` → one-id `acknowledge_exceptions` and `get_active_plans` → `get_client_plan`. New connections still see the aliases when the matching grant is on, so old prompts keep working.

- **D-AIMCPV2-19** (planning agent, 27 Dec 2026; widened by D-AIMCPV2-24): high-impact tools require `confirm: true`: `publish_client_plan`, `invite_client`, `review_onboarding`, `activate_client_coaching`, `resolve_exceptions`, `review_checkin`, `answer_coach_ask`, `send_client_nudge`. Missing confirm returns a static sentence and writes nothing. Server instructions tell the model to show the trainer the exact action first.

- **D-AIMCPV2-20** (planning agent, 27 Dec 2026; confirmed by D-AIMCPV2-27): consent text version must change when V2 write copy lands (D-AIMCP-24). Privacy §5 / §7.3, trainer terms §4.11, trainee terms §4.3 and the health disclaimer must describe the new actions before `trainer_mcp_writes` is turned on. Lawyer review before production writes. This is not legal advice.

- **D-AIMCPV2-21** (planning agent, 27 Dec 2026): this folder is Post-MVP. Do not add rows to `docs/tasks/PRIORITY.md`.

- **D-AIMCPV2-22** (planning agent, 27 Dec 2026): new connection default preset is **Look only**. `whoami` returns the capability map in product words, not raw enum dumps as the only text.

- **D-AIMCPV2-23** (planning agent, 27 Dec 2026): `get_onboarding_summary` is listed when `clients_activity` or `onboarding` is at least `read`. `list_coach_asks` is listed only when `client_messaging` is at least `read`. A v1 `read` token still sees `list_coach_asks` through the v1 mapping.

## Confirmed by Firoz (27 Dec 2026, PR #736)

- **D-AIMCPV2-24** (Firoz, 27 Dec 2026; supersedes D-AIMCPV2-13): **coaching-configuration activation is in MCP** under `onboarding` `write`, so the path from invite to active coaching can run through the trainer's AI and in-app AI can wait. Strategic reason: postpone FitBud-hosted AI features. Live REST on `main` at `d9210825`: `GET /configurations/relationships/:relationshipId`; `PUT /configurations/relationships/:relationshipId/draft` (`saveConfigurationDraftRequestSchema`, `expectedVersion`); `POST /configurations/relationships/:relationshipId/activate` (Idempotency-Key, `activateConfigurationRequestSchema.expectedVersion`). Guards: trainer ownership (`loadRelationshipForTrainer`, missing and forbidden both 404); `requireWritableRelationship`; `canEditCoachingConfiguration` only when status is `coaching_ready` or `active` else `RELATIONSHIP_NOT_READY`; draft save refuses an active row (`CONFIGURATION_NOT_EDITABLE`); activate requires a draft (`canActivateConfiguration`), matching `expectedVersion`, and complete sections goal / expectations / check-ins / tracking (`CONFIGURATION_INCOMPLETE`, D17). Keep the catalog lean: one composite tool `activate_client_coaching` may save the draft then activate. `get_onboarding_summary` may include a compact configuration status. `POST .../versions`, `POST .../copy`, `DELETE .../draft`, and deprecated `POST .../configure` stay out. Subscription setup stays out. `confirm: true` required.

- **D-AIMCPV2-25** (Firoz, 27 Dec 2026; confirms D-AIMCPV2-8): **`client_messaging` stays default `off`**. Coach-ask answers and nudges stay under Client messages. Look only, Look and notes, Coaching drafts, and Full coaching do not grant send.

- **D-AIMCPV2-26** (Firoz, 27 Dec 2026; supersedes D-AIMCPV2-14): **full native invite flow**. `invite_client` calls `POST /invitations` with `sendEmail: true` by default, matching trainer web `AddClientForm` (`apps/trainer-web/src/components/invite/AddClientForm.tsx`). Do not force `sendEmail: false`. The trainer may pass `sendEmail: false` only when they ask to share the link themselves. Guards: grant is `onboarding` `write`, which is off in Look only, Look and notes, and Coaching drafts; `confirm: true`; MCP invite bucket **10 creates+reissues per trainer per hour** (REST `POST /invitations` has no invite-specific rate limit today; this is tighter than the general MCP 300/trainer/minute); derived idempotency key covers token + tool + normalized email + UTC day so a retry does not create a second invitation or send a second email; audit stores tool name, trainer, invitation or relationship id, outcome — never the raw email or WhatsApp. Result still strips email, WhatsApp, and the raw invitation `token`; `inviteUrl` may be returned. Reissue (`POST /invitations/:invitationId/reissue`) matches REST: new link, REST itself does not send email. Revoke stays out. `INVITE_PENDING`, `RECIPIENT_UNAVAILABLE`, and `CLIENT_ENDED` stay as REST returns them, mapped to static MCP sentences that do not echo the email.

- **D-AIMCPV2-27** (Firoz, 27 Dec 2026; confirms D-AIMCPV2-6 and D-AIMCPV2-20): legal copy and `trainer_mcp_writes` readiness ship **in this same AI-MCP-V2 sequence**, not as an external afterthought. V2-1 adds the flag default off. V2-4 honours it. V2-12 updates `docs/legal/published/` (privacy, trainer terms, trainee terms, health) and consent copy, and records that Firoz may turn writes on only after that PR is merged and the lawyer has reviewed. Agents never turn the flag on.

- **D-AIMCPV2-28** (Firoz, 27 Dec 2026; confirms D-AIMCPV2-5): trainers may edit a live connection's grants without minting a new token.

## Taken while building (implementing agent, 27 Dec 2026, PR #741)

Each is the recommended option, taken without waiting. Firoz can change any of them.

- **D-AIMCPV2-29**: `save_template` and the plan draft tools also accept `add_day` and `add_meal`. The spec's op list had no way to put the first day into a blank template or draft, and REST refuses empty content.
- **D-AIMCPV2-30**: `draft_client_plan` without a template is refused when the client already has a plan. REST would make a second plan, and publishing it would not replace the first. The tool points to `edit_plan_draft` or a template instead.
- **D-AIMCPV2-31**: `publish_client_plan` returns the differences from the coaching setup and publishes nothing until it is called again with `acknowledgeConsistency: true`. `effectiveFrom` is a day in the client's time zone. `assign` sends what the app's Assign plan form sends: 8 weeks, the first 7 days scheduled, client told.
- **D-AIMCPV2-32** (corrects V2-9): `review_checkin` takes `privateNote`, saved as a private note linked to the check-in. V2-9 says review notes are not shared with the client, but the client app shows them. The client still sees the outcome and is told, and the tool says so.
- **D-AIMCPV2-33**: `activate_client_coaching` never uses REST's default setup. A first setup must include every section, or the missing ones are named and nothing is saved.
- **D-AIMCPV2-34**: consent and legal text say that the AI app sends the confirmation and that FitBud cannot check that the trainer agreed. The earlier wording said the trainer confirms in FitBud, which is not how `confirm: true` works.
- **D-AIMCPV2-35**: tools that need `confirm` carry `destructiveHint: true`, so AI apps that honour the hint ask the trainer first.
- **D-AIMCPV2-36**: several-item resolve needs an `outcome` and one client, as REST does. Kinds that REST only resolves one at a time come back as not changed, with the reason.
- **D-AIMCPV2-37** (settles a conflict between V2-4's text and its acceptance criteria): `trainer_mcp_writes` does not cover `create_private_note`, `acknowledge_exception` and `acknowledge_exceptions`. The first two shipped in v1 under `trainer_mcp` alone, none of them reaches a client, and the README's write-tier list leaves them out. Existing connections keep them.
- **D-AIMCPV2-38**: raising any area on a live connection needs the current opt-in text, as a new connection does. Lowering access never does.
- **D-AIMCPV2-39**: `list_invitations` has no status filter, because `GET /invitations` has none. Each row carries its status.
