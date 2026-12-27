# AI-MCP-V2 report

Built 27 Dec 2026 on `cursor/ai-mcp-v2-implement-99f7` (PR #741). Tasks **AI-MCP-V2-1** through **AI-MCP-V2-12** are implemented. Flags `trainer_mcp` and `trainer_mcp_writes` stay **default false**. Decisions: [DECISIONS.md](DECISIONS.md).

## Tasks

| ID | Status | Notes |
|---|---|---|
| V2-1 | done | Migration `0048_trainer_mcp_capabilities.sql`; `capabilities_json`; contracts + v1 mapping; `trainer_mcp_writes` in `packages/core` config (default off) |
| V2-2 | done | Mint/list/PATCH with capabilities; presets Look only / Look and notes / Coaching drafts / Full coaching / Custom |
| V2-3 | done | Trainer-web Settings: presets, seven area Seg rows, messaging ack, Edit access via PATCH |
| V2-4 | done | Dynamic `tools/list`; grant + writes-flag enforcement; PUT on write allow-list; hidden tools still refuse on call |
| V2-5 | done | `search_library`, `get_templates`, `get_client_plan` (+ `get_active_plans` alias), `list_invitations`; compact configuration on `get_onboarding_summary` |
| V2-6 | done | `upsert_library_items`, `save_template` |
| V2-7 | done | `draft_client_plan`, `edit_plan_draft` |
| V2-8 | done | `publish_client_plan` (`confirm: true`) |
| V2-9 | done | `resolve_exceptions`, `review_checkin` (`confirm: true`) |
| V2-10 | done | `invite_client` (native email default, reissue, 10/hr, confirm), `review_onboarding`, `activate_client_coaching` |
| V2-11 | done | `answer_coach_ask`, `send_client_nudge` under `client_messaging` (Full coaching leaves messaging **off**) |
| V2-12 | done | Consent `2026-12-27`; published privacy / trainer-terms / trainee-terms / health bumps; shared via `packages/core` + `docs/legal/published` for **mobile and web** |

## D1 migration

- File: `apps/api/drizzle/0048_trainer_mcp_capabilities.sql`
- Adds nullable `capabilities_json` on `trainer_mcp_tokens`
- Journal entry recorded; snapshot `0048_snapshot.json`
- **Not applied remotely** (Firoz)

## Capability → tools (summary)

| Area | Levels | Reads | Writes (need `trainer_mcp_writes`) |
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
| `packages/core/src/mcp-consent.ts` | `MCP_CONSENT_TEXT_VERSION` **2026-12-27**; per-area grants, confirm publish, invite/activation/messaging, steering |
| `packages/core/src/legal-agreements.ts` | privacy **2026-12-27.3**; trainer-terms / trainee-terms / health **2026-12-27.1** |
| `docs/legal/published/privacy.md` | §5 writes built but flag-off; §7.3 grant-based actions (removed “cannot change your plan…”) |
| `docs/legal/published/trainer-terms.md` §4.11 | grant-based AI write responsibility |
| `docs/legal/published/trainee-terms.md` §4.3 | trainer AI may act under grants |
| `docs/legal/published/health.md` | aligned |
| `docs/legal/published/documents.ts` | regenerated |
| Web | `LegalPage` + Settings consent from core / `LEGAL_MARKDOWN` |
| Mobile | `legalLinks.ts` → same `LEGAL_MARKDOWN`; Agreement screens → `LEGAL_AGREEMENT_*` from core |

No EAS / native binary changes.

## Cost

Still **zero extra Cloudflare product**: `/mcp` stays stateless on `fitbud-api`. No Durable Objects, KV, Workers AI, or new secrets.

## Checks (this PR)

All green locally on this branch:

| Check | Result |
|---|---|
| `pnpm build:packages` | Pass |
| `pnpm lint` | Pass |
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — API 2122, trainer-web 146 files, mobile 283 files, core 32 files, contracts 6, api-client 4, tokens 3, ui-mobile 3 |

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
- QA screenshots under `docs/qa/AI-MCP-V2-3/` (placeholder only)
