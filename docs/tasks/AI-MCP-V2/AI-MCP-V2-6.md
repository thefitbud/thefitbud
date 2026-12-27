---
id: AI-MCP-V2-6
title: "MCP writes: batch library upsert and template save"
batch: AI-MCP-V2
depends_on: [AI-MCP-V2-5]
lane: api
files_owned:
  - apps/api/src/mcp/dispatch.ts (write allow-list: library POST/PUT, template POST/PUT/fork/from-plan-version)
  - apps/api/src/mcp/tools/index.ts
  - apps/api/src/mcp/tools/libraries.ts
  - apps/api/src/mcp/tools/templates.ts
  - apps/api/src/mcp/tools/writes.ts (shared derived-key helper only if needed)
  - apps/api/src/mcp tool tests
frames: []
model: sonnet
size: M
---
## Goal
With `libraries` write and/or `templates` draft, the AI can add or edit up to 10 trainer-owned library items in one call, and create or edit a template in one call. Global library rows and global templates stay immutable. Deletes stay out.

## Verified live-main context / gaps
- `POST /libraries/exercises`, `PUT /libraries/exercises/:itemId`, `POST /libraries/foods`, `PUT /libraries/foods/:itemId` — no Idempotency-Key.
- `POST /templates`, `POST /templates/from-plan-version` require Idempotency-Key. `POST /templates/:templateId/fork`. `PUT /templates/:templateId` needs `expectedRecordVersion`.
- DELETE library/template routes exist and stay closed.
- Dispatch has no PUT yet except what V2-4 added as a method.

## Implementation spec
Decisions **D-AIMCPV2-6**, **D-AIMCPV2-7**, **D-AIMCPV2-11**, **D-AIMCPV2-15**, **D-AIMCPV2-16**.

- `upsert_library_items`: 1–10 items. Each item is create (no id) or edit (id). Exercises use `createExerciseLibraryItemRequestSchema` fields. Foods use create-food fields including servings. Global id → static refusal. Return ids and a one-line result per item. Retry: derived key plus name lookup for creates.
- `save_template`: create, fork, from-plan-version, or edit. Edits are ops (rename, replace a day, add/remove an exercise by library id, change a meal food) applied server-side, then PUT with `expectedRecordVersion`. If the body would exceed 64 KB, refuse with static text asking for fewer ops.
- `trainer_mcp_writes` must be on. Ended-client rule does not apply to trainer-owned library/templates.
- Show-the-trainer-first stays in the tool description. No confirm field on these drafts.

## Acceptance criteria
- [ ] Token without libraries write cannot see or call `upsert_library_items`.
- [ ] Batch of 3 exercises creates 3 trainer-owned rows; retry does not duplicate.
- [ ] Editing a global exercise is refused. DELETE is not on the allow-list.
- [ ] Template edit with a stale `expectedRecordVersion` returns a static conflict sentence.
- [ ] Audit rows have tool name, no item bodies.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests and verification
- Grant deny. Batch create. Idempotent retry. Global immutable. Template conflict. Writes flag off.

## Out of scope
Plan drafts (V2-7). Deletes.
