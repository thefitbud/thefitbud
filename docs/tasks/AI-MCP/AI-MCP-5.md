---
id: AI-MCP-5
title: "MCP read tools: Needs You, relationship exceptions, interventions, coach asks"
batch: AI-MCP
depends_on: [AI-MCP-4]
lane: api
files_owned:
  - apps/api/src/mcp/tools/attention.ts (new) and tests
  - apps/api/src/mcp/server.ts (register the tools only)
  - apps/api/src/domain/exceptions.ts (export a read helper only if the route currently inlines the query; no behaviour change to REST)
frames: []
model: sonnet
size: M
---
## Outcome
A trainer's AI can list Needs You, one client's exceptions, that client's interventions, and open coach asks. Results are limited to relationships the token's trainer owns. WhatsApp numbers and emails are stripped.

## Context
- Decision **D-AIMCP-7**, **D-AIMCP-10**, **D-AIMCP-12**. Handler: AI-MCP-4.
- `GET /exceptions/attention` (`apps/api/src/routes/exceptions.ts`): `groupBy=relationship` returns `attentionGroupsResponseSchema` (`packages/contracts/src/read-models.ts`) with `needsYou` / `reviewed`. Group items carry type, severity, age, summary. The REST group may include `clientWhatsappE164`; MCP must omit it.
- `GET /exceptions/relationships/:relationshipId` and `.../interventions`.
- Exception types (`packages/contracts/src/exception.ts`): `missed_workout`, `skipped_workout`, `overdue_meal`, `skipped_meal`, `meal_deviation`, `meal_logged_later`, `overdue_checkin`.
- `GET /coach-asks` (`apps/api/src/routes/coach-asks.ts`). Read only. Answering is out of scope (D-AIMCP-6).
- Product: no auto-resolve. Tools do not acknowledge or resolve (writes are AI-MCP-8).
- Ownership: `coaching_relationships.trainer_user_id`. Another trainer's relationship id → tool error "Client not found." (same opacity as REST 404).

## Tools
| Tool | REST source | Scope |
|---|---|---|
| `list_needs_you` | `GET /exceptions/attention?groupBy=relationship` | `read` |
| `list_client_exceptions` | `GET /exceptions/relationships/:id` | `read` |
| `list_client_interventions` | `GET /exceptions/relationships/:id/interventions` | `read` |
| `list_coach_asks` | `GET /coach-asks` | `read` |

`list_needs_you` is the Needs You summary input: grouped clients, item summaries, ages. The model summarises; FitBud does not call an LLM.

## Acceptance criteria
- [ ] Each tool returns the same coaching facts as the REST read, minus WhatsApp, email, phone.
- [ ] Trainer A cannot read trainer B's relationship. Ended clients remain readable if REST allows.
- [ ] Read-scope token can call these tools. Missing token cannot.
- [ ] Tool errors are short static sentences. No `err.message`.
- [ ] REST routes unchanged (existing exception tests still pass).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass.

## Tests to add
- Ownership deny. WhatsApp field absent. Flag / PAT failures already covered in AI-MCP-4; one smoke call per tool with the demo trainer fixture.

## Out of scope
Activity/history (AI-MCP-6), check-ins/plans/onboarding (AI-MCP-7), writes (AI-MCP-8).

## Deploy
Staging API deploy. No web change.
