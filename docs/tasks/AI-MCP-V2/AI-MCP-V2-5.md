---
id: AI-MCP-V2-5
title: "Compact MCP reads: libraries, templates, plan drafts, invitations"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-4]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (read allow-list only, including GET /configurations/relationships/:id)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/coaching.ts (get_active_plans alias / detail)
  - apps/api/src/mcp/tools/libraries.ts (new) and tests
  - apps/api/src/mcp/tools/templates.ts (new) and tests
  - apps/api/src/mcp/tools/plans.ts (new) and tests
  - apps/api/src/mcp/tools/onboarding.ts (new list_invitations) and tests
  - apps/api/src/mcp/tools/shared.ts (detail / lower default limits)
  - apps/api/src/mcp/tools/read-tools.test.ts
frames: []
model: sonnet
size: M
---
## Goal
A connection with the matching read grants can search libraries, read templates, read plan drafts, list pending invitations without emails, and see compact coaching-configuration status. Payloads stay compact. Existing v1 reads keep working.

## Verified live-main context / gaps
- No MCP tools call `/libraries`, `/templates`, `/invitations`, `GET /plans/:planId`, `GET /plans/:planId/versions/:versionId`, or `GET /configurations/relationships/:relationshipId`.
- `get_active_plans` returns the full current plan (`tools/coaching.ts`).
- `GET /invitations` returns `recipientEmail` and WhatsApp (`invitationSchema`).
- `GET /libraries/exercises` default limit 50. `GET /templates` default 20.
- Dispatch read allow-list has none of those paths.

## Implementation spec
Decisions **D-AIMCPV2-4**, **D-AIMCPV2-7**, **D-AIMCPV2-14**, **D-AIMCPV2-17**, **D-AIMCPV2-18**, **D-AIMCPV2-23**.

Add read tools:
- `search_library` — `kind`: `exercise` \| `food` \| `both`. Query, muscle/cuisine filters. Default 15. Returns id, name, ownership, key labels. No media URLs.
- `get_templates` — list or one `templateId`. Default `detail=summary` (id, title, type, updated). `detail=full` returns compact day/meal names, not raw snapshots unless asked.
- `get_client_plan` — current plan plus draft id, `recordVersion`, scheduled version. `detail=summary` default. `get_active_plans` stays as an alias.
- `list_invitations` — pending invites: id, display name, status, expiry. Strip email, WhatsApp, token.
- Extend `get_onboarding_summary` (no new tool) with compact configuration status when `GET /configurations/relationships/:id` returns a row: status, recordVersion, missing required sections if draft. No extra PII.

Lower v1 default pages where D-AIMCPV2-17 says so, without breaking cursors.

PII: invitation emails never leave. Library and template text still pass `maskPayload`. Ownership: trainer-owned or global reads only; another trainer's template id → "Template not found."

## Acceptance criteria
- [ ] Look-only token lists the new reads and can call them.
- [ ] `libraries: off` hides `search_library`.
- [ ] Invitation list JSON has no `@` and no phone digits from the seed emails.
- [ ] `get_client_plan` summary is smaller than `detail=full` on the demo seed.
- [ ] Other trainer's template/plan → static not-found.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Grant filter. PII strip. Summary vs full size. Ownership. Alias `get_active_plans`.

## Out of scope
Library/template/plan writes. Invite create.
