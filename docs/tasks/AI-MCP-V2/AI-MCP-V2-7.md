---
id: AI-MCP-V2-7
title: "MCP writes: create and edit client plan drafts"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-6]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (plan draft routes)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/plans.ts
  - apps/api/src/mcp tool tests
frames: []
model: sonnet
size: M
---
## Goal
With `plans` draft, the AI can create a client draft from a template or blank, apply Tuesday-style edits in the same call, and edit an existing draft with ops. It cannot publish. Published versions stay immutable.

## Verified live-main context / gaps
- `POST /plans/relationships/:relationshipId` and `POST .../from-template` require Idempotency-Key.
- `PUT /plans/:planId/versions/:versionId` edits drafts only; `expectedRecordVersion`; `PLAN_VERSION_IMMUTABLE` / `PLAN_VERSION_CONFLICT`.
- `POST /plans/:planId/versions` creates a draft from a version (`asAdjustment` optional).
- `get_active_plans` is read-only today. D-AIMCP-5 still holds until a token has `plans` write (V2-8).

## Implementation spec
Decisions **D-AIMCPV2-7**, **D-AIMCPV2-9**, **D-AIMCPV2-15**, **D-AIMCPV2-19**.

- `draft_client_plan`: `relationshipId`, optional `templateId`, optional `title`, optional `ops` (≤ 20). Creates or updates the open draft via from-template or create, then applies ops. Returns planId, versionId, recordVersion, short summary. Does not publish.
- `edit_plan_draft`: planId + versionId or relationshipId of the open draft, `expectedRecordVersion`, ops. Load, apply, PUT. If the live plan must change, first `POST /plans/:planId/versions` with `asAdjustment: true` when no draft exists.
- Ops are intent-level: `set_day_exercises`, `add_exercise`, `remove_exercise`, `set_meal_foods`, `rename_day`, `set_instructions`. Resolve library ids through existing plan content rules (`prepareWritablePlanContent` via REST PUT).
- Ended client → `RELATIONSHIP_ENDED` sentence. Other trainer → "Client not found."
- `plans` draft cannot call publish. `trainer_mcp_writes` required.

## Acceptance criteria
- [ ] From-template plus a Tuesday op finishes in **one** `draft_client_plan` call.
- [ ] PUT of a published version is refused.
- [ ] Stale `expectedRecordVersion` does not overwrite.
- [ ] `plans: read` token does not list draft tools.
- [ ] Response is a summary, not the full plan JSON, unless `detail=full`.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- One-call template+ops. Immutability. Conflict. Grant filter. Ended client. Ownership.

## Out of scope
Publish and assign (V2-8). Plan generation by FitBud.
