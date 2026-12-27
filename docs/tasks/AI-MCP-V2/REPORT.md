# AI-MCP-V2 report

Built 27 Dec 2026 on `cursor/ai-mcp-v2-implement-99f7` (PR #741). Tasks **AI-MCP-V2-1** through **AI-MCP-V2-12** are implemented. An earlier version of this report said so too soon: several write tools failed on their success path and had no test for it. See "Fixed after the first version". Flags `trainer_mcp` and `trainer_mcp_writes` stay **default false**. Decisions: [DECISIONS.md](DECISIONS.md).

## Tasks

| ID | Status | Notes |
|---|---|---|
| V2-1 | done | Migration `0048_trainer_mcp_capabilities.sql`; `capabilities_json`; contracts + v1 mapping; `trainer_mcp_writes` in `packages/core` config (default off) |
| V2-2 | done | Mint/list/PATCH with capabilities; presets Look only / Look and notes / Coaching drafts / Full coaching / Custom |
| V2-3 | done | Trainer-web Settings: presets, seven area Seg rows, messaging ack, Edit access via PATCH |
| V2-4 | done | Dynamic `tools/list`; grant + writes-flag enforcement; PUT on write allow-list; hidden tools still refuse on call |
| V2-5 | done | `search_library`, `get_templates`, `get_client_plan` (+ `get_active_plans` alias), `list_invitations`; compact configuration on `get_onboarding_summary` |
| V2-6 | done | `upsert_library_items`, `save_template` (create, fork, copy a plan version, edit) |
| V2-7 | done | `draft_client_plan`, `edit_plan_draft` |
| V2-8 | done | `publish_client_plan`: now, scheduled or assign (`confirm: true`); shows differences from the coaching setup first |
| V2-9 | done | `acknowledge_exceptions`, `resolve_exceptions`, `review_checkin` (`confirm: true` for the last two) |
| V2-10 | done | `invite_client` (native email default, reissue, 10/hr, confirm), `review_onboarding`, `activate_client_coaching` |
| V2-11 | done | `answer_coach_ask`, `send_client_nudge` under `client_messaging` (Full coaching leaves messaging **off**) |
| V2-12 | done | Consent `2026-12-27`; published privacy / trainer-terms / trainee-terms / health bumps; shared via `packages/core` + `docs/legal/published` for **mobile and web** |

## D1 migration

- File: `apps/api/drizzle/0048_trainer_mcp_capabilities.sql`
- Adds nullable `capabilities_json` on `trainer_mcp_tokens`
- Journal entry recorded; snapshot `0048_snapshot.json`
- **Not applied remotely** (Firoz)

## Capability → tools (summary)

| Area | Levels | Reads | Writes (need `trainer_mcp_writes`, except notes and ack) |
|---|---|---|---|
| `clients_activity` | off\|read | clients, week, activity, history, progress, onboarding summary (alt) | — |
| `exceptions_reviews` | off…write | needs you, exceptions, notes, check-in inbox/review | notes/ack (draft); resolve/review check-in (write) |
| `libraries` | off…write | `search_library` | `upsert_library_items` |
| `templates` | off…draft | `get_templates` | `save_template` |
| `plans` | off…write | `get_client_plan` / `get_active_plans` | draft/edit (draft); publish (write) |
| `onboarding` | off…write | `list_invitations`, onboarding summary (alt) | invite/reissue, review, activate |
| `client_messaging` | off…write | `list_coach_asks` | answer ask, send nudge |

v1 `read` → Look only + messaging read. v1 `read_write` → Look and notes.

## Legal & consent (mobile + web)

Shared sources only — both apps consume them:

| Surface | Change |
|---|---|
| `packages/core/src/mcp-consent.ts` | `MCP_CONSENT_TEXT_VERSION` **2026-12-27**; per-area grants, what needs a confirmation and who sends it, invite/activation/messaging, steering |
| `packages/core/src/legal-agreements.ts` | privacy **2026-12-27.3**; trainer-terms / trainee-terms / health **2026-12-27.1** |
| `docs/legal/published/privacy.md` | §5 writes built but flag-off; §7.3 grant-based actions (removed “cannot change your plan…”) |
| `docs/legal/published/trainer-terms.md` §4.11 | grant-based AI write responsibility |
| `docs/legal/published/trainee-terms.md` §4.3 | trainer AI may act under grants |
| `docs/legal/published/health.md` | aligned with §7.3 |
| `docs/legal/published/documents.ts` | regenerated |
| Web | `LegalPage` + Settings consent from core / `LEGAL_MARKDOWN` |
| Mobile | `legalLinks.ts` → same `LEGAL_MARKDOWN`; Agreement screens → `LEGAL_AGREEMENT_*` from core |

No EAS / native binary changes.

## Cost

Still **zero extra Cloudflare product**: `/mcp` stays stateless on `fitbud-api`. No Durable Objects, KV, Workers AI, or new secrets.

## Fixed after the first version

- Publish, assign and the live-plan draft crashed or sent the wrong body.
- Adding a library exercise to a template or draft crashed, so exercise → template → draft did not work. It now takes three calls, and a test holds it there.
- `get_client_plan` with `detail=full` left out the content of drafts, so a draft could not be checked before publishing.
- `list_coach_asks` and activity rows had no ids, so the answer and reminder tools could not be used.
- Library edits wiped fields the trainer did not mention, and the "global rows cannot be edited" check never ran for exercises.
- Several-item resolve named two item types that do not exist.
- Check-in review notes were shown to the client while the tool said they were private (D-AIMCPV2-32).
- `invite_client` reported an email as sent when it failed, and could replace an invite the client had already accepted.
- A first coaching setup was filled with defaults the trainer never saw (D-AIMCPV2-33).

Found by a fresh review:

- "Edit access" could give an app more access without the trainer agreeing to the new text (D-AIMCPV2-38).
- Connections made in v1 lost notes and "noted" while the write flag is off (D-AIMCPV2-37).
- Some failures said nothing was saved when a draft had been saved, a plan had gone live or a coaching setup had been kept.
- Editing a food made the app send its type, basis and servings again, so it had to guess them.
- `list_invitations` took a status filter that did nothing (D-AIMCPV2-39).
- Repeating an assign whose first week was not scheduled said nothing was published, although the plan was live.

`apps/api/src/mcp/tools/coaching-writes.test.ts` runs every write tool on the demo data: success, retry, missing `confirm`, stale version, limits, ended client, another trainer's client and the write flag off.

## Checks (this PR)

Run at `185b66e5`:

- `pnpm build:packages`, `pnpm lint`, `pnpm typecheck`: pass.
- `pnpm test`: pass. API 2149, mobile 2950, trainer web 1391, core 280, ui-mobile 153, tokens 116, api-client 52, contracts 49.
- Fresh reviews: the first found five problems and the second one more, all listed above and fixed; the last commit then got a PASS.
- `e2e` failed once on two Remind specs in `twf-1-quick-fixes.spec.ts`. Not caused by this work: they also failed on `main`. The Activity page opens on "This week", which has no past meal before 08:00 IST on a Monday. The specs now use the last eight days.
- Not run: anything on a device, a real AI app against staging, and the remote migration.

Settings page: walked through on the local app against the real API, 1440×900 and 390 px. Captures in [docs/qa/AI-MCP-V2-3](../../qa/AI-MCP-V2-3).

## Manual steps left for Firoz

1. Apply remote D1 migration **0048** (after deploy that includes it).
2. Lawyer review of published legal + consent v2 (**not legal advice**).
3. Staging: turn `trainer_mcp` on; keep `trainer_mcp_writes` off until lawyer sign-off.
4. Only then flip `trainer_mcp_writes` on staging → production.
5. Agents never flip writes on.

## Out of scope / not done here

- OAuth (still AI-MCP-10)
- `docs/tasks/PRIORITY.md` (untouched per D-AIMCPV2-21)
- Remote migrate / deploy / EAS
- Turning on `trainer_mcp` or `trainer_mcp_writes`
