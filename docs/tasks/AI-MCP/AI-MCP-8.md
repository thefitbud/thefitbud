---
id: AI-MCP-8
title: "MCP write tools: private note, intervention note, acknowledge exception"
batch: AI-MCP
depends_on: [AI-MCP-5, AI-MCP-7]
lane: api
files_owned:
  - apps/api/src/mcp/tools/writes.ts (new) and tests
  - apps/api/src/mcp/server.ts (register the tools only)
  - apps/api/src/routes/checkins.ts (export the note-create helper only if the route inlines it; REST behaviour unchanged)
  - apps/api/src/routes/exceptions.ts (export acknowledge / intervention helpers only if needed; REST behaviour unchanged)
frames: []
model: sonnet
size: M
---
## Outcome
With a `read_write` token, the trainer's AI can save a **private** trainer note, record an intervention of kind `note`, and mark an exception reviewed. It cannot resolve, share, publish, delete, nudge, or message the client. A `read` token is refused.

## Context
- Decision **D-AIMCP-6**. Ended clients are read-only (`requireWritableRelationship` in `apps/api/src/lib/relationship-write-guard.ts`; `assertRelationshipWritable` in `apps/api/src/domain/relationship-lifecycle.ts`).
- Create note: `POST /checkins/relationships/:relationshipId/notes` (`apps/api/src/routes/checkins.ts`), body `createTrainerNoteRequestSchema` (`packages/contracts/src/checkin.ts`). Default visibility in DB is `private` (`trainer_notes` in `schema.ts`). MCP **forces** `visibility: "private"` even if the model asks for `client`.
- Intervention: `POST /exceptions/relationships/:relationshipId/interventions`, `createInterventionRequestSchema` (`packages/contracts/src/exception.ts`). MCP allows only `kind: "note"`.
- Acknowledge: `POST /exceptions/:exceptionId/acknowledge` (`apps/api/src/routes/exceptions.ts`). This is "Mark reviewed", not resolve. Resolve (`POST /exceptions/:exceptionId/resolve`) stays out. Undo (`POST /exceptions/:exceptionId/undo`) stays out.
- Idempotency: REST writes require `Idempotency-Key`. MCP write tools must be idempotent the same way (D-AIMCP-6 / AGENTS.md retry rules).
- No auto-resolve. A late log stays open until the trainer resolves it in the product UI.

## Tools
| Tool | Effect | Token scope |
|---|---|---|
| `create_private_note` | private `trainer_notes` row | `read_write` |
| ~~`record_intervention_note`~~ | removed by the owner, 27 Dec 2026 (D-AIMCP-36) | |
| `acknowledge_exception` | exception status acknowledged | `read_write` |

Not registered: resolve, share note, answer coach ask, publish plan, delete, nudge, WhatsApp, pause/end client, payments.

## Acceptance criteria
- [ ] `read` token calling a write tool → static refusal, no write, audit `denied`.
- [ ] Note is stored `private`. A model argument `visibility: client` is ignored or rejected; it never shares.
- [ ] Intervention kinds other than `note` are rejected.
- [ ] Acknowledge does not resolve. Exception remains open for a later trainer resolve in the UI.
- [ ] Ended relationship → same refusal as REST. Other trainer's ids → "Client not found."
- [ ] Retry with the same idempotency key does not create a second note or intervention.
- [ ] Audit row records tool name and relationship id, not the note body.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Scope deny. Forced private. Idempotent retry. Ended client. Ownership. Acknowledge ≠ resolve.

## Out of scope
OAuth (AI-MCP-10). UI beyond what AI-MCP-3 already shipped. Plan drafts.

## Deploy
Staging API deploy. Demo trainer with a `read_write` token: create a private note, see it on the client notes list in trainer web.
